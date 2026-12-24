import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { format } from 'date-fns';
import { Archive, CalendarClock, Check, Clock, Crosshair, Pencil, Repeat, SkipForward, Sparkles } from 'lucide-react';
import { formatRRuleTurkish } from '../../recurrence/recurrenceEngine';
import { isFocusing } from '../../scheduler/deterministicScheduler';
import type { Reminder, ReminderPriority } from '../../types/reminder';
import { SNOOZE_REASON_LABELS } from '../../types/reminder';
import { NoteText } from './NoteText';

export interface ReminderEdit {
  title: string;
  priority: ReminderPriority;
  /** Boşsa not silinir. */
  note: string;
  /** Yalnızca zaman gerçekten değiştiyse dolu gelir. */
  dueAt?: string;
}

interface ReminderCardProps {
  reminder: Reminder;
  now: Date;
  onComplete: (reminder: Reminder) => void;
  onOpenSnooze: (reminder: Reminder) => void;
  onOpenFocus: (reminder: Reminder) => void;
  onEdit: (reminder: Reminder, edit: ReminderEdit) => void;
  onArchive: (reminder: Reminder) => void;
  onSkip: (reminder: Reminder) => void;
}

function formatDueLabel(dueAtIso: string, now: Date): { label: string; isOverdue: boolean } {
  const due = new Date(dueAtIso);
  const diffMin = Math.round((due.getTime() - now.getTime()) / 60_000);
  const timeStr = new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(due);

  if (diffMin < 0) {
    const abs = Math.abs(diffMin);
    if (abs < 60) return { label: `${abs} dk geçti (${timeStr})`, isOverdue: true };
    const hrs = Math.floor(abs / 60);
    if (hrs < 24) return { label: `${hrs} sa geçti (${timeStr})`, isOverdue: true };
    return { label: `${Math.floor(hrs / 24)} gün geçti (${timeStr})`, isOverdue: true };
  }

  if (diffMin === 0) return { label: `Şimdi (${timeStr})`, isOverdue: true };
  if (diffMin < 60) return { label: `${diffMin} dk sonra · ${timeStr}`, isOverdue: false };

  const isSameDay =
    due.getFullYear() === now.getFullYear() &&
    due.getMonth() === now.getMonth() &&
    due.getDate() === now.getDate();

  if (isSameDay) return { label: `Bugün ${timeStr}`, isOverdue: false };

  const dayStr = new Intl.DateTimeFormat('tr-TR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(due);

  return { label: `${dayStr} · ${timeStr}`, isOverdue: false };
}

export function ReminderCard({
  reminder,
  now,
  onComplete,
  onOpenSnooze,
  onOpenFocus,
  onEdit,
  onArchive,
  onSkip,
}: ReminderCardProps) {
  const { label, isOverdue } = formatDueLabel(reminder.dueAt, now);
  const isCritical = reminder.escalationLevel === 3;
  const focusing = isFocusing(reminder, now);
  const lastSnooze = reminder.snoozeHistory[reminder.snoozeHistory.length - 1];

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editHigh, setEditHigh] = useState(false);
  const [editNote, setEditNote] = useState('');

  const handleEditOpenChange = (open: boolean) => {
    if (open) {
      const currentDue = new Date(reminder.dueAt);
      setEditTitle(reminder.title);
      setEditDate(format(currentDue, 'yyyy-MM-dd'));
      setEditTime(format(currentDue, 'HH:mm'));
      setEditHigh(reminder.priority === 'high');
      setEditNote(reminder.note ?? '');
    }
    setEditOpen(open);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = editTitle.trim();
    if (!title || !editDate || !editTime) return;
    const timeChanged =
      `${editDate} ${editTime}` !== format(new Date(reminder.dueAt), 'yyyy-MM-dd HH:mm');
    onEdit(reminder, {
      title,
      priority: editHigh ? 'high' : 'normal',
      note: editNote.trim(),
      ...(timeChanged ? { dueAt: new Date(`${editDate}T${editTime}`).toISOString() } : {}),
    });
    setEditOpen(false);
  };

  return (
    <article
      className={`group rounded-xl border px-4 py-3.5 transition-colors ${
        isCritical
          ? 'border-orange-600/40 bg-orange-50/40 dark:border-orange-500/40 dark:bg-orange-950/15'
          : 'border-stone-200 bg-white hover:border-stone-300 dark:border-stone-800 dark:bg-[#1C1B1A] dark:hover:border-stone-700'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <button
            type="button"
            onClick={() => onComplete(reminder)}
            aria-label={`Tamamla: ${reminder.title}`}
            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-stone-300 text-transparent transition-colors hover:border-stone-900 hover:text-stone-900 dark:border-stone-600 dark:hover:border-stone-200 dark:hover:text-stone-200"
          >
            <Check className="h-3 w-3" />
          </button>

          <div className="min-w-0 space-y-1">
            <h3 className="break-words text-[15px] font-medium leading-snug text-stone-900 dark:text-stone-100">
              {reminder.title}
            </h3>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
              <Popover.Root open={editOpen} onOpenChange={handleEditOpenChange}>
                <Popover.Trigger asChild>
                  <button
                    type="button"
                    title="Görevi düzenle"
                    className={`inline-flex items-center gap-1 rounded px-1 -ml-1 py-0.5 tabular-nums transition-colors hover:bg-stone-100 dark:hover:bg-stone-800 ${
                      isCritical || isOverdue
                        ? 'font-medium text-orange-700 dark:text-orange-400'
                        : ''
                    }`}
                  >
                    <CalendarClock className="h-3 w-3 opacity-70" />
                    {label}
                  </button>
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Content
                    align="start"
                    sideOffset={6}
                    className="z-50 w-72 rounded-xl border border-stone-200 bg-white p-3.5 shadow-xl focus:outline-none dark:border-stone-800 dark:bg-[#1C1B1A]"
                  >
                    <form onSubmit={handleSaveEdit} className="space-y-3">
                      <input
                        type="text"
                        required
                        aria-label="Görev adı"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs text-stone-900 focus:border-stone-500 focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          aria-label="Tarih"
                          required
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs text-stone-900 focus:border-stone-500 focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                        />
                        <input
                          type="time"
                          aria-label="Saat"
                          required
                          value={editTime}
                          onChange={(e) => setEditTime(e.target.value)}
                          className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs text-stone-900 focus:border-stone-500 focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                        />
                      </div>
                      <textarea
                        aria-label="Not"
                        placeholder="Not, telefon veya bağlantı"
                        rows={3}
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        className="w-full resize-none rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-stone-500 focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:placeholder:text-stone-500"
                      />
                      <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
                        <input
                          type="checkbox"
                          checked={editHigh}
                          onChange={(e) => setEditHigh(e.target.checked)}
                          className="accent-orange-700"
                        />
                        Kritik öncelik
                      </label>
                      {reminder.recurrenceRule && (
                        <p className="text-[11px] leading-snug text-stone-500 dark:text-stone-400">
                          Yeni saat sonraki tekrarlar için de geçerli olur.
                        </p>
                      )}
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onArchive(reminder)}
                          className="mr-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-stone-200"
                        >
                          <Archive className="h-3 w-3" />
                          Arşivle
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditOpen(false)}
                          className="rounded-md px-2.5 py-1 text-xs text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                        >
                          İptal
                        </button>
                        <button
                          type="submit"
                          className="rounded-md bg-stone-900 px-3 py-1 text-xs font-medium text-stone-50 dark:bg-stone-100 dark:text-stone-900"
                        >
                          Kaydet
                        </button>
                      </div>
                    </form>
                  </Popover.Content>
                </Popover.Portal>
              </Popover.Root>

              {reminder.recurrenceRule && (
                <span className="inline-flex items-center gap-1">
                  <Repeat className="h-3 w-3" />
                  {formatRRuleTurkish(reminder.recurrenceRule)}
                </span>
              )}

              {reminder.recurrenceRule && (
                <button
                  type="button"
                  // Çift tıklama iki tekrar birden atlamasın
                  onClick={(e) => e.detail < 2 && onSkip(reminder)}
                  title="Tamamlandı saymadan sıradaki tekrara geç"
                  aria-label={`Bu seferlik atla: ${reminder.title}`}
                  className="-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-stone-100"
                >
                  <SkipForward className="h-3 w-3" />
                  Bu seferlik atla
                </button>
              )}

              {reminder.snoozeCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  {reminder.snoozeCount}× ertelendi
                  {lastSnooze ? ` · ${SNOOZE_REASON_LABELS[lastSnooze.reason]}` : ''}
                </span>
              )}
            </div>

            {reminder.note && (
              <NoteText
                note={reminder.note}
                className="line-clamp-4 pt-0.5 text-[13px] leading-snug text-stone-600 dark:text-stone-400"
              />
            )}

            {reminder.firstMicroStep && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-stone-100 px-2.5 py-1 text-xs text-stone-700 dark:bg-stone-800/80 dark:text-stone-300">
                <Sparkles className="h-3 w-3 shrink-0 text-orange-600 dark:text-orange-400" />
                <span>
                  <strong className="font-medium">İlk 5 dk adımı:</strong> {reminder.firstMicroStep}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenFocus(reminder)}
            title="Odak görünümü ve 5 dakika sayacı"
            aria-label={`Odaklan: ${reminder.title}`}
            className={`inline-flex items-center gap-1 rounded-lg border p-1.5 text-xs font-medium transition-colors ${
              isCritical || reminder.priority === 'high' || focusing
                ? 'border-orange-600/30 text-orange-700 hover:bg-orange-600/10 dark:border-orange-500/30 dark:text-orange-400 dark:hover:bg-orange-500/15'
                : 'border-stone-200 text-stone-500 hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {focusing && <span>Sürüyor</span>}
          </button>

          <button
            type="button"
            onClick={() => handleEditOpenChange(true)}
            title="Düzenle"
            aria-label={`Düzenle: ${reminder.title}`}
            className="rounded-lg border border-stone-200 p-1.5 text-stone-500 transition-colors hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSnooze(reminder)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100"
          >
            <Clock className="h-3.5 w-3.5" />
            Ertele
          </button>
        </div>
      </div>
    </article>
  );
}
