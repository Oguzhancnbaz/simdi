import { describe, expect, it } from 'vitest';
import { formatRRuleTurkish, getNextOccurrence } from '../src/recurrence/recurrenceEngine';
import {
  computeEscalationLevel,
  reconcileMissedReminders,
  selectFocusReminders,
} from '../src/scheduler/deterministicScheduler';
import type { Reminder } from '../src/types/reminder';

describe('Tekrarlama Motoru (RFC 5545 / RFC 7529) Uç Durumları', () => {
  it('Artık yıl 29 Şubat kuralında artık olmayan yılda 28 Şubat üretir (SKIP=BACKWARD)', () => {
    const dtStart = '2024-02-29T06:00:00.000Z'; // 09:00 Europe/Istanbul
    const next = getNextOccurrence(dtStart, 'FREQ=YEARLY', '2024-03-01T00:00:00.000Z', 'Europe/Istanbul');
    expect(next).not.toBeNull();
    expect(next!.startsWith('2025-02-28')).toBe(true);
  });

  it('Ay sonu kuralında (BYMONTHDAY=-1) Şubat gibi kısa aylarda 28 Şubat üretir', () => {
    const dtStart = '2026-01-31T06:00:00.000Z'; // 09:00 Europe/Istanbul
    const next = getNextOccurrence(
      dtStart,
      'FREQ=MONTHLY;BYMONTHDAY=-1',
      '2026-02-01T00:00:00.000Z',
      'Europe/Istanbul'
    );
    expect(next).not.toBeNull();
    expect(next!.startsWith('2026-02-28')).toBe(true);
  });

  it('Haftalık tekrarlama (Europe/Istanbul) saat dilimini korur', () => {
    const dtStart = '2026-12-21T06:00:00.000Z'; // Pazartesi 09:00 TRT
    const next = getNextOccurrence(
      dtStart,
      'FREQ=WEEKLY;BYDAY=MO',
      '2026-12-21T06:01:00.000Z',
      'Europe/Istanbul'
    );
    expect(next).toBe('2026-12-28T06:00:00.000Z');
  });

  it('Türkçe tekrar metinlerini doğru biçimlendirir', () => {
    expect(formatRRuleTurkish('FREQ=DAILY')).toBe('Her gün');
    expect(formatRRuleTurkish('FREQ=WEEKLY;BYDAY=MO')).toBe('Her Pazartesi');
    expect(formatRRuleTurkish('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')).toBe('Her hafta içi');
    expect(formatRRuleTurkish('FREQ=MONTHLY;BYMONTHDAY=-1')).toBe('Her ay sonu');
  });
});

describe('Deterministik Zamanlayıcı, Eskalasyon ve Odak Sınırı', () => {
  const now = new Date('2026-12-19T12:00:00.000Z');

  function item(id: string, dueAt: string, priority: 'normal' | 'high' = 'normal'): Reminder {
    return {
      id,
      title: `Görev ${id}`,
      dueAt,
      timezone: 'Europe/Istanbul',
      priority,
      escalationLevel: 1,
      snoozeCount: 0,
      snoozeHistory: [],
      status: 'scheduled',
      createdAt: '2026-12-19T06:00:00.000Z',
    };
  }

  it('Çevrimdışı açılışta kaçırılan hatırlatıcıları yakalar', () => {
    const list = [
      item('missed-1', '2026-12-19T10:00:00.000Z'),
      item('upcoming-1', '2026-12-19T14:00:00.000Z'),
    ];
    const res = reconcileMissedReminders(list, now);
    expect(res.missed).toHaveLength(1);
    expect(res.missed[0].id).toBe('missed-1');
    expect(res.upcoming).toHaveLength(1);
  });

  it('Sıfır Yığılma: odak yüzeyinde en fazla 5 görev gösterir, fazlasını overflow katmanına alır', () => {
    const list = Array.from({ length: 8 }, (_, i) =>
      item(`t-${i}`, `2026-12-19T${String(12 + i).padStart(2, '0')}:30:00.000Z`)
    );
    const { focus, overflow } = selectFocusReminders(list, now, 5);
    expect(focus).toHaveLength(5);
    expect(overflow).toHaveLength(3);
  });

  it('Kademeli eskalasyon seviyelerini (1 → 2 → 3) deterministik hesaplar', () => {
    const soft = item('s1', '2026-12-19T12:00:00.000Z', 'normal');
    expect(computeEscalationLevel(soft, now)).toBe(1);

    const persistent = item('s2', '2026-12-19T11:52:00.000Z', 'normal');
    expect(computeEscalationLevel(persistent, now)).toBe(2);

    const critical = item('s3', '2026-12-19T12:01:00.000Z', 'high');
    expect(computeEscalationLevel(critical, now)).toBe(3);
  });
});
