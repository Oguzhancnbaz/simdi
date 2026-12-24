import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Clock, Play, Sparkles, Square, X } from 'lucide-react';
import { isFocusing } from '../../scheduler/deterministicScheduler';
import { FOCUS_MINUTES } from '../../state/focusTimer';
import type { Reminder } from '../../types/reminder';
import { NoteText } from './NoteText';

interface CriticalFocusOverlayProps {
  reminder: Reminder | null;
  onComplete: (reminder: Reminder) => void;
  onSnooze: (reminder: Reminder) => void;
  onStartFocus: (reminder: Reminder) => void;
  onStopFocus: (reminder: Reminder) => void;
  onDismiss: () => void;
}

function formatClock(totalSec: number): string {
  const abs = Math.abs(totalSec);
  const hours = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  return hours > 0 ? `${pad(hours)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function formatDue(dueAtIso: string, nowMs: number): string {
  const diffSec = Math.floor((new Date(dueAtIso).getTime() - nowMs) / 1000);
  return diffSec < 0 ? `+${formatClock(diffSec)} geçti` : `${formatClock(diffSec)} kaldı`;
}

export function CriticalFocusOverlay({
  reminder,
  onComplete,
  onSnooze,
  onStartFocus,
  onStopFocus,
  onDismiss,
}: CriticalFocusOverlayProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!reminder) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [reminder]);

  if (!reminder) return null;

  const focusLeftMs = reminder.focusUntil ? new Date(reminder.focusUntil).getTime() - nowMs : 0;
  const running = isFocusing(reminder, new Date(nowMs));
  const justEnded =
    Boolean(reminder.focusUntil) && !running && focusLeftMs > -FOCUS_MINUTES * 60_000;
  const headline = running
    ? formatClock(Math.ceil(focusLeftMs / 1000))
    : justEnded
      ? `${FOCUS_MINUTES} dakika doldu`
      : formatDue(reminder.dueAt, nowMs);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onDismiss()}>
      <Dialog.Portal>
        <Dialog.Content
          ref={contentRef}
          aria-describedby={undefined}
          // Görünüm yazı yazarken açılabilir: odak bir düğmeye değil yüzeye verilir ki
          // basılan Enter görevi yanlışlıkla tamamlamasın.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            contentRef.current?.focus();
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#F8F7F4] px-6 text-center focus:outline-none dark:bg-[#141413]"
        >
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Odak görünümünden çık"
        className="absolute right-6 top-6 rounded-lg p-2 text-stone-400 hover:bg-stone-200/60 hover:text-stone-800 dark:hover:bg-stone-800 dark:hover:text-stone-200"
      >
        <X className="h-5 w-5" />
      </button>

      <div className="w-full max-w-lg space-y-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-orange-700 dark:text-orange-400">
          {running
            ? `Sadece ${FOCUS_MINUTES} dakika`
            : justEnded
              ? 'Başladın bile'
              : 'Sabit Odak · Tek Görev'}
        </p>

        <div className="text-4xl font-semibold tracking-tight text-stone-900 tabular-nums sm:text-5xl dark:text-stone-50">
          {headline}
        </div>

        <Dialog.Title className="text-2xl font-medium leading-snug text-stone-900 sm:text-3xl dark:text-stone-100">
          {reminder.title}
        </Dialog.Title>

        {reminder.firstMicroStep && (
          <div className="mx-auto inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm text-stone-700 dark:border-stone-800 dark:bg-[#1C1B1A] dark:text-stone-300">
            <Sparkles className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            <span>
              <strong>İlk 5 dk adımı:</strong> {reminder.firstMicroStep}
            </span>
          </div>
        )}

        {reminder.note && (
          <NoteText
            note={reminder.note}
            className="mx-auto max-h-40 max-w-md overflow-y-auto text-sm leading-relaxed text-stone-600 dark:text-stone-400"
          />
        )}

        <div className="flex flex-col items-center justify-center gap-3 pt-4 sm:flex-row">
          <button
            type="button"
            onClick={() => onComplete(reminder)}
            className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-stone-900 px-6 py-3 text-sm font-medium text-stone-50 transition-opacity hover:opacity-90 sm:w-auto dark:bg-stone-100 dark:text-stone-900"
          >
            <Check className="h-4 w-4" />
            Tamamladım
          </button>

          <button
            type="button"
            onClick={() => (running ? onStopFocus(reminder) : onStartFocus(reminder))}
            className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-stone-300 px-5 py-3 text-sm font-medium text-stone-700 hover:bg-stone-100 sm:w-auto dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            {running ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {running
              ? 'Sayacı Durdur'
              : justEnded
                ? `${FOCUS_MINUTES} Dakika Daha`
                : `Sadece ${FOCUS_MINUTES} Dakika`}
          </button>

          <button
            type="button"
            onClick={() => onSnooze(reminder)}
            className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-stone-300 px-5 py-3 text-sm font-medium text-stone-700 hover:bg-stone-100 sm:w-auto dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <Clock className="h-4 w-4" />
            Ertele
          </button>
        </div>
      </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
