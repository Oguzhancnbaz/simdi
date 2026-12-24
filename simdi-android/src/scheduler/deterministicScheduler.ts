import { addDays, endOfDay, setHours, setMilliseconds, setMinutes, setSeconds, startOfDay } from 'date-fns';
import type { EscalationLevel, Reminder } from '../types/reminder';

/**
 * Grace period (in minutes) after dueAt before a Level 1 reminder escalates to Level 2 (persistent).
 */
export const PERSISTENT_ESCALATION_MINUTES = 5;

/**
 * Grace period (in minutes) after dueAt before a high-priority reminder triggers Level 3 (critical focus overlay).
 * Also triggers Level 3 when a high-priority task is within 2 minutes of dueAt.
 */
export const CRITICAL_APPROACH_MINUTES = 2;
export const CRITICAL_OVERDUE_MINUTES = 15;

export const DEFAULT_FOCUS_CAP = 5;

/** Safe max timeout (~24 days) to avoid 32-bit setTimeout integer overflow */
const MAX_SAFE_TIMEOUT_MS = 2_147_000_000;

export interface ReconciliationResult {
  missed: Reminder[];
  activeNow: Reminder[];
  upcoming: Reminder[];
}

export function isActiveStatus(status: Reminder['status']): boolean {
  return (
    status === 'scheduled' ||
    status === 'notified' ||
    status === 'snoozed' ||
    status === 'micro_step_required'
  );
}

export function isFocusing(reminder: Reminder, now: Date): boolean {
  return Boolean(reminder.focusUntil && new Date(reminder.focusUntil).getTime() > now.getTime());
}

/**
 * Uyarı adımlarının sayıldığı an: görevin zamanı ya da o sırada 5 dakika sayacı çalışıyorsa
 * sayacın bitişi.
 */
export function escalationBaseMs(reminder: Reminder): number {
  const dueMs = new Date(reminder.dueAt).getTime();
  return reminder.focusUntil ? Math.max(dueMs, new Date(reminder.focusUntil).getTime()) : dueMs;
}

/**
 * Computes the deterministic escalation level (1–3) for an active reminder at `now`:
 * - Level 1 (Yumuşak): Normal notification at dueAt.
 * - Level 2 (Israrcı): Unacknowledged >= 5 minutes past dueAt, or high-priority scheduled.
 * - Level 3 (Kritik / Sabit Odak): High-priority within 2 min of dueAt (or overdue), OR any reminder overdue >= 15 min.
 */
export function computeEscalationLevel(
  reminder: Reminder,
  now: Date = new Date()
): EscalationLevel {
  const diffMin = (now.getTime() - escalationBaseMs(reminder)) / 60_000;

  if (reminder.priority === 'high') {
    if (diffMin >= -CRITICAL_APPROACH_MINUTES) {
      return 3;
    }
    return 2;
  }

  if (diffMin >= CRITICAL_OVERDUE_MINUTES) {
    return 3;
  }
  if (diffMin >= PERSISTENT_ESCALATION_MINUTES) {
    return 2;
  }
  return 1;
}

/** Bildirimi bu süreden fazla geciken hatırlatıcı tek tek değil, toplu özetle bildirilir. */
export const MISSED_GRACE_MINUTES = 2;

/** Eskalasyon seviyesinin başladığı an (ms). */
function levelStartMs(reminder: Reminder, level: EscalationLevel): number {
  const baseMs = escalationBaseMs(reminder);
  if (reminder.priority === 'high') return baseMs - CRITICAL_APPROACH_MINUTES * 60_000;
  if (level === 3) return baseMs + CRITICAL_OVERDUE_MINUTES * 60_000;
  if (level === 2) return baseMs + PERSISTENT_ESCALATION_MINUTES * 60_000;
  return baseMs;
}

/**
 * Şu an ne bildirilmeli? Açılışta, sekme görünür olunca ve her zamanlayıcı adımında çalışır.
 * - activeNow: bildirimi tam şimdi gösterilecekler (escalationLevel = gösterilecek seviye)
 * - missed: uygulama kapalıyken/uykudayken zamanı geçenler (tek özet bildirim)
 * - upcoming: henüz zamanı gelmeyenler
 * Kayıttaki escalationLevel, 'notified' durumunda en son bildirilen seviyedir.
 */
