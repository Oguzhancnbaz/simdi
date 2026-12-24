import { useEffect, useState } from 'react';
import { desktopBridge, type BackupInfo } from '../../desktop/desktopBridge';

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

/** Yalnızca Windows uygulamasında görünür; web ve Android'de hiçbir şey çizmez. */
export function AutoBackupStatus() {
  const [info, setInfo] = useState<BackupInfo | null>(null);

  useEffect(() => {
    void desktopBridge()?.getBackupInfo().then(setInfo);
  }, []);

  if (!info) return null;

  return (
    <div className="mt-2.5 flex items-center justify-between gap-3 text-xs text-stone-500 dark:text-stone-400">
      <p>
        {info.failed ? (
          <span role="alert" className="text-orange-700 dark:text-orange-400">
            Son otomatik yedek alınamadı. Diskte yer olduğunu kontrol et.
          </span>
        ) : info.lastBackupAt ? (
          `Günlük otomatik yedek açık. Son yedek: ${formatDate(info.lastBackupAt)} (${info.count} kopya).`
        ) : (
          'Günlük otomatik yedek açık. İlk görevini ekleyince başlar.'
        )}
      </p>
      <button
        type="button"
        onClick={() => void desktopBridge()?.openBackupFolder()}
        className="shrink-0 rounded-lg border border-stone-200 px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
      >
        Klasörü Aç
      </button>
    </div>
  );
}
