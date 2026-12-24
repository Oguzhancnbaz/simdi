import { useEffect, useRef, useState } from 'react';
import { desktopBridge } from '../../desktop/desktopBridge';
import type { ParsedCaptureResult } from '../../types/reminder';
import { applyTheme, readThemeMode } from '../hooks/useTheme';
import { QuickCaptureBar } from './QuickCaptureBar';

const CONFIRM_MS = 900;

/**
 * Genel kısayolla açılan küçük pencere (electron/quickAdd.cjs). Görevi kendisi yazmaz, ana
 * pencereye iletir: kayıt ve zamanlayıcı tek yerde kalır.
 */
export function QuickAddWindow() {
  const [status, setStatus] = useState<{ text: string; failed: boolean } | null>(null);
  const hideTimer = useRef(0);

  useEffect(() => {
    const onFocus = () => {
      window.clearTimeout(hideTimer.current);
      applyTheme(readThemeMode()); // tema ana pencerede değişmiş olabilir
      setStatus(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') desktopBridge()?.hideQuickAdd();
    };
    onFocus();
    window.addEventListener('focus', onFocus);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleCapture = async (parsed: ParsedCaptureResult) => {
    const saved = await desktopBridge()?.quickAdd(parsed.raw);
    if (!saved) {
      setStatus({ text: 'Eklenemedi, tekrar dene. Yazdığın duruyor.', failed: true });
      return false;
    }
    setStatus({ text: `Eklendi: ${parsed.title}`, failed: false });
    hideTimer.current = window.setTimeout(() => desktopBridge()?.hideQuickAdd(), CONFIRM_MS);
    return true;
  };

  return (
    <main className="h-screen overflow-hidden border border-stone-300 p-4 dark:border-stone-700">
      <QuickCaptureBar onCapture={handleCapture} focusWithWindow />
      <p
        role="status"
        className={`mt-2.5 truncate px-1 text-xs ${
          status?.failed ? 'text-orange-700 dark:text-orange-400' : 'text-stone-500 dark:text-stone-400'
        }`}
      >
        {status?.text ?? 'Enter ekler, Esc kapatır'}
      </p>
    </main>
  );
}
