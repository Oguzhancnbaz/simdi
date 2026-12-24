import {
  addDays,
  addMinutes,
  addMonths,
  addYears,
  endOfDay,
  isSameDay,
  setHours,
  setMilliseconds,
  setMinutes,
  setSeconds,
  startOfDay,
  startOfWeek,
} from 'date-fns';
import type {
  EscalationLevel,
  HighlightToken,
  ParsedCaptureResult,
  ReminderPriority,
} from '../types/reminder';
import { formatRRuleTurkish, getNextOccurrence } from '../recurrence/recurrenceEngine';

/** Tarih hesapları cihazın yerel saatiyle yapıldığı için tekrar kuralı da aynı dilimi kullanır. */
export function getDeviceTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Istanbul';
}

/** Anahtarlar `fold` edilmiş (Türkçe karaktersiz) biçimdedir. */
const WEEKDAYS: Record<string, { jsDay: number; rruleDay: string }> = {
  pazar: { jsDay: 0, rruleDay: 'SU' },
  pazartesi: { jsDay: 1, rruleDay: 'MO' },
  pzt: { jsDay: 1, rruleDay: 'MO' },
  sali: { jsDay: 2, rruleDay: 'TU' },
  carsamba: { jsDay: 3, rruleDay: 'WE' },
  persembe: { jsDay: 4, rruleDay: 'TH' },
  cuma: { jsDay: 5, rruleDay: 'FR' },
  cumartesi: { jsDay: 6, rruleDay: 'SA' },
  cmt: { jsDay: 6, rruleDay: 'SA' },
};
const RRULE_DAY_ORDER = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

const MONTHS = [
  'ocak', 'subat', 'mart', 'nisan', 'mayis', 'haziran',
  'temmuz', 'agustos', 'eylul', 'ekim', 'kasim', 'aralik',
];

type DayPart = 'sabah' | 'ogle' | 'ogledensonra' | 'ikindi' | 'aksam' | 'gece';

const DAY_PART_DEFAULTS: Record<DayPart, { hour: number; minute: number }> = {
  sabah: { hour: 9, minute: 0 },
  ogle: { hour: 12, minute: 30 },
  ogledensonra: { hour: 15, minute: 0 },
  ikindi: { hour: 16, minute: 0 },
  aksam: { hour: 20, minute: 0 },
  gece: { hour: 22, minute: 0 },
};

const NUMBER_WORDS: Record<string, number> = {
  bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10,
  'on bes': 15, yirmi: 20, otuz: 30,
};

// Regex parçaları
const NUM = '\\d+|bir|iki|[üu][çc]|d[öo]rt|be[şs]|alt[ıi]|yedi|sekiz|dokuz|on\\s+be[şs]|on|yirmi|otuz';
const DAY = 'pazartesi|pzt|sal[ıi]|[çc]ar[şs]amba|per[şs]embe|cumartesi|cmt|cuma|pazar';
const DAY_TAIL = "(?:['’]?(?:ya|ye))?(?:\\s+g[üu]n[üu])?";
const MONTH =
  'ocak|[şs]ubat|mart|nisan|may[ıi]s|haziran|temmuz|a[ğg]ustos|eyl[üu]l|ekim|kas[ıi]m|aral[ıi]k';
const PART = '[öo][ğg]leden\\s+sonra|sabah|[öo][ğg]len|[öo][ğg]le|ikindi|ak[şs]am|gece';
/** Bu birimlerden önce gelen yalın sayı saat değildir: "her gün 10 sayfa oku". */
const UNIT_AFTER_NUMBER =
  /^\s*(?:%|₺|(?:sayfa|litre|lt|bardak|fincan|adet|tane|kg|kilo|gram|gr|km|metre|kişi|dakika|dk|saat|saniye|sn|kez|kere|defa|tl|lira|euro|dolar|set|tekrar|ders|bölüm|soru|gün|hafta|ay|yıl|kutu|paket|şişe|ekmek|yumurta|makale|kelime|adım|şınav|mekik)(?![\p{L}]))/iu;

function fold(s: string): string {
  return s
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i')
    .replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .replace(/\s+/g, ' ')
    .trim();
}

