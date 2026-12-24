import { describe, expect, it } from 'vitest';
import { parseCapture } from '../src/parser/captureInput';
import { buildNextOccurrence, skipOccurrence } from '../src/recurrence/recurrenceEngine';
import {
  computeEscalationLevel,
  getNextWakeDelayMs,
  reconcileMissedReminders,
} from '../src/scheduler/deterministicScheduler';
import { endFocus, focusJustEnded, startFocus, stopFocus } from '../src/state/focusTimer';
import {
  archiveReminder,
  completeReminder,
  requestSnooze,
  restoreCompleted,
} from '../src/state/stateMachine';
import { parseBackup } from '../src/storage/backup';
import type { Reminder } from '../src/types/reminder';
import { splitNote } from '../src/ui/noteParts';

// 24 Aralık 2026 Perşembe, 15:00 (İstanbul)
const NOW = new Date('2026-12-24T12:00:00.000Z');
const at = (m: number) => new Date(NOW.getTime() + m * 60_000);
const iso = (m: number) => at(m).toISOString();

function make(overrides: Partial<Reminder> = {}): Reminder {
  return {
    id: 'r1',
    title: 'İlaç al',
    dueAt: NOW.toISOString(),
    timezone: 'Europe/Istanbul',
    priority: 'normal',
    escalationLevel: 1,
    snoozeCount: 0,
    snoozeHistory: [],
    status: 'scheduled',
    createdAt: '2026-12-01T06:00:00.000Z',
    ...overrides,
  };
}

