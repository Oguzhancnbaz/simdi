import * as Dialog from '@radix-ui/react-dialog';
import { Archive, ArrowRight, Check, Clock, Moon, SkipForward, X } from 'lucide-react';
import type { Reminder } from '../../types/reminder';

interface EveningTriageModalProps {
  open: boolean;
  candidates: Reminder[];
  onClose: () => void;
  onMoveToTomorrow: (reminder: Reminder) => void;
  onMoveAllToTomorrow: (reminders: Reminder[]) => void;
  onArchive: (reminder: Reminder) => void;
  onComplete: (reminder: Reminder) => void;
  onSnooze: (reminder: Reminder) => void;
  onSkip: (reminder: Reminder) => void;
}

export function EveningTriageModal({
  open,
  candidates,
  onClose,
  onMoveToTomorrow,
  onMoveAllToTomorrow,
  onArchive,
  onComplete,
  onSnooze,
  onSkip,
}: EveningTriageModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-stone-950/35 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl focus:outline-none dark:border-stone-800 dark:bg-[#1C1B1A]">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Moon className="h-4 w-4 text-stone-600 dark:text-stone-400" />
              <div>
                <Dialog.Title className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  Gün Sonu Ayıklama (30 sn)
                </Dialog.Title>
                <Dialog.Description className="text-xs text-stone-500 dark:text-stone-400">
                  Yığılma bırakmadan günü temiz kapat.
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              aria-label="Kapat"
              className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          {candidates.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                Bugünden kalan hiçbir görev yok.
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Zihnin temiz, yarın yeni bir başlangıç.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-stone-500 dark:text-stone-400">
                  {candidates.length} bekleyen hatırlatıcı
                </span>
                <button
                  type="button"
                  onClick={() => onMoveAllToTomorrow(candidates)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-50 hover:opacity-90 dark:bg-stone-100 dark:text-stone-900"
                >
                  Tümünü Yarına Aktar (09:00)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                {candidates.map((item) => (
                  <li key={item.id} className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-sm font-medium text-stone-900 dark:text-stone-100">
                      {item.title}
                    </span>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onComplete(item)}
                        title="Tamamla"
                        aria-label={`Tamamla: ${item.title}`}
                        className="rounded-md border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveToTomorrow(item)}
                        className="rounded-md border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                      >
                        Yarına
                      </button>
                      {item.recurrenceRule && (
                        <button
                          type="button"
                          onClick={() => onSkip(item)}
                          title="Bu seferlik atla"
                          aria-label={`Bu seferlik atla: ${item.title}`}
                          className="rounded-md border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSnooze(item)}
                        title="Özel erteleme"
                        aria-label={`Ertele: ${item.title}`}
                        className="rounded-md border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                      >
                        <Clock className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onArchive(item)}
                        title="Arşivle"
                        aria-label={`Arşivle: ${item.title}`}
                        className="rounded-md border border-stone-200 p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