export function reconcileMissedReminders(
  reminders: Reminder[],
  now: Date = new Date()
): ReconciliationResult {
  const nowMs = now.getTime();
  const missed: Reminder[] = [];
  const activeNow: Reminder[] = [];
  const upcoming: Reminder[] = [];

  for (const r of reminders) {
    if (!isActiveStatus(r.status)) continue;
    if (isFocusing(r, now)) {
      upcoming.push(r);
      continue;
    }
    const baseMs = escalationBaseMs(r);
    const level = computeEscalationLevel(r, now);
    const isApproaching =
      r.priority === 'high' && baseMs > nowMs && levelStartMs(r, 3) <= nowMs;

    if (baseMs > nowMs && !isApproaching) {
      upcoming.push(r);
      continue;
    }

    const alreadyNotified = r.status === 'notified' && level <= r.escalationLevel;
    if (alreadyNotified) continue;

    const expectedAtMs =
      r.status === 'notified' ? levelStartMs(r, level) : Math.min(baseMs, nowMs);
    const isLate = nowMs - expectedAtMs >= MISSED_GRACE_MINUTES * 60_000;
    (isLate ? missed : activeNow).push({ ...r, escalationLevel: level });
  }

  const byDueAsc = (a: Reminder, b: Reminder) =>
    new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();

  missed.sort(byDueAsc);
  activeNow.sort(byDueAsc);
  upcoming.sort(byDueAsc);

  return { missed, activeNow, upcoming };
}

/**
 * Zero-Pileup Focus Cap:
 * Selects at most `focusCap` (default 5) active reminders for the "Şimdi ve Bugün" primary surface,
 * prioritizing overdue/due-now and high-priority items, while placing excess items calmly in `overflow`.
 */
export function selectFocusReminders(
  reminders: Reminder[],
  now: Date = new Date(),
  focusCap: number = DEFAULT_FOCUS_CAP
): {
  focus: Reminder[];
  overflow: Reminder[];
  laterDays: Reminder[];
} {
  const todayEndMs = endOfDay(now).getTime();
  const todayOrOverdue: Reminder[] = [];
  const laterDays: Reminder[] = [];

  for (const r of reminders) {
    if (!isActiveStatus(r.status)) continue;
    const dueMs = new Date(r.dueAt).getTime();
    if (dueMs <= todayEndMs) {
      todayOrOverdue.push({
        ...r,
        escalationLevel: computeEscalationLevel(r, now),
      });
    } else {
      laterDays.push(r);
    }
  }

  // Sort: overdue & high priority first, then earliest dueAt
  todayOrOverdue.sort((a, b) => {
    const aDue = new Date(a.dueAt).getTime();
    const bDue = new Date(b.dueAt).getTime();
    const aOverdue = aDue <= now.getTime() ? 0 : 1;
    const bOverdue = bDue <= now.getTime() ? 0 : 1;
    if (aOverdue !== bOverdue) return aOverdue - bOverdue;
    if (a.priority !== b.priority) return a.priority === 'high' ? -1 : 1;
    return aDue - bDue;
  });

  laterDays.sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());

  return {
    focus: todayOrOverdue.slice(0, focusCap),
    overflow: todayOrOverdue.slice(focusCap),
    laterDays,
  };
}

/**
 * Computes milliseconds until the next deterministic scheduler check
 * (next due reminder, next escalation tick, or midnight boundary).
 */
export function getNextWakeDelayMs(
  reminders: Reminder[],
  now: Date = new Date()
): number {
  const nowMs = now.getTime();
  // Always wake at midnight boundary to refresh "Bugün" / "Yarın" buckets
  const nextMidnightMs = startOfDay(addDays(now, 1)).getTime();
  let nextTickMs = nextMidnightMs;

  for (const r of reminders) {
    if (!isActiveStatus(r.status)) continue;

    // Bu hatırlatıcının gelecekteki ilk adımı: yaklaşma (yüksek öncelik), zamanı, eskalasyon
    // veya 5 dakika sayacının bitişi
    const steps = [escalationBaseMs(r), levelStartMs(r, 2), levelStartMs(r, 3)];
    if (r.focusUntil) steps.push(new Date(r.focusUntil).getTime());
    for (const step of steps) {
      if (step > nowMs && step < nextTickMs) nextTickMs = step;
    }
  }

  return Math.max(1000, Math.min(nextTickMs - nowMs, MAX_SAFE_TIMEOUT_MS));
}

/**
 * Returns candidates for the 30-second Evening Triage (all unfinished items due today or earlier).
 */
export function getTriageCandidates(
  reminders: Reminder[],
  now: Date = new Date()
): Reminder[] {
  const todayEndMs = endOfDay(now).getTime();
  return reminders
    .filter((r) => isActiveStatus(r.status) && new Date(r.dueAt).getTime() <= todayEndMs)
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
}

/**
 * Suggests Evening Triage banner starting at 19:00 local time.
 */
export function isEveningTriageWindow(now: Date = new Date()): boolean {
  return now.getHours() >= 19;
}

/**
 * Helper to compute tomorrow 09:00 local time ISO for Evening Triage "Yarına Aktar".
 */
export function getTomorrowMorningIso(now: Date = new Date()): string {
  const tomorrow = addDays(now, 1);
  return setMilliseconds(setSeconds(setMinutes(setHours(tomorrow, 9), 0), 0), 0).toISOString();
}
