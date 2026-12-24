import Dexie, { type EntityTable } from 'dexie';
import { buildNextOccurrence } from '../recurrence/recurrenceEngine';
import { isActiveStatus } from '../scheduler/deterministicScheduler';
import { completeReminder, markAsNotified, restoreCompleted } from '../state/stateMachine';
import type { EscalationLevel, ExportPayload, Reminder } from '../types/reminder';
import { parseBackup } from './backup';

class SimdiDatabase extends Dexie {
  reminders!: EntityTable<Reminder, 'id'>;

  constructor() {
    super('simdi-reminder-db');
    this.version(1).stores({
      reminders: 'id, status, dueAt, priority, createdAt',
    });
  }
}

export const db = new SimdiDatabase();

export function createReminderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rem_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function addReminder(reminder: Reminder): Promise<string> {
  return db.reminders.add(reminder);
}

export async function updateReminder(reminder: Reminder): Promise<string> {
  return db.reminders.put(reminder);
}

export async function deleteReminder(id: string): Promise<void> {
  return db.reminders.delete(id);
}

/** Verilen kayıtları tek seferde siler; geri alınabilsin diye silinenleri döndürür. */
export async function deleteByStatus(status: Reminder['status']): Promise<Reminder[]> {
  return db.transaction('rw', db.reminders, async () => {
    const removed = await db.reminders.where('status').equals(status).toArray();
    await db.reminders.bulkDelete(removed.map((r) => r.id));
    return removed;
  });
}

export async function putReminders(reminders: Reminder[]): Promise<void> {
  await db.reminders.bulkPut(reminders);
}

/** Görev bu arada tamamlandı/ertelendiyse null döner ve hiçbir şey yazmaz. */
export async function markNotified(
  id: string,
  dueAt: string,
  level: EscalationLevel,
  now: Date
): Promise<Reminder | null> {
  return db.transaction('rw', db.reminders, async () => {
    const current = await db.reminders.get(id);
    if (!current || !isActiveStatus(current.status) || current.dueAt !== dueAt) return null;
    const updated = markAsNotified(current, level, now);
    await db.reminders.put(updated);
    return updated;
  });
}

/** Kaydın güncel halini değiştirir; görev artık etkin değilse veya değişiklik yoksa null. */
export async function changeReminder(
  id: string,
  change: (current: Reminder) => Reminder | null
): Promise<Reminder | null> {
  return db.transaction('rw', db.reminders, async () => {
    const current = await db.reminders.get(id);
    const updated = current && isActiveStatus(current.status) ? change(current) : null;
    if (updated) await db.reminders.put(updated);
    return updated;
  });
}

/**
 * Görevi tamamlar ve tekrarlıysa sonraki tekrarı ekler. Tek işlemde çalıştığı için çift
 * tıklama ikinci bir tekrar oluşturmaz (zaten tamamlanmışsa null döner).
 */
export async function completeAndAdvance(
  id: string,
  now: Date
): Promise<{ before: Reminder; next: Reminder | null } | null> {
  return db.transaction('rw', db.reminders, async () => {
    const before = await db.reminders.get(id);
    if (!before || !isActiveStatus(before.status)) return null;
    const next = buildNextOccurrence(before, now, createReminderId());
    await db.reminders.put({
      ...completeReminder(before, now),
      ...(next ? { nextOccurrenceId: next.id } : {}),
    });
    if (next) await db.reminders.add(next);
    return { before, next };
  });
}

/** Tamamlanmış görevi yapılacaklara geri alır; silinen sonraki tekrarın kimliğini de döndürür. */
export async function restoreCompletedReminder(
  done: Reminder
): Promise<{ restored: Reminder; deletedId?: string }> {
  return db.transaction('rw', db.reminders, async () => {
    const { restored, deleteId } = restoreCompleted(done, await db.reminders.toArray());
    if (deleteId) await db.reminders.delete(deleteId);
    await db.reminders.put(restored);
    return { restored, ...(deleteId ? { deletedId: deleteId } : {}) };
  });
}

export async function exportRemindersJson(): Promise<string> {
  const reminders = await db.reminders.toArray();
  const payload: ExportPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'simdi-reminder',
    reminders,
  };
  return JSON.stringify(payload, null, 2);
}

export async function importRemindersJson(
  rawJson: string
): Promise<{ imported: number; skipped: number }> {
  const { reminders, skipped } = parseBackup(rawJson);
  await db.reminders.bulkPut(reminders);
  return { imported: reminders.length, skipped };
}
