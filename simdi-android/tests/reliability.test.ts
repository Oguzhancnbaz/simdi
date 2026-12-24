import { describe, expect, it } from 'vitest';
import { buildNextOccurrence } from '../src/recurrence/recurrenceEngine';
import { getNextWakeDelayMs, reconcileMissedReminders } from '../src/scheduler/deterministicScheduler';
import {
  deferToTomorrowTriage,
  markAsNotified,
  requestSnooze,
  rescheduleReminder,
  restoreCompleted,
} from '../src/state/stateMachine';
import { parseBackup } from '../src/storage/backup';
import type { Reminder } from '../src/types/reminder';

const NOW = new Date('2026-12-19T12:00:00.000Z');
const minutesFromNow = (m: number) => new Date(NOW.getTime() + m * 60_000).toISOString();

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

describe('Kademeli eskalasyon gerçekten tetiklenir', () => {
  it('yanıtsız görev 0, 5 ve 15. dakikada birer kez bildirilir', () => {
    let r = make();
    const fired: Array<[number, number]> = [];
    for (let min = 0; min <= 30; min++) {
      const now = new Date(NOW.getTime() + min * 60_000);
      const { activeNow, missed } = reconcileMissedReminders([r], now);
      expect(missed).toHaveLength(0);
      for (const item of activeNow) {
        fired.push([min, item.escalationLevel]);
        r = markAsNotified(r, item.escalationLevel, now);
      }
    }
    expect(fired).toEqual([[0, 1], [5, 2], [15, 3]]);
  });

  it('yüksek öncelikli görev zamanından 2 dakika önce bildirilir ve tekrarlanmaz', () => {
    const r = make({ priority: 'high', escalationLevel: 2, dueAt: minutesFromNow(2) });
    const { activeNow } = reconcileMissedReminders([r], NOW);
    expect(activeNow.map((x) => x.escalationLevel)).toEqual([3]);
    const notified = markAsNotified(r, 3, NOW);
    expect(reconcileMissedReminders([notified], new Date(minutesFromNow(3))).activeNow).toEqual([]);
  });

  it('uygulama kapalıyken kaçan eskalasyon tek tek değil özette toplanır', () => {
    const r = make({ status: 'notified', dueAt: minutesFromNow(-180) });
    const { activeNow, missed } = reconcileMissedReminders([r], NOW);
    expect(activeNow).toHaveLength(0);
    expect(missed).toHaveLength(1);
  });

  it('zamanlayıcı tam bir sonraki adımda uyanır', () => {
    expect(getNextWakeDelayMs([make({ dueAt: minutesFromNow(10) })], NOW)).toBe(10 * 60_000);
    expect(getNextWakeDelayMs([make({ status: 'notified' })], NOW)).toBe(5 * 60_000);
    // Yaklaşma bildirimi verildikten sonra saniyede bir uyanmaz
    expect(getNextWakeDelayMs([make({ priority: 'high', dueAt: minutesFromNow(1) })], NOW)).toBe(60_000);
  });
});

