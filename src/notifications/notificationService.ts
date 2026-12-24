import { desktopBridge } from '../desktop/desktopBridge';
import type { EscalationLevel, Reminder } from '../types/reminder';
import type { AlarmHealth, TestNotificationResult } from './alarmHealth';
import { describeFocusEnd } from './focusNotice';

export interface NotificationPayload {
  id: string;
  title: string;
  body: string;
  escalationLevel: EscalationLevel;
  requireInteraction: boolean;
  tag: string;
}

/**
 * Platform-agnostic NotificationTransport abstraction.
 * MVP uses WebNotificationTransport (Browser + Service Worker).
 * Future mobile builds can swap in CapacitorLocalNotificationTransport
 * (`@capacitor/local-notifications`) without touching scheduler or UI code.
 */
export interface NotificationTransport {
  isSupported(): boolean;
  getPermission(): NotificationPermission | 'unsupported';
  requestPermission(): Promise<NotificationPermission | 'unsupported'>;
  /** İzni işletim sisteminden yeniden okur, kullanıcıya soru sormaz. */
  refreshPermission(): Promise<NotificationPermission | 'unsupported'>;
  send(payload: NotificationPayload): Promise<boolean>;
}

class WebNotificationTransport implements NotificationTransport {
  isSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  getPermission(): NotificationPermission | 'unsupported' {
    if (!this.isSupported()) return 'unsupported';
    return Notification.permission;
  }

  async requestPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (!this.isSupported()) return 'unsupported';
    return Notification.requestPermission();
  }

  async refreshPermission(): Promise<NotificationPermission | 'unsupported'> {
    return this.getPermission();
  }

  async send(payload: NotificationPayload): Promise<boolean> {
    if (!this.isSupported() || Notification.permission !== 'granted') {
      return false;
    }

    const icon = new URL('icons/icon.png', document.baseURI).href;

    try {
      // Masaüstünde (file://) service worker hiç kaydolmaz; `ready` beklenirse sonsuza dek
      // asılı kalır. Bu yüzden yalnızca gerçekten etkin bir kayıt varsa kullanılır.
      const registration =
        !desktopBridge() && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined;

      if (registration?.active) {
        await registration.showNotification(payload.title, {
          body: payload.body,
          tag: payload.tag,
          requireInteraction: payload.requireInteraction,
          icon,
          data: { reminderId: payload.id },
        });
        return true;
      }

      const notification = new Notification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        requireInteraction: payload.requireInteraction,
        icon,
      });
      notification.onclick = () => {
        desktopBridge()?.showWindow();
        window.focus();
        notification.close();
      };
      return true;
    } catch {
      return false;
    }
  }
}

export const notificationTransport: NotificationTransport = new WebNotificationTransport();

// İşletim sistemi alarmları yalnızca Android sürümünde vardır; App.tsx iki sürümde de aynı
// kalsın diye burada boş karşılıkları tutulur.
export async function scheduleNativeAlarm(_reminder: Reminder): Promise<void> {}
export async function cancelNativeAlarm(_reminderId: string): Promise<void> {}
export async function syncNativeAlarms(_reminders: Reminder[]): Promise<void> {}
export async function getAlarmHealth(): Promise<AlarmHealth | null> {
  return null;
}
export async function requestExactAlarms(): Promise<boolean> {
  return true;
}
export async function openDeviceSettings(): Promise<void> {}

export async function sendTestNotification(): Promise<TestNotificationResult> {
  const shown = await notificationTransport.send({
    id: 'test-notification',
    title: 'Şimdi: Test bildirimi',
    body: 'Hatırlatmaların bu şekilde görünecek.',
    escalationLevel: 1,
    requireInteraction: false,
    tag: `simdi-test-${Date.now()}`, // aynı etiketle ikinci deneme sessiz kalırdı
  });
  return shown ? 'sent' : 'failed';
}

/**
 * Quiet-to-Firm Escalation Dispatcher:
 * - Level 1: Calm, single notification.
 * - Level 2: Persistent reminder noting unacknowledged status.
 * - Level 3: Critical / requireInteraction notification (paired with in-app CriticalFocusOverlay).
 */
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
  });
}

/**
 * Grouped non-spammy notification for missed reminders after offline wake.
 */
export async function dispatchMissedSummaryNotification(count: number): Promise<boolean> {
  if (count <= 0) return false;
  return notificationTransport.send({
    id: 'missed-summary',
    title: `${count} kaçırılan hatırlatıcı`,
    body: 'Tek seferde ayıklamak veya odaklanmak için Şimdi uygulamasını aç.',
    escalationLevel: 2,
    requireInteraction: false,
    tag: 'simdi-missed-summary',
  });
}
