import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { EscalationLevel, Reminder } from '../types/reminder';
import type { AlarmHealth, TestNotificationResult } from './alarmHealth';
import { FOCUS_SUFFIX, allAlarmIds, currentStepKey, hashKey, planAlarms, planSync } from './alarmPlan';
import { describeFocusEnd } from './focusNotice';

export interface NotificationPayload {
  id: string;
  title: string;
  body: string;
  escalationLevel: EscalationLevel;
  requireInteraction: boolean;
  tag: string;
  /** İşletim sistemi bildirim kimliğinin üretildiği anahtar. */
  nativeKey: string;
}

export interface NotificationTransport {
  isSupported(): boolean;
  getPermission(): NotificationPermission | 'unsupported';
  requestPermission(): Promise<NotificationPermission | 'unsupported'>;
  /** İzni işletim sisteminden yeniden okur, kullanıcıya soru sormaz. */
  refreshPermission(): Promise<NotificationPermission | 'unsupported'>;
  send(payload: NotificationPayload): Promise<boolean>;
}

/** android/.../DeviceHealthPlugin.java */
interface DeviceHealthPlugin {
  getStatus(): Promise<{ manufacturer: string; batteryUnrestricted: boolean }>;
  openAppSettings(): Promise<void>;
}

const DeviceHealth = registerPlugin<DeviceHealthPlugin>('DeviceHealth');

const MISSED_KEY = 'missed-summary';
const TEST_KEY = 'test-notification';
/** Uygulamayı kapatıp ekranı kilitlemeye yetecek kadar. */
const TEST_DELAY_MS = 10_000;

const isNative = () => Capacitor.isNativePlatform();

class AndroidHybridNotificationTransport implements NotificationTransport {
  private nativeGranted = false;

  isSupported(): boolean {
    if (isNative()) return true;
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  getPermission(): NotificationPermission | 'unsupported' {
    if (isNative()) return this.nativeGranted ? 'granted' : 'default';
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  }

  async requestPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (isNative()) {
      const res = await LocalNotifications.requestPermissions();
      this.nativeGranted = res.display === 'granted';
      return this.nativeGranted ? 'granted' : 'denied';
    }
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.requestPermission();
  }

  async refreshPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (!isNative()) return this.getPermission();
    const { display } = await LocalNotifications.checkPermissions();
    this.nativeGranted = display === 'granted';
    return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'default';
  }

  async send(payload: NotificationPayload): Promise<boolean> {
    if (isNative()) {
      try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display !== 'granted') {
          const req = await LocalNotifications.requestPermissions();
          if (req.display !== 'granted') return false;
        }
        await LocalNotifications.schedule({
          notifications: [
            {
              id: hashKey(payload.nativeKey),
              title: payload.title,
              body: payload.body,
              schedule: { at: new Date(Date.now() + 500), allowWhileIdle: true },
              extra: { reminderId: payload.id },
            },
          ],
        });
        return true;
      } catch {
        return false;
      }
    }

    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
      return false;
    }

    try {
      new Notification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        requireInteraction: payload.requireInteraction,
      });
      return true;
    } catch {
      return false;
    }
  }
}

export const notificationTransport: NotificationTransport = new AndroidHybridNotificationTransport();

/**
 * Bekleyen tüm görevlerin alarmlarını kayıtlarla eşitler: açılışta, uygulamaya dönüldüğünde,
 * izin değişince ve yedek yüklenince. Aynı kimlik eskisinin yerine geçtiği için tekrar çağırmak
 * güvenlidir. İzin yoksa sessizce çıkar.
 */
export async function syncNativeAlarms(reminders: Reminder[]): Promise<void> {
  if (!isNative()) return;
  try {
    const { display } = await LocalNotifications.checkPermissions();
    if (display !== 'granted') return;
    const fixed = [hashKey(MISSED_KEY), hashKey(TEST_KEY)];
    const pending = (await LocalNotifications.getPending()).notifications
      .map((n) => n.id)
      .filter((id) => !fixed.includes(id));
    const { schedule, cancel } = planSync(reminders, pending, new Date());
    if (cancel.length > 0) {
      await LocalNotifications.cancel({ notifications: cancel.map((id) => ({ id })) });
    }
    if (schedule.length > 0) await LocalNotifications.schedule({ notifications: schedule });
  } catch {
    // Uygulama içi kaçırılan görev kontrolü devrede kalır
  }
}

/**
 * Schedules true offline OS-level Android AlarmManager notifications (`allowWhileIdle: true`)
 * for dueAt and both follow-ups, so escalation works even when the app is completely closed.
 */
