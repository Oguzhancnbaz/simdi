import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_PLANNED_ALARMS,
  allAlarmIds,
  currentStepKey,
  hashKey,
  planAlarms,
  planSync,
} from '../src/notifications/alarmPlan';
import { endFocus, startFocus } from '../src/state/focusTimer';
import type { Reminder } from '../src/types/reminder';

const NOW = new Date('2026-12-24T12:00:00.000Z');
const minutes = (m: number) => new Date(NOW.getTime() + m * 60_000);

function make(overrides: Partial<Reminder> = {}): Reminder {
  return {
    id: 'r1',
    title: 'İlaç al',
    dueAt: minutes(60).toISOString(),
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

const offsets = (r: Reminder, now = NOW) =>
  planAlarms(r, now).map((a) => (a.schedule.at.getTime() - new Date(r.dueAt).getTime()) / 60_000);

describe('Uygulama kapalıyken tekrar uyarısı', () => {
  it('0, 5 ve 15. dakika baştan kurulur ve kimlikleri farklıdır', () => {
    const plan = planAlarms(make(), NOW);
    expect(offsets(make())).toEqual([0, 5, 15]);
    expect(new Set(plan.map((a) => a.id)).size).toBe(3);
    expect(plan.map((a) => a.title.split(':')[0])).toEqual([
      'Şimdi',
      'Hatırlatma Bekliyor',
      'Kritik Odak',
    ]);
  });

  it('zamanı geçmiş görevin yalnızca kalan uyarıları kurulur', () => {
    expect(offsets(make({ dueAt: minutes(-3).toISOString(), status: 'notified' }))).toEqual([5, 15]);
    expect(offsets(make({ dueAt: minutes(-60).toISOString() }))).toEqual([]);
  });

  it('bitmiş veya arşivlenmiş görev için alarm kurulmaz', () => {
    expect(planAlarms(make({ status: 'completed' }), NOW)).toEqual([]);
    expect(planAlarms(make({ status: 'archived' }), NOW)).toEqual([]);
  });

  it('uygulama içi bildirim aynı adımın alarmıyla aynı kimliği kullanır', () => {
    const due = make({ dueAt: NOW.toISOString() });
    const ids = planAlarms(due, minutes(-1)).map((a) => a.id);
    expect([0, 5, 15].map((m) => hashKey(currentStepKey(due, minutes(m))))).toEqual(ids);
    expect(ids).not.toContain(hashKey(currentStepKey(due, minutes(-2))));
    expect(allAlarmIds('r1')).toEqual(expect.arrayContaining(ids));
  });
});

describe('Sadece 5 dakika sayacının alarmları', () => {
  const plan = (r: Reminder, now = NOW) =>
    planAlarms(r, now)
      .map((a) => [(a.schedule.at.getTime() - NOW.getTime()) / 60_000, a.title.split(':')[0]])
      .sort((a, b) => Number(a[0]) - Number(b[0]));

  it('geciken görevde uyarılar susar, bitiş bildirimi ve sonrası kurulur', () => {
    const running = startFocus(make({ dueAt: minutes(-3).toISOString(), status: 'notified' }), NOW);
    expect(plan(running)).toEqual([
      [5, '5 dakika doldu'],
      [10, 'Hatırlatma Bekliyor'],
      [20, 'Kritik Odak'],
    ]);
    expect(plan(endFocus(running, minutes(5)), minutes(5)).map((p) => p[0])).toEqual([10, 20]);
  });

  it('erken başlanan görevde asıl hatırlatmalar yerinde kalır', () => {
    expect(plan(startFocus(make(), NOW)).map((p) => p[0])).toEqual([5, 60, 65, 75]);
  });

  it('görev bitince sayaç alarmı da iptal edilir', () => {
    const ids = planAlarms(startFocus(make(), NOW), NOW).map((a) => a.id);
    expect(new Set(ids).size).toBe(4);
    expect(allAlarmIds('r1')).toEqual(expect.arrayContaining(ids));
  });
});

describe('Alarm eşitleme', () => {
  it('karşılığı kalmamış alarmı kaldırır, etkin görevinkine dokunmaz', () => {
    const active = make({ id: 'a', dueAt: NOW.toISOString() });
    const done = make({ id: 'b', status: 'completed' });
    const { cancel } = planSync([active, done], [hashKey('a'), hashKey('b'), hashKey('silinmiş')], NOW);
    expect(cancel).toEqual([hashKey('b'), hashKey('silinmiş')]);
  });

  it('Android sınırını aşmaz ve en yakın görevleri seçer', () => {
    const many = Array.from({ length: 400 }, (_, i) =>
      make({ id: `r${i}`, dueAt: minutes(10_000 - i * 20).toISOString() })
    );
    const { schedule, cancel } = planSync(many, [hashKey('r0'), hashKey('r399')], NOW);
    expect(schedule).toHaveLength(MAX_PLANNED_ALARMS);
    expect(schedule[0].id).toBe(hashKey('r399'));
    expect(cancel).toEqual([hashKey('r0')]);
  });
});

const mocks = vi.hoisted(() => ({
  exact: 'denied',
  display: 'granted',
  pending: [] as Array<{ id: number }>,
  schedule: vi.fn(async (_options: { notifications: Array<{ id: number }> }) => ({ notifications: [] })),
  cancel: vi.fn(async (_options: { notifications: Array<{ id: number }> }) => {}),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => ({
    getStatus: async () => ({ manufacturer: 'samsung', batteryUnrestricted: false }),
    openAppSettings: async () => {},
  }),
}));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: mocks.display }),
    requestPermissions: async () => ({ display: mocks.display }),
    getPending: async () => ({ notifications: mocks.pending }),
    checkExactNotificationSetting: async () => ({ exact_alarm: mocks.exact }),
    changeExactNotificationSetting: async () => ({ exact_alarm: (mocks.exact = 'granted') }),
    schedule: mocks.schedule,
    cancel: mocks.cancel,
  },
}));

