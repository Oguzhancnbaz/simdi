import { useEffect, useState } from 'react';
import { desktopBridge, type QuickAddShortcut } from '../../desktop/desktopBridge';

const label = (accelerator: string) =>
  accelerator.replace('Control', 'Ctrl').replace('Space', 'Boşluk').replaceAll('+', ' + ');

/** Yalnızca Windows uygulamasında görünür; web ve Android'de hiçbir şey çizmez. */
export function QuickAddSetting() {
  const [state, setState] = useState<QuickAddShortcut | null>(null);

  useEffect(() => {
    void desktopBridge()?.getQuickAddShortcut().then(setState);
  }, []);

  if (!state) return null;

  return (
    <div className="rounded-xl border border-stone-200 p-3.5 dark:border-stone-800">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p id="quickadd-label" className="font-medium text-stone-900 dark:text-stone-100">
            Her yerden hızlı ekle
          </p>
          <p id="quickadd-hint" className="text-xs text-stone-500 dark:text-stone-400">
            Başka bir programdayken bu tuşlarla küçük giriş penceresi açılır.
          </p>
        </div>
        <select
          aria-labelledby="quickadd-label"
          aria-describedby="quickadd-hint"
          value={state.shortcut ?? ''}
          onChange={(e) =>
            void desktopBridge()?.setQuickAddShortcut(e.target.value || null).then(setState)
          }
          className="shrink-0 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs text-stone-900 focus:border-stone-500 focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
        >
          {state.options.map((option) => (
            <option key={option} value={option}>
              {label(option)}
            </option>
          ))}
          <option value="">Kapalı</option>
        </select>
      </div>
      {state.shortcut && !state.active && (
        <p role="alert" className="mt-2 text-xs text-orange-700 dark:text-orange-400">
          Bu tuşlar başka bir programda kullanılıyor. Başka birini seç.
        </p>
      )}
    </div>
  );
}
