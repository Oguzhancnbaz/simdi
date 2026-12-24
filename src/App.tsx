import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import { Archive, CheckCircle2, ChevronDown, ChevronUp, Moon, RotateCcw, Settings, Sun, Trash2 } from 'lucide-react';
import { desktopBridge } from './desktop/desktopBridge';
import {
  cancelNativeAlarm,
  dispatchEscalatedNotification,
  dispatchFocusEndedNotification,
  dispatchMissedSummaryNotification,
  scheduleNativeAlarm,
} from './notifications/notificationService';
import { resyncAlarms } from './notifications/resyncAlarms';
import { parseCapture } from './parser/captureInput';
import { skipOccurrence } from './recurrence/recurrenceEngine';
import {
  DEFAULT_FOCUS_CAP,
  getNextWakeDelayMs,
  getTomorrowMorningIso,
  getTriageCandidates,
  isActiveStatus,
  isEveningTriageWindow,
  isFocusing,
  reconcileMissedReminders,
  selectFocusReminders,
} from './scheduler/deterministicScheduler';
import { endFocus, focusJustEnded, startFocus, stopFocus } from './state/focusTimer';
import {
  archiveReminder,
  deferToTomorrowTriage,
  requestSnooze,
  rescheduleReminder,
} from './state/stateMachine';
import {
  addReminder,
  changeReminder,
  completeAndAdvance,
  createReminderId,
  db,
  deleteByStatus,
  deleteReminder,
  exportRemindersJson,
  markNotified,
  putReminders,
  restoreCompletedReminder,
  updateReminder,
} from './storage/db';
import type { ParsedCaptureResult, Reminder, SnoozeReason } from './types/reminder';
import { CriticalFocusOverlay } from './ui/components/CriticalFocusOverlay';
import { EveningTriageModal } from './ui/components/EveningTriageModal';
import { FrictionSnoozeDialog } from './ui/components/FrictionSnoozeDialog';
import { MissedBanner } from './ui/components/MissedBanner';
import { NotificationPrompt } from './ui/components/NotificationPrompt';
import { QuickCaptureBar } from './ui/components/QuickCaptureBar';
import { ReminderCard, type ReminderEdit } from './ui/components/ReminderCard';
import { SettingsDialog } from './ui/components/SettingsDialog';
import { UndoToast, type UndoAction } from './ui/components/UndoToast';
import { useTheme } from './ui/hooks/useTheme';