export async function scheduleNativeAlarm(reminder: Reminder): Promise<void> {
  if (!isNative()) return;
  const alarms = planAlarms(reminder, new Date());
  if (alarms.length === 0) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== 'granted') return;
    }

    await LocalNotifications.schedule({ notifications: alarms });
  } catch {
    // Graceful fallback: in-app missed reconciliation handles any OS-blocked alarm
  }
}

/**
 * Cancels every pending or visible alarm of a reminder when completed, snoozed, or archived.
 */
export async function cancelNativeAlarm(reminderId: string): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.cancel({
      notifications: allAlarmIds(reminderId).map((id) => ({ id })),
    });
  } catch {
    // ignore if already fired
  }
}

/** Zamanında bildirimi etkileyen telefon ayarları; tarayıcıda null. */
export async function getAlarmHealth(): Promise<AlarmHealth | null> {
  if (!isNative()) return null;
  try {
    const { exact_alarm } = await LocalNotifications.checkExactNotificationSetting();
    const device = await DeviceHealth.getStatus().catch(() => null);
    return {
      exactAlarms: exact_alarm === 'granted',
      batteryUnrestricted: device?.batteryUnrestricted ?? null,
      manufacturer: device?.manufacturer ?? '',
    };
  } catch {
    return null;
  }
}

/** Android'in "Alarmlar ve hatırlatıcılar" sayfasını açar; dönüldüğünde izin verildiyse true. */
export async function requestExactAlarms(): Promise<boolean> {
  if (!isNative()) return true;
  const { exact_alarm } = await LocalNotifications.changeExactNotificationSetting();
  return exact_alarm === 'granted';
}

export async function openDeviceSettings(): Promise<void> {
  if (isNative()) await DeviceHealth.openAppSettings();
}

/** Gerçek hatırlatmalarla aynı yoldan (AlarmManager) gider ki uygulama kapalıyken de denensin. */
export async function sendTestNotification(): Promise<TestNotificationResult> {
  const title = 'Şimdi: Test bildirimi';
  const body = 'Hatırlatmaların bu şekilde görünecek.';
  if (!isNative()) {
    const shown = await notificationTransport.send({
      id: TEST_KEY,
      title,
      body,
      escalationLevel: 1,
      requireInteraction: false,
      tag: TEST_KEY,
      nativeKey: TEST_KEY,
    });
    return shown ? 'sent' : 'failed';
  }
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: hashKey(TEST_KEY),
          title,
          body,
          schedule: { at: new Date(Date.now() + TEST_DELAY_MS), allowWhileIdle: true },
        },
      ],
    });
    return 'scheduled';
  } catch {
    return 'failed';
  }
}

export async function dispatchEscalatedNotification(
  reminder: Reminder,
  level: EscalationLevel
): Promise<boolean> {
  const prefix =
    level === 3
      ? 'Kritik Odak'
      : level === 2
        ? 'Hatırlatma Bekliyor'
        : 'Şimdi';

  const microHint = reminder.firstMicroStep
    ? `İlk 5 dk adımı: ${reminder.firstMicroStep}`
    : level === 3
      ? 'Şimdi ilgilenmek için odak görünümünü aç.'
      : level === 2
        ? 'Henüz yanıt verilmedi — tamamla veya neden seçerek ertele.'
        : 'Zamanı geldi.';

  return notificationTransport.send({
    id: reminder.id,
    title: `${prefix}: ${reminder.title}`,
    body: microHint,
    escalationLevel: level,
    requireInteraction: level >= 2,
    tag: `simdi-${reminder.id}-l${level}`,
    nativeKey: currentStepKey(reminder, new Date()),
  });
}

/** "Sadece 5 dakika" sayacı bitti. */
export async function dispatchFocusEndedNotification(reminder: Reminder): Promise<boolean> {
  return notificationTransport.send({
    id: reminder.id,
    ...describeFocusEnd(reminder),
    escalationLevel: 1,
    requireInteraction: false,
    tag: `simdi-${reminder.id}-odak-${reminder.focusUntil}`,
    nativeKey: reminder.id + FOCUS_SUFFIX,
  });
}

export async function dispatchMissedSummaryNotification(count: number): Promise<boolean> {
  if (count <= 0) return false;
  return notificationTransport.send({
    id: MISSED_KEY,
    title: `${count} kaçırılan hatırlatıcı`,
    body: 'Tek seferde ayıklamak veya odaklanmak için Şimdi uygulamasını aç.',
    escalationLevel: 2,
    requireInteraction: false,
    tag: 'simdi-missed-summary',
    nativeKey: MISSED_KEY,
  });
}
