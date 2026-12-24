import 'temporal-polyfill/global';
import { RRuleTemporal } from 'rrule-temporal';
import { archiveReminder, getSeriesAnchors } from '../state/stateMachine';
import type { Reminder } from '../types/reminder';

const DEFAULT_TIMEZONE = 'Europe/Istanbul';

const DAY_LABELS_TR: Record<string, string> = {
  MO: 'Pazartesi',
  TU: 'Salı',
  WE: 'Çarşamba',
  TH: 'Perşembe',
  FR: 'Cuma',
  SA: 'Cumartesi',
  SU: 'Pazar',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a JS Date in the target IANA timezone into RFC 5545 local DTSTART format: YYYYMMDDTHHMMSS.
 */
function formatDtStartLocal(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}${map.month}${map.day}T${hour}${map.minute}${map.second}`;
}

/**
 * Normalizes an RRULE string to include RFC 7529 Gregorian + SKIP=BACKWARD
 * so leap-year Feb 29 and short-month (31st) rules gracefully fall back to Feb 28 / 30th
 * instead of silently dropping reminders.
 */
export function buildIcsSnippet(
  dtStartIso: string,
  rrule: string,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const startDate = new Date(dtStartIso);
  const dtStartLocal = formatDtStartLocal(startDate, timezone);
  const cleanRule = rrule.replace(/^RRULE:/i, '').trim();
  const hasSkip = /SKIP=/i.test(cleanRule);
  const hasRscale = /RSCALE=/i.test(cleanRule);

  const prefixParts: string[] = [];
  if (!hasRscale) prefixParts.push('RSCALE=GREGORIAN');
  if (!hasSkip) prefixParts.push('SKIP=BACKWARD');

  const finalRule =
    prefixParts.length > 0 ? `${prefixParts.join(';')};${cleanRule}` : cleanRule;

  return `DTSTART;TZID=${timezone}:${dtStartLocal}\nRRULE:${finalRule}`;
}

/**
 * Computes the next occurrence ISO string strictly after `afterIso` using RFC 5545 + RFC 7529
 * (`rrule-temporal` + IANA timezone).
 */
export function getNextOccurrence(
  dtStartIso: string,
  rrule: string,
  afterIso: string,
  timezone: string = DEFAULT_TIMEZONE
): string | null {
  const rruleString = buildIcsSnippet(dtStartIso, rrule, timezone);
  const engine = new RRuleTemporal({ rruleString });
  const afterDate = new Date(afterIso);
  const next = engine.next(afterDate, false);
  if (!next) return null;
  return new Date(next.epochMilliseconds).toISOString();
}

/**
 * Tamamlanan tekrarlı görevin bir sonraki tekrarını üretir. Hesap ertelenmiş zamandan değil
 * serinin asıl takviminden yapılır; erken tamamlanan görev aynı tekrarı yeniden doğurmaz.
 */
export function buildNextOccurrence(
  reminder: Reminder,
  now: Date,
  newId: string
): Reminder | null {
  if (!reminder.recurrenceRule) return null;
  const { seriesStartAt, occurrenceAt } = getSeriesAnchors(reminder);
  const after = new Date(Math.max(now.getTime(), new Date(occurrenceAt).getTime()));
  const nextIso = getNextOccurrence(
    seriesStartAt,
    reminder.recurrenceRule,
    after.toISOString(),
    reminder.timezone
  );
  if (!nextIso) return null;

  return {
    id: newId,
    title: reminder.title,
    ...(reminder.note ? { note: reminder.note } : {}),
    dueAt: nextIso,
    timezone: reminder.timezone,
    recurrenceRule: reminder.recurrenceRule,
    seriesStartAt,
    occurrenceAt: nextIso,
    priority: reminder.priority,
    escalationLevel: reminder.priority === 'high' ? 2 : 1,
    snoozeCount: 0,
    snoozeHistory: [],
    status: 'scheduled',
    createdAt: now.toISOString(),
  };
}

/**
 * "Bu seferlik atla": görev tamamlandı sayılmadan sıradaki tekrara geçer. Kimliği aynı kaldığı
 * için geri almak eski kaydı yazmaktan ibarettir. Seri bittiyse görev arşivlenir.
 */
export function skipOccurrence(reminder: Reminder, now: Date): Reminder {
  const next = buildNextOccurrence(reminder, now, reminder.id);
  return next ? { ...next, createdAt: reminder.createdAt } : archiveReminder(reminder);
}

/**
 * Returns all occurrences in a time range [startIso, endIso].
 */
export function getOccurrencesBetween(
  dtStartIso: string,
  rrule: string,
  startIso: string,
  endIso: string,
  timezone: string = DEFAULT_TIMEZONE
): string[] {
  const rruleString = buildIcsSnippet(dtStartIso, rrule, timezone);
  const engine = new RRuleTemporal({ rruleString });
  const list = engine.between(new Date(startIso), new Date(endIso), true);
  return list.map((zdt) => new Date(zdt.epochMilliseconds).toISOString());
}

/**
 * Lightweight Turkish human-readable formatter for RFC 5545 RRULE strings.
 * (Replaces rrule-temporal/totext which does not ship Turkish locale.)
 */
export function formatRRuleTurkish(rrule: string): string {
  const clean = rrule.replace(/^RRULE:/i, '').trim();
  const params: Record<string, string> = {};
  for (const part of clean.split(';')) {
    const [k, v] = part.split('=');
    if (k && v) {
      params[k.toUpperCase()] = v.toUpperCase();
    }
  }

  const freq = params.FREQ;
  const interval = params.INTERVAL ? parseInt(params.INTERVAL, 10) : 1;
  const byDay = params.BYDAY;
  const byMonthDay = params.BYMONTHDAY;

  if (freq === 'DAILY') {
    return interval > 1 ? `${interval} günde bir` : 'Her gün';
  }

  if (freq === 'WEEKLY') {
    if (byDay === 'MO,TU,WE,TH,FR') return 'Her hafta içi';
    if (byDay === 'SA,SU') return 'Her hafta sonu';
    if (byDay) {
      const days = byDay
        .split(',')
        .map((d) => DAY_LABELS_TR[d] ?? d)
        .join(', ');
      return interval > 1 ? `${interval} haftada bir ${days}` : `Her ${days}`;
    }
    return interval > 1 ? `${interval} haftada bir` : 'Her hafta';
  }

  if (freq === 'MONTHLY') {
    if (byMonthDay === '-1') return 'Her ay sonu';
    if (byMonthDay) return `Her ayın ${byMonthDay}. günü`;
    return interval > 1 ? `${interval} ayda bir` : 'Her ay';
  }

  if (freq === 'YEARLY') {
    return interval > 1 ? `${interval} yılda bir` : 'Her yıl';
  }

  return `Tekrarlı (${pad2(interval)})`;
}
