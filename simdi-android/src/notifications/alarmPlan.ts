import {
  CRITICAL_OVERDUE_MINUTES,
  PERSISTENT_ESCALATION_MINUTES,
  escalationBaseMs,
  isActiveStatus,
} from '../scheduler/deterministicScheduler';
import type { Reminder } from '../types/reminder';
import { describeFocusEnd } from './focusNotice';

/**
 * Android bir uygulamaya en çok 500 eşzamanlı alarm tanır, fazlasında hata verir. Eşitlemede en
 * yakın 300'ü kurulur; kalan pay, iki eşitleme arasında eklenen görevler içindir.
 */
export const MAX_PLANNED_ALARMS = 300;

export interface PlannedAlarm {
  id: number;
  title: string;
  body: string;
  schedule: { at: Date; allowWhileIdle: true };
  extra: { reminderId: string };
}

/** Deterministic 32-bit positive integer ID for Android LocalNotifications. */
export function hashKey(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 2_000_000_000) + 1;
}

/**
 * Uyarı adımları. Her birinin kimliği ayrıdır: aynı kimlikle gelen ikinci bildirimi eklenti
 * sessizce günceller (setOnlyAlertOnce), yani tekrar uyarısı duyulmazdı.
 */
const STEPS = [
  { minutes: 0, suffix: '' },
  { minutes: PERSISTENT_ESCALATION_MINUTES, suffix: '-l2' },
  { minutes: CRITICAL_OVERDUE_MINUTES, suffix: '-l3' },
] as const;

const APPROACH_SUFFIX = '-approach';
/** "Sadece 5 dakika" sayacının bitişi. */
export const FOCUS_SUFFIX = '-focus';

/** Uygulama açıkken gösterilen bildirim, aynı adımın alarmıyla aynı kimliği alır ki çift gelmesin. */
export function currentStepKey(reminder: Reminder, now: Date): string {
  const overdueMin = (now.getTime() - escalationBaseMs(reminder)) / 60_000;
  if (overdueMin < 0) return reminder.id + APPROACH_SUFFIX;
  const step = [...STEPS].reverse().find((s) => overdueMin >= s.minutes) ?? STEPS[0];
  return reminder.id + step.suffix;
}

/** Bir göreve ait olabilecek bütün bildirim kimlikleri. */
export function allAlarmIds(reminderId: string): number[] {
  return [...STEPS.map((s) => s.suffix), APPROACH_SUFFIX, FOCUS_SUFFIX].map((s) =>
    hashKey(reminderId + s)
  );
}

function describe(reminder: Reminder, minutes: number): { title: string; body: string } {
  const microStep = reminder.firstMicroStep && `İlk 5 dk adımı: ${reminder.firstMicroStep}`;
  if (minutes === CRITICAL_OVERDUE_MINUTES) {
    return {
      title: `Kritik Odak: ${reminder.title}`,
      body: microStep || `${minutes} dakika geçti. Şimdi ilgilenmek için dokun.`,
    };
  }
  if (minutes === PERSISTENT_ESCALATION_MINUTES) {
    return {
      title: `Hatırlatma Bekliyor: ${reminder.title}`,
      body: microStep || 'Henüz yanıt verilmedi — tamamla veya neden seçerek ertele.',
    };
  }
  return reminder.priority === 'high'
    ? {
        title: `Kritik: ${reminder.title}`,
        body: microStep || 'Kritik öncelikli hatırlatıcı — şimdi ilgilen.',
      }
    : { title: `Şimdi: ${reminder.title}`, body: microStep || 'Zamanı geldi.' };
}

/** Bir görevin henüz gelmemiş uyarıları; bitmiş veya arşivlenmiş görev için boştur. */
export function planAlarms(reminder: Reminder, now: Date): PlannedAlarm[] {
  if (!isActiveStatus(reminder.status)) return [];
  const baseMs = escalationBaseMs(reminder);
  const focusEndMs = reminder.focusUntil ? new Date(reminder.focusUntil).getTime() : null;
  const alarm = (suffix: string, atMs: number, text: { title: string; body: string }) => ({
    id: hashKey(reminder.id + suffix),
    ...text,
    schedule: { at: new Date(atMs), allowWhileIdle: true as const },
    extra: { reminderId: reminder.id },
  });

  const alarms = STEPS
    // Uyarılar sayacın bitişinden sayılıyorsa ilk adımın yerini bitiş bildirimi tutar
    .filter(({ minutes }) => minutes > 0 || baseMs !== focusEndMs)
    .map(({ minutes, suffix }) => alarm(suffix, baseMs + minutes * 60_000, describe(reminder, minutes)));
  if (focusEndMs !== null) alarms.push(alarm(FOCUS_SUFFIX, focusEndMs, describeFocusEnd(reminder)));
  return alarms.filter((a) => a.schedule.at.getTime() > now.getTime());
}

/**
 * Tüm görevler için kurulacak alarmlar ve telefonda kalmış, artık karşılığı olmayanlar
 * (ör. yedek yüklenince tamamlanmış görünen görevin eski alarmı).
 */
export function planSync(
  reminders: Reminder[],
  pendingIds: number[],
  now: Date
): { schedule: PlannedAlarm[]; cancel: number[] } {
  const planned = reminders
    .flatMap((r) => planAlarms(r, now))
    .sort((a, b) => a.schedule.at.getTime() - b.schedule.at.getTime());
  const dropped = new Set(planned.slice(MAX_PLANNED_ALARMS).map((a) => a.id));
  const known = new Set(
    reminders.filter((r) => isActiveStatus(r.status)).flatMap((r) => allAlarmIds(r.id))
  );
  return {
    schedule: planned.slice(0, MAX_PLANNED_ALARMS),
    cancel: pendingIds.filter((id) => dropped.has(id) || !known.has(id)),
  };
}