describe('Android bildirim servisi', () => {
  beforeEach(() => {
    mocks.schedule.mockClear();
    mocks.cancel.mockClear();
    mocks.display = 'granted';
    mocks.exact = 'denied';
    mocks.pending = [];
  });
  const load = () => import('../src/notifications/notificationService');
  const future = () => make({ dueAt: new Date(Date.now() + 3_600_000).toISOString() });

  it('kapalı alarm iznini bildirir, izin verilince düzelir', async () => {
    const service = await load();
    expect(await service.getAlarmHealth()).toEqual({
      exactAlarms: false,
      batteryUnrestricted: false,
      manufacturer: 'samsung',
    });
    expect(await service.requestExactAlarms()).toBe(true);
    expect((await service.getAlarmHealth())?.exactAlarms).toBe(true);
  });

  it('görev kaydedilince üç alarm kurar, iptalde hepsini kaldırır', async () => {
    const service = await load();
    await service.scheduleNativeAlarm(future());
    expect(mocks.schedule.mock.calls[0][0].notifications).toHaveLength(3);
    await service.cancelNativeAlarm('r1');
    const cancelled = mocks.cancel.mock.calls[0][0].notifications.map((n) => n.id);
    const scheduled = mocks.schedule.mock.calls[0][0].notifications.map((n) => n.id);
    expect(cancelled).toEqual(expect.arrayContaining(scheduled));
  });

  it('eşitleme bekleyen test bildirimini iptal etmez', async () => {
    const service = await load();
    expect(await service.sendTestNotification()).toBe('scheduled');
    mocks.pending = [mocks.schedule.mock.calls[0][0].notifications[0]];
    await service.syncNativeAlarms([]);
    expect(mocks.cancel).not.toHaveBeenCalled();
  });

  it('bildirim izni yokken alarm kurmaya çalışmaz', async () => {
    const service = await load();
    mocks.display = 'denied';
    await service.syncNativeAlarms([future()]);
    expect(mocks.schedule).not.toHaveBeenCalled();
  });
});