function toTrLower(input: string): string {
  return input.toLocaleLowerCase('tr-TR');
}

function parseNumber(s: string): number {
  const folded = fold(s);
  return NUMBER_WORDS[folded] ?? parseInt(folded, 10);
}

function toDayPart(s: string): DayPart {
  const key = fold(s).replace(' ', '');
  return key === 'oglen' ? 'ogle' : (key as DayPart);
}

function atTime(date: Date, hour: number, minute: number): Date {
  return setMilliseconds(setSeconds(setMinutes(setHours(date, hour), minute), 0), 0);
}

/** Bugünden başlayarak verilen günlerden ilkini bulur. */
function firstMatchingDay(from: Date, jsDays: number[], includeToday = true): Date {
  for (let i = includeToday ? 0 : 1; i <= 7; i++) {
    const candidate = addDays(from, i);
    if (jsDays.includes(candidate.getDay())) return candidate;
  }
  return from;
}

function dayOfMonthClamped(year: number, month: number, day: number): Date {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, lastDay));
}

/** Geçerli takvim günü değilse (31.02 gibi) null. */
function calendarDate(year: number, month: number, day: number): Date | null {
  const d = new Date(year, month, day);
  return d.getMonth() === month && d.getDate() === day ? d : null;
}

/** Zamanı belirtilmemiş "bugün" görevi: bir saat sonra, ama gece yarısını aşmadan. */
function laterToday(now: Date): Date {
  const inAnHour = setMilliseconds(setSeconds(addMinutes(now, 60), 0), 0);
  return isSameDay(inAnHour, now)
    ? inAnHour
    : setMilliseconds(setSeconds(endOfDay(now), 0), 0);
}

/** "akşam 8" → 20, "öğlen 1" → 13, "gece 1" → ertesi günün 01'i. */
function resolveDayPartHour(hour: number, part: DayPart | null): { hour: number; nextDay: boolean } {
  if (part === 'gece') {
    if (hour === 12 || hour === 0) return { hour: 0, nextDay: true };
    if (hour <= 5) return { hour, nextDay: true };
    if (hour < 12) return { hour: hour + 12, nextDay: false };
  }
  if ((part === 'aksam' || part === 'ikindi' || part === 'ogledensonra') && hour >= 1 && hour < 12) {
    return { hour: hour + 12, nextDay: false };
  }
  if (part === 'ogle' && hour >= 1 && hour <= 5) return { hour: hour + 12, nextDay: false };
  return { hour, nextDay: false };
}

/** Yalın bir sayı ("akşam 8", "yarın 16") saat olarak makul mü? */
function isPlausibleBareHour(hour: number, part: DayPart | null): boolean {
  if (hour > 23) return false;
  switch (part) {
    case 'aksam':
      return (hour >= 5 && hour <= 11) || hour >= 17;
    case 'ogle':
      return hour <= 3 ? hour >= 1 : hour >= 11 && hour <= 15;
    case 'ogledensonra':
    case 'ikindi':
      return (hour >= 1 && hour <= 6) || (hour >= 13 && hour <= 18);
    case 'sabah':
      return hour >= 4 && hour <= 11;
    case 'gece':
      return hour <= 5 || hour >= 9;
    default:
      return hour >= 7;
  }
}

interface Span {
  start: number;
  end: number;
  kind: HighlightToken['kind'];
}

function stripSpans(raw: string, spans: Span[]): string {
  if (spans.length === 0) return raw.trim();
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const s of sorted) {
    if (s.start > cursor) {
      out += raw.slice(cursor, s.start);
    }
    cursor = Math.max(cursor, s.end);
  }
  if (cursor < raw.length) {
    out += raw.slice(cursor);
  }
  return out
    .replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Unicode-safe Turkish word boundary helpers (handles ç, ğ, ı, İ, ö, ş, ü accurately)
const WB_START = '(?<![\\p{L}\\p{N}_])';
const WB_END = '(?![\\p{L}\\p{N}_])';

function trRegex(pattern: string, flags = 'iu'): RegExp {
  return new RegExp(`${WB_START}(?:${pattern})${WB_END}`, flags);
}

/**
 * Türkçe öncelikli iki aşamalı deterministik doğal dil tarih/saat/tekrar/öncelik ayrıştırıcısı.
 */