function formatTodayHeader(now: Date): string {
  return new Intl.DateTimeFormat('tr-TR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);
}

function formatCompletedAt(iso?: string): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

function formatNextTime(iso: string): string {
  return new Intl.DateTimeFormat('tr-TR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function App() {
  const { mode: themeMode, setMode: setThemeMode, cycleTheme } = useTheme();
  const reminders = useLiveQuery(() => db.reminders.toArray(), [], [] as Reminder[]);

  const [now, setNow] = useState(() => new Date());
  const [snoozeTarget, setSnoozeTarget] = useState<Reminder | null>(null);
  const [focusTarget, setFocusTarget] = useState<Reminder | null>(null);
  const [triageOpen, setTriageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'todo' | 'done'>('todo');
  const [showOverflow, setShowOverflow] = useState(false);
  const [showLaterDays, setShowLaterDays] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const clearUndo = useCallback(() => setUndoAction(null), []);

  const reconcilingRef = useRef(false);
  const rerunRef = useRef(false);
  const summarizedMissedRef = useRef(new Set<string>());

  // Deterministic scheduler & missed reminders reconciliation on mount, visibilitychange, and next tick
  const runReconciliation = useCallback(async () => {
    setNow(new Date());
    if (reconcilingRef.current) {
      rerunRef.current = true; // bu adım kaçmasın: süren çalışma bitince yeniden bakılır
      return;
    }
    reconcilingRef.current = true;

    try {
      do {
        rerunRef.current = false;
        const current = new Date();

        // Biten 5 dakika sayaçları önce işlenir ki aynı görev ayrıca "zamanı geldi" demesin
        for (const { id } of (await db.reminders.toArray()).filter((r) => focusJustEnded(r, current))) {
          const ended = await changeReminder(id, (r) =>
            focusJustEnded(r, current) ? endFocus(r, current) : null
          );
          if (!ended) continue;
          void dispatchFocusEndedNotification(ended);
          setFocusTarget((prev) => prev ?? ended);
        }

        const all = await db.reminders.toArray();
        const { missed, activeNow } = reconcileMissedReminders(all, current);

        // Aynı kaçırılan görevler için özet bildirimi tekrarlanmaz
        const known = summarizedMissedRef.current;
        const hasNewMissed = missed.some((r) => !known.has(`${r.id}@${r.dueAt}`));
        missed.forEach((r) => known.add(`${r.id}@${r.dueAt}`));
        if (hasNewMissed) void dispatchMissedSummaryNotification(missed.length);

        for (const item of activeNow) {
          const updated = await markNotified(item.id, item.dueAt, item.escalationLevel, current);
          if (!updated) continue;
          void dispatchEscalatedNotification(updated, updated.escalationLevel);
          if (updated.escalationLevel === 3) {
            setFocusTarget((prev) => prev ?? updated);
          }
        }
      } while (rerunRef.current);
    } finally {
      reconcilingRef.current = false;
    }
  }, []);

  // İşletim sistemi alarmlarını (Android) açılışta kayıtlarla eşitle
  useEffect(() => {
    void resyncAlarms();
  }, []);

  // Uygulama sayaç sürerken kapanıp açıldıysa odak görünümüne dönülür
  useEffect(() => {
    void db.reminders.toArray().then((all) => {
      const running = all.find((r) => isActiveStatus(r.status) && isFocusing(r, new Date()));
      if (running) setFocusTarget((prev) => prev ?? running);
    });
  }, []);

  // Masaüstünde her günün ilk yedeği. Liste boşken alınmaz: veri kaybolduysa boş yedekler
  // sağlam olanların yerini almasın.
  const today = format(now, 'yyyy-MM-dd');
  const hasReminders = reminders.length > 0;
  useEffect(() => {
    const bridge = desktopBridge();
    if (bridge && hasReminders) void exportRemindersJson().then(bridge.saveDailyBackup);
  }, [today, hasReminders]);

  useEffect(() => {
    void runReconciliation();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runReconciliation();
        void resyncAlarms();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [runReconciliation]);

  // `now` bağımlılığı şart: her uyanıştan sonra zamanlayıcı yeniden kurulmalı. Yalnızca
  // `reminders`a bağlıyken veri değişmeyen ilk uyanıştan sonra bir daha hiç çalışmıyordu.
  useEffect(() => {
    const timer = window.setTimeout(
      () => void runReconciliation(),
      getNextWakeDelayMs(reminders, new Date())
    );
    return () => window.clearTimeout(timer);
  }, [reminders, now, runReconciliation]);

  // Göreli zaman etiketlerini 30 saniyede bir tazele
  useEffect(() => {
    const tick = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(tick);
  }, []);

  // Keyboard shortcut: 'E' opens Evening Triage when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      const dialogOpen = document.querySelector('[role="dialog"]') !== null;
      if (
        !isEditable &&
        !dialogOpen &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'e'
      ) {
        e.preventDefault();
        setTriageOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { focus, overflow, laterDays } = useMemo(
    () => selectFocusReminders(reminders, now, DEFAULT_FOCUS_CAP),
    [reminders, now]
  );

  const missedCount = useMemo(
    () => reconcileMissedReminders(reminders, now).missed.length,
    [reminders, now]
  );

  const archivedReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.status === 'archived')
        .sort((a, b) => new Date(b.dueAt).getTime() - new Date(a.dueAt).getTime()),
    [reminders]
  );

  const completedReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.status === 'completed')
        .sort((a, b) => {
          const aTime = new Date(a.completedAt ?? a.dueAt).getTime();
          const bTime = new Date(b.completedAt ?? b.dueAt).getTime();
          return bTime - aTime;
        }),
    [reminders]
  );

  const todoCount = focus.length + overflow.length + laterDays.length;

  const triageCandidates = useMemo(
    () => getTriageCandidates(reminders, now),
    [reminders, now]
  );

  /** Sayaç başlayıp durdukça güncel kayıt gerekir; focusTarget açıldığı andaki kopyadır. */
  const focusReminder = focusTarget
    ? (reminders.find((r) => r.id === focusTarget.id) ?? focusTarget)
    : null;

  const showEveningHint = isEveningTriageWindow(now) && triageCandidates.length > 0;

  /** Kaydı yazar ve (Android'de) alarmını yeni zamana kurar. */
  const saveAndSchedule = async (reminder: Reminder) => {
    await updateReminder(reminder);
    await cancelNativeAlarm(reminder.id);
    if (isActiveStatus(reminder.status)) void scheduleNativeAlarm(reminder);
  };

  const handleCapture = useCallback(async (parsed: ParsedCaptureResult) => {
    const reminder: Reminder = {
      id: createReminderId(),
      title: parsed.title,
      ...(parsed.note ? { note: parsed.note } : {}),
      dueAt: parsed.dueAt,
      timezone: parsed.timezone,
      recurrenceRule: parsed.recurrenceRule,
      priority: parsed.priority,
      escalationLevel: parsed.escalationLevel,
      snoozeCount: 0,
      snoozeHistory: [],
      status: 'scheduled',
      createdAt: new Date().toISOString(),
    };
    await addReminder(reminder);
    void scheduleNativeAlarm(reminder);
    setActiveTab('todo');
    return true;
  }, []);

  // Hızlı ekleme penceresinden (genel kısayol) gelen görevler
  useEffect(
    () =>
      desktopBridge()?.onQuickAdd(async (text) => {
        await handleCapture(parseCapture(text, new Date()));
      }),
    [handleCapture]
  );

  const handleComplete = async (reminder: Reminder) => {
    if (focusTarget?.id === reminder.id) setFocusTarget(null);
    const result = await completeAndAdvance(reminder.id, new Date());
    if (!result) return;

    const { before, next } = result;
    void cancelNativeAlarm(before.id);
    if (next) void scheduleNativeAlarm(next);

    setUndoAction({
      message: `Tamamlandı: ${before.title}`,
      undo: async () => {
        if (next) {
          await deleteReminder(next.id);
          void cancelNativeAlarm(next.id);
        }
        await saveAndSchedule(before);
      },
    });
  };

  const handleConfirmSnooze = async (
    reminder: Reminder,
    newDueAtIso: string,
    reason: SnoozeReason,
    firstMicroStep?: string
  ) => {
    const res = requestSnooze(reminder, {
      newDueAt: newDueAtIso,
      reason,
      firstMicroStep,
      now: new Date(),
    });
    if (!res.ok) {
      await updateReminder(res.reminder);
      return;
    }
    await saveAndSchedule(res.reminder);
    if (focusTarget?.id === reminder.id) setFocusTarget(null);
  };

  const handleArchive = async (reminder: Reminder) => {
    await saveAndSchedule(archiveReminder(reminder));
    if (focusTarget?.id === reminder.id) setFocusTarget(null);
    setUndoAction({
      message: `Arşivlendi: ${reminder.title}`,
      undo: () => saveAndSchedule(reminder),
    });
  };

  const handleSkip = async (reminder: Reminder) => {
    const next = skipOccurrence(reminder, new Date());
    await saveAndSchedule(next);
    if (focusTarget?.id === reminder.id) setFocusTarget(null);
    setUndoAction({
      message:
        next.status === 'archived'
          ? `Seri bitti, arşivlendi: ${reminder.title}`
          : `Atlandı: ${reminder.title}. Sıradaki ${formatNextTime(next.dueAt)}`,
      undo: () => saveAndSchedule(reminder),
    });
  };

  const handleFocusTimer = async (reminder: Reminder, change: typeof startFocus) => {
    const updated = await changeReminder(reminder.id, (r) => change(r, new Date()));
    if (!updated) return;
    await cancelNativeAlarm(updated.id);
    void scheduleNativeAlarm(updated);
  };

  const handleEdit = async (reminder: Reminder, edit: ReminderEdit) => {
    const { note: _note, ...rest } = reminder;
    const edited: Reminder = {
      ...rest,
      title: edit.title,
      priority: edit.priority,
      ...(edit.note ? { note: edit.note } : {}),
    };
    await saveAndSchedule(edit.dueAt ? rescheduleReminder(edited, edit.dueAt) : edited);
  };

  const handleMoveToTomorrow = async (reminder: Reminder) => {
    await saveAndSchedule(deferToTomorrowTriage(reminder, getTomorrowMorningIso(new Date())));
  };

  const handleMoveAllToTomorrow = async (items: Reminder[]) => {
    const tomorrowIso = getTomorrowMorningIso(new Date());
    await Promise.all(
      items.map((item) => saveAndSchedule(deferToTomorrowTriage(item, tomorrowIso)))
    );
    setTriageOpen(false);
    setUndoAction({
      message: `${items.length} görev yarına aktarıldı`,
      undo: async () => {
        await Promise.all(items.map(saveAndSchedule));
      },
    });
  };

  const handleDelete = async (reminder: Reminder) => {
    await deleteReminder(reminder.id);
    setUndoAction({
      message: `Kaldırıldı: ${reminder.title}`,
      undo: () => putReminders([reminder]),
    });
  };

  const handleClear = async (status: 'completed' | 'archived') => {
    const removed = await deleteByStatus(status);
    if (removed.length === 0) return;
    setUndoAction({
      message: `${removed.length} görev kaldırıldı`,
      undo: () => putReminders(removed),
    });
  };

  const handleRestoreCompleted = async (reminder: Reminder) => {
    const { restored, deletedId } = await restoreCompletedReminder(reminder);
    if (deletedId) void cancelNativeAlarm(deletedId);
    void scheduleNativeAlarm(restored);
  };

  const handleRestoreArchived = async (reminder: Reminder) => {
    await saveAndSchedule({
      ...reminder,
      status: 'scheduled',
      escalationLevel: reminder.priority === 'high' ? 2 : 1,
    });
  };

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6 sm:py-14">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
        {/* Minimalist Top Bar */}
        <header className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
              {formatTodayHeader(now)}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-stone-900 dark:text-stone-100">
              Şimdi Ne Yapmalıyım?
            </h1>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTriageOpen(true)}
              title="Gün Sonu Ayıklama (Kısayol: E)"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                showEveningHint
                  ? 'border-orange-600/35 bg-orange-50 text-orange-800 dark:border-orange-500/35 dark:bg-orange-950/30 dark:text-orange-300'
                  : 'border-stone-200 text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Gün Sonu</span>
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              aria-label="Tema değiştir"
              title={`Tema: ${themeMode}`}
              className="rounded-lg border border-stone-200 p-2 text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {themeMode === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Ayarlar"
              className="rounded-lg border border-stone-200 p-2 text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Zero-Friction Single-Line Turkish Capture */}
        <QuickCaptureBar onCapture={handleCapture} />

        <NotificationPrompt />

        {/* Missed Reminders Reconciliation Banner */}
        <MissedBanner
          missedCount={missedCount}
          onOpenTriage={() => setTriageOpen(true)}
        />

        {/* Yapılacak / Yapılan Görevler Sekme Çubuğu */}
        <div
          role="tablist"
          aria-label="Görev görünümleri"
          className="grid grid-cols-2 gap-1 rounded-xl border border-stone-200/90 bg-stone-100/80 p-1 dark:border-stone-800 dark:bg-stone-900/70"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'todo'}
            onClick={() => setActiveTab('todo')}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
              activeTab === 'todo'
                ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            <span>Yapılacak Görevler</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                activeTab === 'todo'
                  ? 'bg-stone-100 text-stone-700 dark:bg-stone-700 dark:text-stone-200'
                  : 'bg-stone-200/70 text-stone-500 dark:bg-stone-800 dark:text-stone-400'
              }`}
            >
              {todoCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'done'}
            onClick={() => setActiveTab('done')}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
              activeTab === 'done'
                ? 'bg-white text-stone-900 shadow-xs dark:bg-stone-800 dark:text-stone-100'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            <span>Yapılan Görevler</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                activeTab === 'done'
                  ? 'bg-stone-100 text-stone-700 dark:bg-stone-700 dark:text-stone-200'
                  : 'bg-stone-200/70 text-stone-500 dark:bg-stone-800 dark:text-stone-400'
              }`}
            >
              {completedReminders.length}
            </span>
          </button>
        </div>

        {activeTab === 'todo' ? (
          /* Primary Focus Surface: Max 5 Active Reminders (Zero-Pileup Focus Cap) */
          <main className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
                Şimdi ve Bugün ({focus.length}/{DEFAULT_FOCUS_CAP})
              </h2>
            </div>

            {focus.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300/80 px-6 py-12 text-center dark:border-stone-800">
                <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                  Şu an zihnini meşgul eden acil bir hatırlatıcı yok.
                </p>
                <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
                  Yeni bir hatırlatıcı eklemek için <kbd className="rounded border border-stone-300 px-1 py-0.5 dark:border-stone-700">/</kbd> veya{' '}
                  <kbd className="rounded border border-stone-300 px-1 py-0.5 dark:border-stone-700">Ctrl+K</kbd> tuşuna bas.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {focus.map((item) => (
                  <ReminderCard
                    key={item.id}
                    reminder={item}
                    now={now}
                    onComplete={handleComplete}
                    onOpenSnooze={setSnoozeTarget}
                    onOpenFocus={setFocusTarget}
                    onEdit={handleEdit}
                    onArchive={handleArchive}
                    onSkip={handleSkip}
                  />
                ))}
              </div>
            )}

            {/* Calm Overflow Drawer (beyond Focus Cap) */}
            {overflow.length > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowOverflow((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                >
                  {showOverflow ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  Odak sınırı dışındaki {overflow.length} hatırlatıcıyı {showOverflow ? 'gizle' : 'göster'}
                </button>

                {showOverflow && (
                  <div className="mt-2.5 space-y-2.5 opacity-85">
                    {overflow.map((item) => (
                      <ReminderCard
                        key={item.id}
                        reminder={item}
                        now={now}
                        onComplete={handleComplete}
                        onOpenSnooze={setSnoozeTarget}
                        onOpenFocus={setFocusTarget}
                        onEdit={handleEdit}
                        onArchive={handleArchive}
                        onSkip={handleSkip}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Upcoming Later Days (quiet collapsible) */}
            {laterDays.length > 0 && (
              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => setShowLaterDays((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                >
                  {showLaterDays ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  Sonraki günler ({laterDays.length})
                </button>

                {showLaterDays && (
                  <div className="mt-2.5 space-y-2.5">
                    {laterDays.map((item) => (
                      <ReminderCard
                        key={item.id}
                        reminder={item}
                        now={now}
                        onComplete={handleComplete}
                        onOpenSnooze={setSnoozeTarget}
                        onOpenFocus={setFocusTarget}
                        onEdit={handleEdit}
                        onArchive={handleArchive}
                        onSkip={handleSkip}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </main>
        ) : (
          /* Yapılan Görevler Yüzeyi */
          <main className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500 dark:text-stone-400">
                Yapılan Görevler ({completedReminders.length})
              </h2>

              {completedReminders.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClear('completed')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:border-orange-600/40 hover:bg-orange-50 hover:text-orange-800 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300 dark:hover:border-orange-500/40 dark:hover:bg-orange-950/30 dark:hover:text-orange-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Tümünü Kaldır</span>
                </button>
              )}
            </div>

            {completedReminders.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300/80 px-6 py-12 text-center dark:border-stone-800">
                <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
                  Henüz tamamlanan görev yok.
                </p>
                <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
                  Yapılacaklar listesinden onayladığın görevler burada listelenir.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {completedReminders.map((item) => {
                  const doneLabel = formatCompletedAt(item.completedAt ?? item.dueAt);
                  return (
                    <article
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-stone-200/80 bg-white/75 px-4 py-3.5 dark:border-stone-800/80 dark:bg-stone-900/50"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-500" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-stone-500 line-through dark:text-stone-400">
                            {item.title}
                          </p>
                          {doneLabel && (
                            <p className="mt-0.5 text-xs text-stone-400 dark:text-stone-500">
                              Tamamlandı: {doneLabel}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRestoreCompleted(item)}
                          title="Yapılacaklara geri al"
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Geri Al</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          title="Kalıcı olarak kaldır"
                          aria-label={`${item.title} görevini kaldır`}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-500 transition-colors hover:border-orange-600/40 hover:bg-orange-50 hover:text-orange-800 dark:border-stone-800 dark:text-stone-400 dark:hover:border-orange-500/40 dark:hover:bg-orange-950/30 dark:hover:text-orange-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Kaldır</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Arşiv: yalnızca burada görünür, geri alınabilir */}
            {archivedReminders.length > 0 && (
              <div className="pt-4">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    aria-expanded={showArchive}
                    onClick={() => setShowArchive((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                  >
                    {showArchive ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    Arşiv ({archivedReminders.length})
                  </button>
                  {showArchive && (
                    <button
                      type="button"
                      onClick={() => void handleClear('archived')}
                      className="text-xs text-stone-500 hover:text-orange-700 dark:text-stone-400 dark:hover:text-orange-300"
                    >
                      Arşivi boşalt
                    </button>
                  )}
                </div>

                {showArchive && (
                  <ul className="mt-2.5 divide-y divide-stone-100 rounded-xl border border-stone-200/80 dark:divide-stone-800 dark:border-stone-800/80">
                    {archivedReminders.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <span className="flex min-w-0 items-center gap-3 text-sm text-stone-500 dark:text-stone-400">
                          <Archive className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{item.title}</span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleRestoreArchived(item)}
                            title="Yapılacaklara geri al"
                            aria-label={`Yapılacaklara geri al: ${item.title}`}
                            className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            title="Kalıcı olarak kaldır"
                            aria-label={`Kalıcı olarak kaldır: ${item.title}`}
                            className="rounded-md p-1.5 text-stone-500 hover:bg-orange-50 hover:text-orange-800 dark:text-stone-400 dark:hover:bg-orange-950/30 dark:hover:text-orange-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </main>
        )}
      </div>

      <UndoToast action={undoAction} onDone={clearUndo} />

      {/* Friction-Based Snooze Dialog */}
      <FrictionSnoozeDialog
        reminder={snoozeTarget}
        onClose={() => setSnoozeTarget(null)}
        onConfirmSnooze={handleConfirmSnooze}
      />

      {/* Level 3 Critical Focus Overlay */}
      <CriticalFocusOverlay
        reminder={focusReminder}
        onComplete={handleComplete}
        onSnooze={(rem) => {
          setFocusTarget(null);
          setSnoozeTarget(rem);
        }}
        onStartFocus={(rem) => void handleFocusTimer(rem, startFocus)}
        onStopFocus={(rem) => void handleFocusTimer(rem, stopFocus)}
        onDismiss={() => setFocusTarget(null)}
      />

      {/* 30-Second Evening Triage Modal */}
      <EveningTriageModal
        open={triageOpen}
        candidates={triageCandidates}
        onClose={() => setTriageOpen(false)}
        onMoveToTomorrow={handleMoveToTomorrow}
        onMoveAllToTomorrow={handleMoveAllToTomorrow}
        onArchive={handleArchive}
        onComplete={handleComplete}
        onSnooze={(rem) => {
          setTriageOpen(false);
          setSnoozeTarget(rem);
        }}
        onSkip={handleSkip}
      />

      {/* Settings & Local-First JSON Export/Import */}
      <SettingsDialog
        open={settingsOpen}
        themeMode={themeMode}
        onThemeChange={setThemeMode}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

export default App;
