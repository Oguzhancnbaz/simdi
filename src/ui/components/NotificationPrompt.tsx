import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import {
  getAlarmHealth,
  notificationTransport,
  requestExactAlarms,
} from '../../notifications/notificationService';
import { resyncAlarms } from '../../notifications/resyncAlarms';

type Need = 'permission' | 'exactAlarms';

const PROMPTS: Record<Need, { dismissKey: string; text: string }> = {
  permission: {
    dismissKey: 'simdi-notif-prompt-dismissed',
    text: 'Zamanı gelince haber verebilmem için bildirim izni gerekiyor.',
  },
  exactAlarms: {
    dismissKey: 'simdi-exact-alarm-prompt-dismissed',
    text: 'Telefonun tam zamanlı alarma izin vermiyor, hatırlatmalar gecikebilir.',
  },
};

const isDismissed = (need: Need) =>
  window.localStorage.getItem(PROMPTS[need].dismissKey) !== null;

async function findNeed(): Promise<Need | null> {
  const permission = await notificationTransport.refreshPermission();
  if (permission === 'default') return isDismissed('permission') ? null : 'permission';
  if (permission !== 'granted' || isDismissed('exactAlarms')) return null;
  return (await getAlarmHealth())?.exactAlarms === false ? 'exactAlarms' : null;
}

/** İzin eksikse hatırlatma gelmez veya gecikir; bunu Ayarlar'da saklamak yerine söyler. */
export function NotificationPrompt() {
  const [need, setNeed] = useState<Need | null>(null);

  const refresh = useCallback(() => void findNeed().then(setNeed), []);

  useEffect(() => {
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [refresh]);

  if (!need) return null;

  const handleAllow = async () => {
    const granted =
      need === 'permission'
        ? (await notificationTransport.requestPermission()) === 'granted'
        : await requestExactAlarms();
    // İzin gelmeden önce eklenen görevlerin alarmları da kurulsun
    if (granted) await resyncAlarms();
    refresh();
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm dark:border-stone-800 dark:bg-[#1C1B1A]">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-2.5 text-stone-700 dark:text-stone-300">
        <Bell className="h-4 w-4 shrink-0 text-stone-500 dark:text-stone-400" />
        <span>{PROMPTS[need].text}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            window.localStorage.setItem(PROMPTS[need].dismissKey, '1');
            refresh();
          }}
          className="rounded-lg px-2.5 py-1.5 text-xs text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
        >
          Şimdi değil
        </button>
        <button
          type="button"
          onClick={() => void handleAllow()}
          className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-50 hover:opacity-90 dark:bg-stone-100 dark:text-stone-900"
        >
          İzin Ver
        </button>
      </div>
    </div>
  );
}