export function parseTurkishReminder(
  input: string,
  now: Date = new Date(),
  timezone: string = getDeviceTimezone()
): ParsedCaptureResult {
  const raw = input.trim();
  const lower = toTrLower(raw);
  const spans: Span[] = [];

  let priority: ReminderPriority = 'normal';
  let recurrenceRule: string | undefined;
  let targetDate = new Date(now.getTime());
  let hour: number | null = null;
  let minute = 0;
  let dayPart: DayPart | null = null;
  let hasDateMatch = false;
  let hasTimeMatch = false;
  /** Zamanı süreyle tam olarak belirlendi ("2 saat sonra"); saat aranmaz. */
  let isExact = false;
  /** Tekil gün adı bugüne denk gelirse ve saat geçmişse gelecek haftaya atılır. */
  let isWeekdayName = false;

  const isFree = (start: number, end: number) =>
    !spans.some((s) => start < s.end && end > s.start);

  /** Kalıbın boştaki ilk eşleşmesini bulur ve işaretler. */
  const take = (
    pattern: string,
    kind: HighlightToken['kind'],
    accept: (m: RegExpExecArray) => boolean = () => true
  ): RegExpExecArray | null => {
    const regex = trRegex(pattern, 'giu');
    let m: RegExpExecArray | null;
    while ((m = regex.exec(lower)) !== null) {
      const end = m.index + m[0].length;
      if (isFree(m.index, end) && accept(m)) {
        spans.push({ start: m.index, end, kind });
        return m;
      }
    }
    return null;
  };

  // 1. Öncelik belirteçleri (!, acil, kritik, önemli)
  const priorityRegex = new RegExp(
    `(?:^|\\s)(!+|${WB_START}(?:acil|kritik|önemli|onemli)${WB_END})(?=\\s|$|[.,!?])`,
    'giu'
  );
  let pMatch: RegExpExecArray | null;
  while ((pMatch = priorityRegex.exec(lower)) !== null) {
    const token = pMatch[1];
    const start = pMatch.index + pMatch[0].indexOf(token);
    priority = 'high';
    spans.push({ start, end: start + token.length, kind: 'priority' });
  }

  // 2. Tekrarlama kuralları (RFC 5545 RRULE)
  let m: RegExpExecArray | null;
  if (take('her\\s+hafta\\s+i[çc]i|hafta\\s+i[çc]i\\s+her\\s+g[üu]n', 'recurrence')) {
    recurrenceRule = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    targetDate = firstMatchingDay(now, [1, 2, 3, 4, 5]);
  } else if (take('her\\s+hafta\\s+sonu', 'recurrence')) {
    recurrenceRule = 'FREQ=WEEKLY;BYDAY=SA,SU';
    targetDate = firstMatchingDay(now, [0, 6]);
  } else if (
    // "her pazartesi", "her hafta cuma", "her salı ve perşembe"
    (m = take(
      `her\\s+(?:hafta\\s+)?((?:${DAY})(?:(?:\\s*,\\s*|\\s+ve\\s+|\\s+)(?:${DAY}))*)(?:\\s+g[üu]n(?:[üu]|leri))?`,
      'recurrence'
    ))
  ) {
    const days = [...m[1].matchAll(trRegex(DAY, 'giu'))].map((d) => WEEKDAYS[fold(d[0])]);
    const codes = RRULE_DAY_ORDER.filter((code) => days.some((d) => d.rruleDay === code));
    recurrenceRule = `FREQ=WEEKLY;BYDAY=${codes.join(',')}`;
    targetDate = firstMatchingDay(now, days.map((d) => d.jsDay));
  } else if (
    // "2 günde bir", "her iki haftada bir", "haftada bir"
    (m = take(
      `(?:her\\s+)?(?:(${NUM})\\s+)?(g[üu]nde|haftada|ayda|y[ıi]lda)\\s+bir(?:\\s+(?:kez|kere|defa))?`,
      'recurrence'
    ))
  ) {
    const count = m[1] ? Math.max(1, parseNumber(m[1])) : 1;
    const freq = { g: 'DAILY', h: 'WEEKLY', a: 'MONTHLY', y: 'YEARLY' }[m[2][0]];
    recurrenceRule = `FREQ=${freq}${count > 1 ? `;INTERVAL=${count}` : ''}`;
  } else if ((m = take("her\\s+ay[ıi]n\\s+(\\d{1,2})(?:['’]\\p{L}{1,6}|s[ıiuü]|[ıiuü])?", 'recurrence'))) {
    const day = Math.min(31, Math.max(1, parseInt(m[1], 10)));
    recurrenceRule = `FREQ=MONTHLY;BYMONTHDAY=${day}`;
    const thisMonth = dayOfMonthClamped(now.getFullYear(), now.getMonth(), day);
    targetDate =
      thisMonth >= startOfDay(now)
        ? thisMonth
        : dayOfMonthClamped(now.getFullYear(), now.getMonth() + 1, day);
  } else if (take('her\\s+ay(?:[ıi]n)?\\s+sonu(?:nda)?', 'recurrence')) {
    recurrenceRule = 'FREQ=MONTHLY;BYMONTHDAY=-1';
    targetDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  } else if ((m = take('her\\s+(g[üu]n|sabah|ak[şs]am|gece|hafta|ay|y[ıi]l)', 'recurrence'))) {
    const unit = fold(m[1]);
    if (unit === 'hafta') recurrenceRule = 'FREQ=WEEKLY';
    else if (unit === 'ay') recurrenceRule = 'FREQ=MONTHLY';
    else if (unit === 'yil') recurrenceRule = 'FREQ=YEARLY';
    else recurrenceRule = 'FREQ=DAILY';
    if (unit === 'sabah' || unit === 'aksam' || unit === 'gece') dayPart = unit;
  }
  if (recurrenceRule) hasDateMatch = true;

  // 3. Göreli süreler ("yarım saat sonra", "1 saat 30 dk sonra", "bir buçuk saat sonra")
  m = take(
    `(yar[ıi]m|${NUM})(\\s+bu[çc]uk|[.,]5)?\\s*(dk|dakika|saat)(?:\\s+(${NUM})\\s*(?:dk|dakika))?\\s+sonra`,
    'time'
  );
  if (m) {
    const amount = fold(m[1]) === 'yarim' ? 0.5 : parseNumber(m[1]) + (m[2] ? 0.5 : 0);
    const extra = m[4] ? parseNumber(m[4]) : 0;
    targetDate = addMinutes(now, Math.round(amount * (m[3] === 'saat' ? 60 : 1)) + extra);
    hasDateMatch = true;
    hasTimeMatch = true;
    isExact = true;
  }

  // 4. Tarihler
  if (!hasDateMatch) {
    let date: Date | null = null;
    const today = startOfDay(now);
    const inYear = (month: number, day: number, year?: string): Date | null => {
      if (year) return calendarDate(parseInt(year, 10), month, day);
      const thisYear = calendarDate(now.getFullYear(), month, day);
      if (thisYear && thisYear >= today) return thisYear;
      return calendarDate(now.getFullYear() + 1, month, day);
    };
    const setDate = (d: Date | null): boolean => {
      date = d;
      return d !== null;
    };

    if ((m = take(`(${NUM})\\s*(g[üu]n|hafta|ay|y[ıi]l)\\s+sonra`, 'date'))) {
      const n = parseNumber(m[1]);
      const unit = fold(m[2]);
      date =
        unit === 'gun' ? addDays(now, n)
        : unit === 'hafta' ? addDays(now, n * 7)
        : unit === 'ay' ? addMonths(now, n)
        : addYears(now, n);
    } else if (
      // GG.AA.YYYY veya GG/AA/YYYY
      take('(\\d{1,2})[./](\\d{1,2})[./](\\d{4})', 'date', (x) =>
        setDate(inYear(parseInt(x[2], 10) - 1, parseInt(x[1], 10), x[3]))
      ) ||
      // "25 aralık", "3 mart 2027 çarşamba"
      take(
        `(\\d{1,2})\\s+(${MONTH})(?:\\s+(\\d{4}))?(?:['’]?(?:da|de|ta|te))?(?:\\s+(?:${DAY})(?:\\s+g[üu]n[üu])?)?`,
        'date',
        (x) => setDate(inYear(MONTHS.indexOf(fold(x[2])), parseInt(x[1], 10), x[3]))
      ) ||
      // "25/12"; noktalı biçim saatle karışmasın diye yalnızca 24 ve üzeri günlerde: "25.12"
      take('(?:(\\d{1,2})/|(2[4-9]|3[01])\\.)(0[1-9]|1[0-2])', 'date', (x) =>
        setDate(inYear(parseInt(x[3], 10) - 1, parseInt(x[1] ?? x[2], 10)))
      )
    ) {
      // tarih setDate ile alındı
    } else if (
      (m = take(
        `(?:haftaya|(?:gelecek|[öo]n[üu]m[üu]zdeki)\\s+hafta)(?:\\s+(?:(${DAY})${DAY_TAIL}|bug[üu]n))?`,
        'date'
      ))
    ) {
      if (m[1]) {
        const { jsDay } = WEEKDAYS[fold(m[1])];
        date = addDays(startOfWeek(now, { weekStartsOn: 1 }), 7 + ((jsDay + 6) % 7));
      } else {
        date = addDays(now, 7);
      }
    } else if (take('(?:gelecek|[öo]n[üu]m[üu]zdeki)\\s+ay', 'date')) {
      date = addMonths(now, 1);
    } else if ((m = take(`(?:gelecek|[öo]n[üu]m[üu]zdeki)\\s+(${DAY})${DAY_TAIL}`, 'date'))) {
      date = firstMatchingDay(now, [WEEKDAYS[fold(m[1])].jsDay], false);
    } else if (take('[öo]b[üu]r\\s+g[üu]n', 'date')) {
      date = addDays(now, 2);
    } else if (take('yar[ıi]n', 'date')) {
      date = addDays(now, 1);
    } else if (take('bug[üu]n', 'date')) {
      date = now;
    } else if ((m = take(`bu\\s+(${PART})`, 'date'))) {
      date = now;
      dayPart = toDayPart(m[1]);
    } else if (take('(?:bu\\s+)?hafta\\s+sonu', 'date')) {
      date = firstMatchingDay(now, [0, 6]);
    } else if ((m = take(`(?:bu\\s+)?(${DAY})${DAY_TAIL}`, 'date'))) {
      date = firstMatchingDay(now, [WEEKDAYS[fold(m[1])].jsDay]);
      isWeekdayName = true;
    }

    if (date) {
      targetDate = date;
      hasDateMatch = true;
    }
  }

  // 5. Gün bölümleri ("sabah", "bu akşam", "öğleden sonra")
  if (!dayPart && !isExact && (m = take(`(?:bu\\s+)?(${PART})`, 'time'))) {
    dayPart = toDayPart(m[1]);
  }

  // 6. Açık saat ("14:30", "14.30", "saat 16", "16'da", "yarın 16", "akşam 8")
  let isLooseHour = false;
  if (!isExact) {
    if (
      (m = take(
        "(?:saat\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)(?:(?:['’]|\\s)?(?:de|da|te|ta))?",
        'time',
        // "12.50 tl" bir fiyattır, saat değil
        (x) => !(x[0].includes('.') && UNIT_AFTER_NUMBER.test(lower.slice(x.index + x[0].length)))
      ))
    ) {
      hour = parseInt(m[1], 10);
      minute = parseInt(m[2], 10);
    } else if (
      (m = take(
        "saat\\s+([01]?\\d|2[0-3])(?:(?:['’]|\\s)?(?:de|da|te|ta))?|([01]?\\d|2[0-3])(?:['’]|\\s)?(?:de|da|te|ta)",
        'time'
      ))
    ) {
      hour = parseInt(m[1] ?? m[2], 10);
      isLooseHour = true;
    } else if (hasDateMatch || dayPart) {
      // Yalın sayı yalnızca tarih/gün bölümünün hemen ardındaysa ve birim izlemiyorsa saattir
      m = take('([01]?\\d|2[0-3])', 'time', (x) => {
        const followsDate = spans.some(
          (s) =>
            s.kind !== 'priority' && s.end <= x.index && /^\s*$/.test(lower.slice(s.end, x.index))
        );
        return (
          followsDate &&
          !/^[.,:/]\d/.test(lower.slice(x.index + x[0].length)) &&
          isPlausibleBareHour(parseInt(x[1], 10), dayPart) &&
          !UNIT_AFTER_NUMBER.test(lower.slice(x.index + x[0].length))
        );
      });
      if (m) {
        hour = parseInt(m[1], 10);
        isLooseHour = true;
      }
    }
    if (hour !== null) hasTimeMatch = true;
  }

  // 7. "5 dk su iç": "sonra" yoksa süre, ancak başka tarih/saat yazılmadıysa zaman sayılır
  if (!hasDateMatch && !hasTimeMatch && !dayPart) {
    m = take('(yar[ıi]m|\\d+)\\s*(dk|dakika|saat)', 'time');
    if (m) {
      const amount = fold(m[1]) === 'yarim' ? 0.5 : parseInt(m[1], 10);
      targetDate = addMinutes(now, Math.round(amount * (m[2] === 'saat' ? 60 : 1)));
      hasDateMatch = true;
      hasTimeMatch = true;
      isExact = true;
    }
  }

  // 8. Tarih & saat birleştirme ve geleceğe sarma (forward-date)
  if (!isExact) {
    const isToday = isSameDay(targetDate, now);
    if (hour !== null) {
      const resolved = resolveDayPartHour(hour, dayPart);
      targetDate = atTime(targetDate, resolved.hour, minute);
      // "gece 1" ertesi güne aittir; saat zaten gece yarısını geçtiyse bu geceyi kasteder
      const isStillTonight = isToday && now.getHours() < 6 && targetDate > now;
      if (resolved.nextDay && !isStillTonight) targetDate = addDays(targetDate, 1);

      // "bugün 8'de" saat 10'da yazıldıysa akşam 8'dir
      if (isToday && isLooseHour && !dayPart && hasDateMatch && !recurrenceRule && !isWeekdayName) {
        const evening = atTime(targetDate, resolved.hour + 12, minute);
        if (targetDate <= now && hour >= 1 && hour < 12 && evening > now) targetDate = evening;
      }
    } else if (dayPart) {
      targetDate = atTime(targetDate, DAY_PART_DEFAULTS[dayPart].hour, DAY_PART_DEFAULTS[dayPart].minute);
      hasTimeMatch = true;
    } else if (hasDateMatch) {
      targetDate = atTime(targetDate, 9, 0);
    } else {
      targetDate = setMilliseconds(setSeconds(addMinutes(now, 60), 0), 0);
    }

    if (targetDate <= now) {
      if (recurrenceRule) {
        // İlk tekrar en yakın uygun gündür; aralık (INTERVAL) ondan sonra işler
        const next = getNextOccurrence(
          targetDate.toISOString(),
          recurrenceRule.replace(/;INTERVAL=\d+/, ''),
          now.toISOString(),
          timezone
        );
        if (next) targetDate = new Date(next);
      } else if (isWeekdayName) {
        targetDate = addDays(targetDate, 7);
      } else if (!hasDateMatch) {
        targetDate = addDays(targetDate, 1);
      } else if (hour === null && isToday) {
        targetDate = laterToday(now);
      }
    }
  }

  const title = stripSpans(raw, spans) || raw;
  const highlights: HighlightToken[] = [...spans]
    .sort((a, b) => a.start - b.start)
    .map((s) => ({
      text: raw.slice(s.start, s.end),
      kind: s.kind,
      start: s.start,
      end: s.end,
    }));

  const hasExplicitDateTime = hasDateMatch || hasTimeMatch;
  const escalationLevel: EscalationLevel = priority === 'high' ? 2 : 1;

  return {
    raw,
    title,
    dueAt: targetDate.toISOString(),
    timezone,
    ...(recurrenceRule
      ? {
          recurrenceRule,
          recurrenceLabel: formatRRuleTurkish(recurrenceRule),
        }
      : {}),
    priority,
    escalationLevel,
    highlights,
    hasExplicitDateTime,
    confidence: hasDateMatch && hasTimeMatch ? 'high' : hasExplicitDateTime ? 'medium' : 'fallback',
    isPast: targetDate <= now,
  };
}
