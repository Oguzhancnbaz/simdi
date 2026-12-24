import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CalendarClock, CornerDownLeft, Flame, Link, Repeat } from 'lucide-react';
import { parseCapture } from '../../parser/captureInput';
import type { ParsedCaptureResult } from '../../types/reminder';

interface QuickCaptureBarProps {
  /** false dönerse kayıt olmamıştır; yazılan metin silinmez. */
  onCapture: (parsed: ParsedCaptureResult) => Promise<boolean>;
  /** Hızlı ekleme penceresi: pencere öne her geldiğinde yazmaya hazır olur. */
  focusWithWindow?: boolean;
}

function formatPreviewTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('tr-TR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function QuickCaptureBar({ onCapture, focusWithWindow = false }: QuickCaptureBarProps) {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Ctrl+K or `/` focuses capture bar immediately from anywhere
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      } else if (e.key === '/' && !isEditable && !document.querySelector('[role="dialog"]')) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!focusWithWindow) return;
    const focusInput = () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    focusInput();
    window.addEventListener('focus', focusInput);
    return () => window.removeEventListener('focus', focusInput);
  }, [focusWithWindow]);

  const parsed = useMemo(() => {
    if (!value.trim()) return null;
    return parseCapture(value, new Date());
  }, [value]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    if (await onCapture(parseCapture(value, new Date()))) setValue('');
  };

  return (
    <section aria-label="Hızlı hatırlatıcı girişi" className="w-full">
      <form onSubmit={handleSubmit} className="relative">
        <div className="flex items-center rounded-xl border border-stone-200 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors focus-within:border-stone-400 dark:border-stone-800 dark:bg-[#1C1B1A] dark:focus-within:border-stone-600">
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder='Örn: "yarın 14:30 hocaya mail at" veya "25 dk sonra su iç"'
            aria-label="Yeni hatırlatıcı yaz"
            autoComplete="off"
            className="w-full bg-transparent text-[15px] text-stone-900 placeholder:text-stone-400 focus:outline-none dark:text-stone-100 dark:placeholder:text-stone-500"
          />

          <div className="ml-3 flex shrink-0 items-center gap-2">
            {!value.trim() && !focusWithWindow ? (
              <kbd className="hidden rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[11px] font-medium text-stone-500 sm:inline-block dark:border-stone-700 dark:bg-stone-900 dark:text-stone-400">
                Ctrl K
              </kbd>
            ) : (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-50 transition-opacity hover:opacity-90 dark:bg-stone-100 dark:text-stone-900"
              >
                Ekle
                <CornerDownLeft className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Canlı ayrıştırılmış önizleme şeridi */}
        {parsed && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 px-1 text-xs">
            <span className="font-medium text-stone-800 dark:text-stone-200">
              {parsed.title}
            </span>

            <span className="inline-flex items-center gap-1 rounded-md bg-stone-200/70 px-2 py-0.5 font-medium text-stone-700 tabular-nums dark:bg-stone-800 dark:text-stone-300">
              <CalendarClock className="h-3 w-3" />
              {formatPreviewTime(parsed.dueAt)}
            </span>

            {parsed.recurrenceLabel && (
              <span className="inline-flex items-center gap-1 rounded-md bg-stone-200/70 px-2 py-0.5 font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                <Repeat className="h-3 w-3" />
                {parsed.recurrenceLabel}
              </span>
            )}

            {parsed.note && (
              <span className="inline-flex items-center gap-1 rounded-md bg-stone-200/70 px-2 py-0.5 font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                <Link className="h-3 w-3" />
                Bağlantı nota eklenecek
              </span>
            )}

            {parsed.isPast && (
              <span className="inline-flex items-center gap-1 font-medium text-orange-700 dark:text-orange-400">
                <AlertCircle className="h-3 w-3" />
                Bu zaman geçmiş
              </span>
            )}

            {parsed.priority === 'high' && (
              <span className="inline-flex items-center gap-1 rounded-md bg-orange-600/12 px-2 py-0.5 font-medium text-orange-700 dark:bg-orange-500/20 dark:text-orange-400">
                <Flame className="h-3 w-3" />
                Kritik Öncelik
              </span>
            )}
          </div>
        )}
      </form>
    </section>
  );
}
