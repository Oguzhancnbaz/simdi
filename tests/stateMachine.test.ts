import { describe, expect, it } from 'vitest';
import {
  archiveReminder,
  completeReminder,
  markAsNotified,
  needsMicroStepForSnooze,
  requestSnooze,
} from '../src/state/stateMachine';
import type { Reminder } from '../src/types/reminder';

function makeBaseReminder(overrides: Partial<Reminder> = {}): Reminder {
  return {
    id: 'rem-1',
    title: 'Hocaya mail at',
    dueAt: '2026-12-19T14:30:00.000Z',
    timezone: 'Europe/Istanbul',
    priority: 'normal',
    escalationLevel: 1,
    snoozeCount: 0,
    snoozeHistory: [],
    status: 'scheduled',
    createdAt: '2026-12-19T08:00:00.000Z',
    ...overrides,
  };
}

describe('Hatırlatıcı Durum Makinesi ve Sürtünmeli Erteleme', () => {
  it('scheduled → notified geçişini doğru yapar', () => {
    const base = makeBaseReminder();
    const notified = markAsNotified(base, 2, new Date('2026-12-19T14:35:00.000Z'));
    expect(notified.status).toBe('notified');
    expect(notified.escalationLevel).toBe(2);
    expect(notified.lastNotifiedAt).toBe('2026-12-19T14:35:00.000Z');
  });

  it('1. ve 2. erteleme neden + yeni zamanla sorunsuz gerçekleşir', () => {
    const base = makeBaseReminder();
    const first = requestSnooze(base, {
      newDueAt: '2026-12-19T15:30:00.000Z',
      reason: 'busy',
      now: new Date('2026-12-19T14:31:00.000Z'),
    });
    expect(first.ok).toBe(true);
    expect(first.reminder.snoozeCount).toBe(1);
    expect(first.reminder.status).toBe('snoozed');
    expect(first.reminder.snoozeHistory).toHaveLength(1);
    expect(first.reminder.snoozeHistory[0].reason).toBe('busy');

    const second = requestSnooze(first.reminder, {
      newDueAt: '2026-12-19T17:00:00.000Z',
      reason: 'low_energy',
      now: new Date('2026-12-19T15:31:00.000Z'),
    });
    expect(second.ok).toBe(true);
    expect(second.reminder.snoozeCount).toBe(2);
    expect(second.reminder.status).toBe('snoozed');
  });

  it('snoozeCount === 2 sonrası mikro-başlangıç adımı olmadan ertelemeyi engeller', () => {
    const twiceSnoozed = makeBaseReminder({ snoozeCount: 2, status: 'snoozed' });
    expect(needsMicroStepForSnooze(twiceSnoozed)).toBe(true);

    const blocked = requestSnooze(twiceSnoozed, {
      newDueAt: '2026-12-20T09:00:00.000Z',
      reason: 'waiting_on_other',
    });

    expect(blocked.ok).toBe(false);
    expect(blocked.requiresMicroStep).toBe(true);
    expect(blocked.reminder.status).toBe('micro_step_required');
    expect(blocked.reminder.snoozeCount).toBe(2);
  });

  it('mikro-başlangıç adımı girildiğinde 3. ertelemeye izin verir ve firstMicroStep kaydeder', () => {
    const twiceSnoozed = makeBaseReminder({ snoozeCount: 2, status: 'micro_step_required' });
    const allowed = requestSnooze(twiceSnoozed, {
      newDueAt: '2026-12-20T09:00:00.000Z',
      reason: 'low_energy',
      firstMicroStep: 'Sadece mail taslağını açıp konu satırını yaz',
      now: new Date('2026-12-19T17:05:00.000Z'),
    });

    expect(allowed.ok).toBe(true);
    expect(allowed.reminder.status).toBe('snoozed');
    expect(allowed.reminder.snoozeCount).toBe(3);
    expect(allowed.reminder.firstMicroStep).toBe('Sadece mail taslağını açıp konu satırını yaz');
    expect(allowed.reminder.snoozeHistory[0].microStepAdded).toBe(
      'Sadece mail taslağını açıp konu satırını yaz'
    );
  });

  it('tamamlama ve arşivleme geçişlerini doğru uygular', () => {
    const base = makeBaseReminder();
    const completed = completeReminder(base, new Date('2026-12-19T14:40:00.000Z'));
    expect(completed.status).toBe('completed');
    expect(completed.completedAt).toBe('2026-12-19T14:40:00.000Z');

    const archived = archiveReminder(base);
    expect(archived.status).toBe('archived');
  });
});
