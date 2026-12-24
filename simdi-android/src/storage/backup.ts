import {
  SNOOZE_REASON_LABELS,
  type ExportPayload,
  type Reminder,
  type ReminderStatus,
  type SnoozeHistoryEntry,
} from '../types/reminder';

const STATUSES: ReminderStatus[] = [
  'scheduled',
  'notified',
  'snoozed',
  'micro_step_required',
  'completed',
  'archived',
];

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && !Number.isNaN(new Date(v).getTime());
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

function isTimezone(v: unknown): v is string {
  if (!isText(v)) return false;
  try {
    new Intl.DateTimeFormat('tr-TR', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}

function isHistoryEntry(v: unknown): v is SnoozeHistoryEntry {
  const e = v as Partial<SnoozeHistoryEntry> | null;
  return Boolean(
    e && isDate(e.previousDueAt) && isDate(e.newDueAt) && e.reason && e.reason in SNOOZE_REASON_LABELS
  );
}

/** Eksik alanları tamamlar; kullanılamayacak kadar bozuk kaydı null yapar. */
function sanitize(input: unknown): Reminder | null {
  const r = input as Partial<Reminder> | null;
  if (!r || !isText(r.id) || !isText(r.title) || !isDate(r.dueAt)) return null;
  if (!r.status || !STATUSES.includes(r.status)) return null;

  const priority = r.priority === 'high' ? 'high' : 'normal';
  const level = r.escalationLevel;
  return {
    id: r.id,
    title: r.title,
    dueAt: r.dueAt,
    timezone: isTimezone(r.timezone) ? r.timezone : 'Europe/Istanbul',
    priority,
    escalationLevel:
      level === 1 || level === 2 || level === 3 ? level : priority === 'high' ? 2 : 1,
    snoozeCount: Number.isInteger(r.snoozeCount) && r.snoozeCount! >= 0 ? r.snoozeCount! : 0,
    snoozeHistory: Array.isArray(r.snoozeHistory) ? r.snoozeHistory.filter(isHistoryEntry) : [],
    status: r.status,
    createdAt: isDate(r.createdAt) ? r.createdAt : new Date().toISOString(),
    ...(isText(r.firstMicroStep) ? { firstMicroStep: r.firstMicroStep } : {}),
    ...(isText(r.note) ? { note: r.note } : {}),
    ...(isText(r.recurrenceRule) && /FREQ=/i.test(r.recurrenceRule)
      ? { recurrenceRule: r.recurrenceRule }
      : {}),
    ...(isDate(r.completedAt) ? { completedAt: r.completedAt } : {}),
    ...(isDate(r.lastNotifiedAt) ? { lastNotifiedAt: r.lastNotifiedAt } : {}),
    ...(isDate(r.seriesStartAt) ? { seriesStartAt: r.seriesStartAt } : {}),
    ...(isDate(r.occurrenceAt) ? { occurrenceAt: r.occurrenceAt } : {}),
    ...(isText(r.nextOccurrenceId) ? { nextOccurrenceId: r.nextOccurrenceId } : {}),
  };
}

export function parseBackup(rawJson: string): { reminders: Reminder[]; skipped: number } {
  let parsed: Partial<ExportPayload> | null;
  try {
    parsed = JSON.parse(rawJson) as Partial<ExportPayload> | null;
  } catch {
    throw new Error('Dosya okunamadı: geçerli bir JSON değil.');
  }
  if (!parsed || parsed.app !== 'simdi-reminder' || !Array.isArray(parsed.reminders)) {
    throw new Error('Geçersiz Şimdi yedek dosyası biçimi.');
  }
  const reminders = parsed.reminders.map(sanitize).filter((r): r is Reminder => r !== null);
  return { reminders, skipped: parsed.reminders.length - reminders.length };
}