describe('Tekrarlı görevlerin takvimi kaymaz', () => {
  const daily = make({ recurrenceRule: 'FREQ=DAILY', dueAt: '2026-12-19T06:00:00.000Z' }); // 09:00 TRT

  it('ertelenip tamamlanan günlük görev yarın yine asıl saatinde gelir', () => {
    const res = requestSnooze(daily, { newDueAt: '2026-12-19T11:17:00.000Z', reason: 'busy', now: NOW });
    expect(buildNextOccurrence(res.reminder, NOW, 'n')?.dueAt).toBe('2026-12-20T06:00:00.000Z');
  });

  it('yarına aktarılan haftalık görev kendi gününü korur', () => {
    const weekly = make({ recurrenceRule: 'FREQ=WEEKLY', dueAt: '2026-12-19T06:00:00.000Z' });
    const deferred = deferToTomorrowTriage(weekly, '2026-12-20T06:00:00.000Z');
    const next = buildNextOccurrence(deferred, new Date('2026-12-20T07:00:00.000Z'), 'n');
    expect(next?.dueAt).toBe('2026-12-26T06:00:00.000Z');
  });

  it('erken tamamlanan görev aynı tekrarı yeniden oluşturmaz', () => {
    const tonight = make({ recurrenceRule: 'FREQ=DAILY', dueAt: '2026-12-19T17:00:00.000Z' });
    expect(buildNextOccurrence(tonight, NOW, 'n')?.dueAt).toBe('2026-12-20T17:00:00.000Z');
  });

  it('ayın 31\'indeki aylık görev şubattan sonra 28\'inde takılı kalmaz', () => {
    const jan31 = make({ recurrenceRule: 'FREQ=MONTHLY', dueAt: '2027-01-31T06:00:00.000Z' });
    const feb = buildNextOccurrence(jan31, new Date('2027-01-31T07:00:00.000Z'), 'feb')!;
    const mar = buildNextOccurrence(feb, new Date('2027-02-28T07:00:00.000Z'), 'mar')!;
    expect(feb.dueAt).toBe('2027-02-28T06:00:00.000Z');
    expect(mar.dueAt).toBe('2027-03-31T06:00:00.000Z');
  });

  it('zamanı elle düzenlenen tekrarlı görev yeni saatten devam eder', () => {
    const moved = rescheduleReminder(daily, '2026-12-19T15:00:00.000Z');
    expect(buildNextOccurrence(moved, NOW, 'n')?.dueAt).toBe('2026-12-20T15:00:00.000Z');
  });
});

describe('Tamamlananı geri alma', () => {
  const done = make({
    recurrenceRule: 'FREQ=DAILY',
    status: 'completed',
    completedAt: NOW.toISOString(),
    nextOccurrenceId: 'n',
  });

  it('dokunulmamış sonraki tekrarı siler', () => {
    const res = restoreCompleted(done, [done, make({ id: 'n', recurrenceRule: 'FREQ=DAILY' })]);
    expect(res.deleteId).toBe('n');
    expect(res.restored.status).toBe('scheduled');
    expect(res.restored.recurrenceRule).toBe('FREQ=DAILY');
    expect(res.restored).not.toHaveProperty('completedAt');
  });

  it('seri zaten ilerlediyse ikinci bir seri başlatmaz', () => {
    const next = make({ id: 'n', recurrenceRule: 'FREQ=DAILY', status: 'snoozed', snoozeCount: 1 });
    const res = restoreCompleted(done, [done, next]);
    expect(res.deleteId).toBeUndefined();
    expect(res.restored).not.toHaveProperty('recurrenceRule');
  });
});

describe('Yedek içe aktarma', () => {
  const wrap = (reminders: unknown[]) =>
    JSON.stringify({ app: 'simdi-reminder', schemaVersion: 1, reminders });

  it('kendi dışa aktardığı kaydı aynen geri yükler', () => {
    const r = make({ recurrenceRule: 'FREQ=DAILY', seriesStartAt: NOW.toISOString(), firstMicroStep: 'aç' });
    expect(parseBackup(wrap([r])).reminders).toEqual([r]);
  });

  it('eksik alanları tamamlar, bozuk kayıtları atlar', () => {
    const { reminders, skipped } = parseBackup(
      wrap([
        { id: 'a', title: 'Eksik', dueAt: NOW.toISOString(), status: 'scheduled' },
        { id: 'b', title: 'Bozuk tarih', dueAt: 'dün', status: 'scheduled' },
        { id: 'c', title: 'Bilinmeyen durum', dueAt: NOW.toISOString(), status: 'x' },
        null,
      ])
    );
    expect(skipped).toBe(3);
    expect(reminders[0]).toMatchObject({ snoozeHistory: [], snoozeCount: 0, priority: 'normal' });
  });

  it('JSON olmayan dosyada Türkçe hata verir', () => {
    expect(() => parseBackup('merhaba')).toThrow('geçerli bir JSON değil');
    expect(() => parseBackup('{}')).toThrow('Geçersiz Şimdi yedek');
  });
});
