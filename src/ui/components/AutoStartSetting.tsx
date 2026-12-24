import { useEffect, useState } from 'react';
import { desktopBridge } from '../../desktop/desktopBridge';

/** Yalnızca Windows uygulamasında görünür; web ve Android'de hiçbir şey çizmez. */
export function AutoStartSetting() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void desktopBridge()?.getAutoStart().then(setEnabled);
  }, []);

  if (enabled === null) return null;

  const handleToggle = async () => {
    const wanted = !enabled;
    try {
      const actual = await desktopBridge()?.setAutoStart(wanted);
      setEnabled(actual ?? enabled);
      setFailed(actual !== wanted);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-stone-200 p-3.5 dark:border-stone-800">
      <div>
        <p id="autostart-label" className="font-medium text-stone-900 dark:text-stone-100">
          Windows ile başlat
        </p>
        <p id="autostart-hint" className="text-xs text-stone-500 dark:text-stone-400">
          Bilgisayar açılınca sistem tepsisinde sessizce çalışır, hatırlatmaları kaçırmazsın.
        </p>
        {failed && (
          <p role="alert" className="mt-1 text-xs text-orange-700 dark:text-orange-400">
            Ayar değiştirilemedi. Windows başlangıç ayarlarını kontrol et.
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-labelledby="autostart-label"
        aria-describedby="autostart-hint"
        onClick={() => void handleToggle()}
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${
          enabled ? 'bg-stone-900 dark:bg-stone-100' : 'bg-stone-300 dark:bg-stone-700'
        }`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform dark:bg-stone-900 ${
            enabled ? 'translate-x-4' : ''
          }`}
        />
      </button>
    </div>
  );
}
