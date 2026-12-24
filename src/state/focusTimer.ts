import {
  MISSED_GRACE_MINUTES,
  computeEscalationLevel,
  isFocusing,
} from '../scheduler/deterministicScheduler';
import type { Reminder } from '../types/reminder';
import { withoutFocus } from './stateMachine';

export const FOCUS_MINUTES = 5;

/** "Sadece 5 dakika" sayacını başlatır; bitiş kayıtta durur ki uygulama kapansa da sürsün. */
export function startFocus(reminder: Reminder, now: Date): Reminder {
  return {
    ...reminder,
    focusUntil: new Date(now.getTime() + FOCUS_MINUTES * 60_000).toISOString(),
  };
}

/** Sayaç az önce bitti ve henüz bildirilmedi. */
export function focusJustEnded(reminder: Reminder, now: Date): boolean {
  if (!reminder.focusUntil || isFocusing(reminder, now)) return false;
  const endMs = new Date(reminder.focusUntil).getTime();
  const notifiedMs = reminder.lastNotifiedAt ? new Date(reminder.lastNotifiedAt).getTime() : 0;
  return notifiedMs < endMs && now.getTime() - endMs < MISSED_GRACE_MINUTES * 60_000;
}

/** Zamanı gelmiş görevde şu anki seviyeyi "bildirildi" sayar ki üst üste uyarı çıkmasın. */
function acknowledge(reminder: Reminder, now: Date): Reminder {
  if (new Date(reminder.dueAt).getTime() > now.getTime()) return reminder;
  return { ...reminder, status: 'notified', escalationLevel: computeEscalationLevel(reminder, now) };
}

/** Bitiş bildirimi gösterildi; sonraki uyarılar bitiş anından sayılır. */
export function endFocus(reminder: Reminder, now: Date): Reminder {
  return { ...acknowledge(reminder, now), lastNotifiedAt: now.toISOString() };
}

/** Kullanıcı sayacı yarıda bıraktı; görevin asıl uyarı takvimi sürer. */
export function stopFocus(reminder: Reminder, now: Date): Reminder {
  return acknowledge(withoutFocus(reminder), now);
}