describe('Bu seferlik atla', () => {
  const daily = make({
    dueAt: '2026-12-24T06:00:00.000Z',
    recurrenceRule: 'FREQ=DAILY',
    note: 'Tok karnına',
  });

  it('tamamlandı saymadan sıradaki tekrara geçer, kimliği ve notu korur', () => {
    const next = skipOccurrence(daily, NOW);
    expect(next).toMatchObject({
      id: 'r1',
      dueAt: '2026-12-25T06:00:00.000Z',
      status: 'scheduled',
      note: 'Tok karnına',
      createdAt: daily.createdAt,
    });
    expect(next.completedAt).toBeUndefined();
  });

  it('henüz gelmemiş tekrar atlanınca bir sonrakine geçer', () => {
    const weekly = make({ dueAt: '2026-12-28T06:00:00.000Z', recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO' });
    expect(skipOccurrence(weekly, NOW).dueAt).toBe('2027-01-04T06:00:00.000Z');
  });

  it('ertelenmiş tekrar atlanınca seri asıl saatinde sürer, erteleme sayacı sıfırlanır', () => {
    const res = requestSnooze(daily, { newDueAt: iso(90), reason: 'busy', now: NOW });
    const next = skipOccurrence(res.reminder, NOW);
    expect(next.dueAt).toBe('2026-12-25T06:00:00.000Z');
    expect(next.snoozeCount).toBe(0);
  });

  it('günlerdir bekleyen tekrar geçmişe değil geleceğe atlar', () => {
    expect(skipOccurrence({ ...daily, dueAt: '2026-12-20T06:00:00.000Z' }, NOW).dueAt).toBe(
      '2026-12-25T06:00:00.000Z'
    );
  });

  it('seride başka tekrar yoksa görev arşivlenir', () => {
    expect(skipOccurrence({ ...daily, recurrenceRule: 'FREQ=DAILY;COUNT=1' }, NOW).status).toBe('archived');
  });

  it('önceki tekrarın tamamlanması geri alınınca seri çiftlenmez', () => {
    const next = buildNextOccurrence(daily, NOW, 'r2')!;
    const done = { ...completeReminder(daily, NOW), nextOccurrenceId: 'r2' };
    expect(restoreCompleted(done, [done, skipOccurrence(next, NOW)]).deleteId).toBe('r2');
  });
});

describe('Not ve bağlantı', () => {
  const links = (note: string) => splitNote(note).filter((p) => p.href).map((p) => [p.text, p.href]);

  it('bağlantı, e-posta ve telefonu tanır; sondaki noktalamayı almaz', () => {
    expect(links('Toplantı: https://zoom.us/j/123?pwd=a.b, sonra www.ornek.com.')).toEqual([
      ['https://zoom.us/j/123?pwd=a.b', 'https://zoom.us/j/123?pwd=a.b'],
      ['www.ornek.com', 'https://www.ornek.com'],
    ]);
    expect(links('Ara: 0532 123 45 67 veya +90 (212) 123-45-67, ali@ornek.com')).toEqual([
      ['0532 123 45 67', 'tel:05321234567'],
      ['+90 (212) 123-45-67', 'tel:+902121234567'],
      ['ali@ornek.com', 'mailto:ali@ornek.com'],
    ]);
  });

  it('sıradan sayıyı ve tehlikeli şemayı bağlantı yapmaz, metni eksiltmez', () => {
    const note = 'Sipariş 123456789012345, javascript:alert(1) file:///c:/x\nikinci satır';
    expect(links(note)).toEqual([]);
    expect(splitNote(note).map((p) => p.text).join('')).toBe(note);
  });

  it('girişe yapıştırılan bağlantı nota taşınır, içindeki sayılar saat sanılmaz', () => {
    const parsed = parseCapture('yarın 14:30 ekip toplantısı https://zoom.us/j/12:45?gun=25', NOW);
    expect(parsed.title.toLocaleLowerCase('tr')).toBe('ekip toplantısı');
    expect(parsed.dueAt).toBe('2026-12-25T11:30:00.000Z');
    expect(parsed.note).toBe('https://zoom.us/j/12:45?gun=25');
  });

  it('yalnızca bağlantı yazılırsa başlık boş kalmaz', () => {
    const parsed = parseCapture('https://ornek.com/yazi', NOW);
    expect(parsed.title).toContain('ornek.com/yazi');
    expect(parsed.note).toBeUndefined();
  });

  it('yedekten geri gelir ve sonraki tekrara geçer', () => {
    const r = make({ note: 'Kapı kodu 4412', recurrenceRule: 'FREQ=DAILY' });
    const json = JSON.stringify({ app: 'simdi-reminder', reminders: [r, { ...r, id: 'r2', note: 5 }] });
    expect(parseBackup(json).reminders.map((x) => x.note)).toEqual(['Kapı kodu 4412', undefined]);
    expect(buildNextOccurrence(r, NOW, 'r3')?.note).toBe('Kapı kodu 4412');
  });
});

describe('Sadece 5 dakika', () => {
  const overdue = make({ dueAt: iso(-7), status: 'notified', escalationLevel: 2 });
  const running = startFocus(overdue, NOW);
  const notices = (r: Reminder, m: number) => {
    const { activeNow, missed } = reconcileMissedReminders([r], at(m));
    return [...activeNow, ...missed].map((x) => x.escalationLevel);
  };

  it('sayaç sürerken aynı görev için uyarı çıkmaz', () => {
    expect(running.focusUntil).toBe(iso(5));
    for (let m = 0; m < 5; m++) expect(notices(running, m)).toEqual([]);
    const critical = startFocus(make({ priority: 'high', dueAt: iso(3) }), NOW);
    for (let m = 0; m < 5; m++) expect(notices(critical, m)).toEqual([]);
  });

  it('zamanlayıcı tam bitişte uyanır ve bitiş bir kez bildirilir', () => {
    expect(getNextWakeDelayMs([running], NOW)).toBe(5 * 60_000);
    expect(focusJustEnded(running, at(4))).toBe(false);
    expect(focusJustEnded(running, at(5))).toBe(true);
    const ended = endFocus(running, at(5));
    expect(focusJustEnded(ended, at(5))).toBe(false);
    expect(notices(ended, 5)).toEqual([]);
  });

  it('süre dolduktan sonra yanıt gelmezse uyarılar bitişten itibaren sayılır', () => {
    const ended = endFocus(running, at(5));
    expect(notices(ended, 9)).toEqual([]);
    expect(notices(ended, 10)).toEqual([2]);
    expect(computeEscalationLevel(ended, at(20))).toBe(3);
  });

  it('uygulama kapalıyken biten sayaç geç bildirilmez', () => {
    expect(focusJustEnded(running, at(30))).toBe(false);
    expect(notices(running, 30)).toEqual([3]);
  });

  it('zamanından önce başlanan görevin asıl hatırlatması yerinde kalır', () => {
    const early = endFocus(startFocus(make({ dueAt: iso(60) }), NOW), at(5));
    expect(early.status).toBe('scheduled');
    expect(notices(early, 30)).toEqual([]);
    expect(notices(early, 60)).toEqual([1]);
  });

  it('durdurunca hemen uyarı patlamaz, asıl takvim sürer', () => {
    const stopped = stopFocus(startFocus({ ...overdue, escalationLevel: 1 }, NOW), at(1));
    expect(stopped.focusUntil).toBeUndefined();
    expect(notices(stopped, 1)).toEqual([]);
    expect(notices(stopped, 8)).toEqual([3]);
    expect(stopFocus(startFocus(make({ dueAt: iso(60) }), NOW), at(1)).status).toBe('scheduled');
  });

  it('erteleme, tamamlama, arşivleme ve atlama sayacı kapatır', () => {
    const snoozed = requestSnooze(running, { newDueAt: iso(20), reason: 'busy', now: NOW }).reminder;
    const skipped = skipOccurrence({ ...running, recurrenceRule: 'FREQ=DAILY' }, NOW);
    for (const r of [snoozed, skipped, completeReminder(running, NOW), archiveReminder(running)]) {
      expect(r.focusUntil).toBeUndefined();
    }
  });
});
