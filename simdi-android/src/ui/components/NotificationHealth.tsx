import { useCallback, useEffect, useState } from 'react';
import {
  batteryHint,
  type AlarmHealth,
  type TestNotificationResult,
} from '../../notifications/alarmHealth';
import {
  getAlarmHealth,
  openDeviceSettings,
  requestExactAlarms,
  sendTestNotification,
} from '../../notifications/notificationService';
import { resyncAlarms } from '../../notifications/resyncAlarms';

const TEST_MESSAGES: Record<TestNotificationResult, string> = {
  sent: 'Gönderildi. Görmediysen sistem ayarlarında "Rahatsız Etmeyin" modunu ve uygulama bildirimlerini kontrol et.',
  scheduled:
    '10 saniye sonra gelecek. Uygulamadan çıkıp ekranı kilitle: kapalıyken de geldiğini görürsün.',
  failed: 'Gönderilemedi. Bildirim iznini kontrol et.',
};

const buttonClass =
  'shrink-0 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800';

/** Bildirim izni verildikten sonra hatırlatmaların gerçekten gelip gelmediğini denetletir. */
export function NotificationHealth() {
  const [health, setHealth] = useState<AlarmHealth | null>(null);
  const [testResult, setTestResult] = useState<TestNotificationResult | null>(null);

  const refresh = useCallback(() => void getAlarmHealth().then(setHealth), []);

  useEffect(() => {
    refresh();
    // Telefon ayarlarından dönülünce durum değişmiş olabilir
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [refresh]);

  const handleExactAlarms = async () => {
    if (await requestExactAlarms()) await resyncAlarms();
    refresh();
  };

  return (
    <div className="mt-3 space-y-3 border-t border-stone-200 pt-3 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
      {health && !health.exactAlarms && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-orange-700 dark:text-orange-400">
            Tam zamanlı alarm kapalı: hatırlatmalar gecikebilir.
          </p>
          <button type="button" onClick={() => void handleExactAlarms()} className={buttonClass}>
            İzni Aç
          </button>
        </div>
      )}

      {health?.batteryUnrestricted === false && (
        <div className="flex items-center justify-between gap-3">
          <p>Pil kısıtlaması açık. {batteryHint(health.manufacturer)}</p>
          <button type="button" onClick={() => void openDeviceSettings()} className={buttonClass}>
            Ayarlar
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p role="status">
          {testResult ? TEST_MESSAGES[testResult] : 'Hatırlatmaların ulaştığından emin ol.'}
        </p>
        <button
          type="button"
          onClick={() => void sendTestNotification().then(setTestResult)}
          className={buttonClass}
        >
          Test Bildirimi
        </button>
      </div>
    </div>
  );
}
