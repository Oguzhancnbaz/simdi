import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { addDays, addMinutes, format, setHours, setMilliseconds, setMinutes, setSeconds } from 'date-fns';
import { X } from 'lucide-react';
import { needsMicroStepForSnooze } from '../../state/stateMachine';
import {
  SNOOZE_REASON_LABELS,
  type Reminder,
  type SnoozeReason,
} from '../../types/reminder';

interface FrictionSnoozeDialogProps {
  reminder: Reminder | null;
  onClose: () => void;
  onConfirmSnooze: (
    reminder: Reminder,
    newDueAtIso: string,
    reason: SnoozeReason,
    firstMicroStep?: string
  ) => Promise<void> | void;
}

interface PresetOption {
  id: string;
  label: () => string;
  computeIso: () => string;
}

const PRESETS: PresetOption[] = [
  {
    id: '15m',
    label: () => '+15 dk',
    computeIso: () => addMinutes(new Date(), 15).toISOString(),
  },
  {
    id: '1h',
    label: () => '+1 saat',
    computeIso: () => addMinutes(new Date(), 60).toISOString(),
  },
  {
    id: 'evening',
    label: () => (new Date().getHours() >= 20 ? 'Yarın akşam 20:00' : 'Bu akşam 20:00'),
    computeIso: () => {
      const now = new Date();
      const target = setMilliseconds(setSeconds(setMinutes(setHours(now, 20), 0), 0), 0);
      return (target <= now ? addDays(target, 1) : target).toISOString();
    },
  },
  {
    id: 'tomorrow',
    label: () => 'Yarın 09:00',
    computeIso: () => {
      const tomorrow = addDays(new Date(), 1);
      return setMilliseconds(setSeconds(setMinutes(setHours(tomorrow, 9), 0), 0), 0).toISOString();
    },
  },
];

const REASONS: SnoozeReason[] = ['busy', 'low_energy', 'waiting_on_other'];

export function FrictionSnoozeDialog({
  reminder,
  onClose,
  onConfirmSnooze,
}: FrictionSnoozeDialogProps) {
  const [selectedPreset, setSelectedPreset] = useState<string>('1h');
  const [customDateTime, setCustomDateTime] = useState<string>('');
  const [reason, setReason] = useState<SnoozeReason | null>(null);
  const [microStep, setMicroStep] = useState('');

  useEffect(() => {
    if (reminder) {
      setSelectedPreset('1h');
      setCustomDateTime('');
      setReason(null);
      setMicroStep(reminder.firstMicroStep ?? '');
    }
  }, [reminder]);

  if (!reminder) return null;

  const requiresMicroStep = needsMicroStepForSnooze(reminder);
  const isCustomPast =
    selectedPreset === 'custom' && Boolean(customDateTime) && new Date(customDateTime) <= new Date();
  const hasValidTime = selectedPreset !== 'custom' || (Boolean(customDateTime) && !isCustomPast);
  const hasValidMicroStep = !requiresMicroStep || microStep.trim().length >= 3;
  const canSubmit = Boolean(reason && hasValidTime && hasValidMicroStep);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason || !canSubmit) return;

    let newDueAtIso: string;
    if (selectedPreset === 'custom' && customDateTime) {
      newDueAtIso = new Date(customDateTime).toISOString();
    } else {
      const preset = PRESETS.find((p) => p.id === selectedPreset) ?? PRESETS[1];
      newDueAtIso = preset.computeIso();
    }

    await onConfirmSnooze(
      reminder,
      newDueAtIso,
      reason,
      requiresMicroStep ? microStep.trim() : undefined
    );
    onClose();
  };

  return (
    <Dialog.Root open={Boolean(reminder)} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-stone-950/35 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-stone-200 bg-white p-6 shadow-xl focus:outline-none dark:border-stone-800 dark:bg-[#1C1B1A]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Dialog.Title className="text-base font-semibold text-stone-900 dark:text-stone-100">
                Bilinçli Erteleme
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                {reminder.title}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Kapat"
              className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <form noValidate onSubmit={handleSubmit} className="mt-5 space-y-5">
            {/* Step 1: Realistic Time */}
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                1. Gerçekçi yeni zaman
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPreset(p.id)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                      selectedPreset === p.id
                        ? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
                        : 'border-stone-200 text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                    }`}
                  >
                    {p.label()}
                  </button>
                ))}
              </div>
              <div className="mt-2">
                <input
                  type="datetime-local"
                  aria-label="Özel tarih ve saat"
                  min={format(new Date(), "yyyy-MM-dd'T'HH:mm")}
                  value={customDateTime}
                  onFocus={() => setSelectedPreset('custom')}
                  onChange={(e) => {
                    setSelectedPreset('custom');
                    setCustomDateTime(e.target.value);
                  }}
                  className="w-full rounded-lg border border-stone-200 bg-transparent px-3 py-2 text-xs text-stone-800 focus:border-stone-400 focus:outline-none dark:border-stone-700 dark:text-stone-200"
                />
                {isCustomPast && (
                  <p className="mt-1.5 text-xs text-orange-700 dark:text-orange-400">
                    Bu zaman geçmiş; ileri bir saat seç.
                  </p>
                )}
              </div>
            </div>

            {/* Step 2: Mandatory Single-Tap Reason */}
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                2. Neden erteliyorsun? (Zorunlu)
              </label>
              <div className="mt-2 flex flex-col gap-1.5">
                {REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                      reason === r
                        ? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
                        : 'border-stone-200 text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                    }`}
                  >
                    {SNOOZE_REASON_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>

            {/* Step 3: Micro-Start Question on >= 2 snoozes */}
            {requiresMicroStep && (
              <div className="rounded-xl border border-orange-600/30 bg-orange-50/60 p-3.5 dark:border-orange-500/30 dark:bg-orange-950/20">
                <label
                  htmlFor="micro-step-input"
                  className="block text-xs font-semibold text-orange-800 dark:text-orange-300"
                >
                  Bu görev {reminder.snoozeCount} kez ertelendi. Bu görevin sadece ilk 5 dakikalık adımı ne?
                </label>
                <input
                  id="micro-step-input"
                  type="text"
                  required
                  value={microStep}
                  onChange={(e) => setMicroStep(e.target.value)}
                  placeholder='Örn: "Sadece mail taslağını açıp alıcıyı yaz"'
                  className="mt-2 w-full rounded-lg border border-orange-600/30 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-orange-600 focus:outline-none dark:bg-stone-900 dark:text-stone-100"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-3.5 py-2 text-sm text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-stone-50 transition-opacity disabled:cursor-not-allowed disabled:opacity-35 dark:bg-stone-100 dark:text-stone-900"
              >
                Ertelemeyi Onayla
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
