import type {
  EscalationLevel,
  Reminder,
  SnoozeReason,
} from '../types/reminder';

export const MICRO_STEP_SNOOZE_THRESHOLD = 2;

/**
 * Tekrarlı bir görevin asıl takvimini döndürür. Yeni alanları olmayan eski kayıtlarda
 * ilk ertelemeden önceki zamana, o da yoksa dueAt'e düşer.
 */
export function getSeriesAnchors(reminder: Reminder): {
  seriesStartAt: string;
  occurrenceAt: string;
} {
  const original = reminder.snoozeHistory[0]?.previousDueAt ?? reminder.dueAt;
  return {
    seriesStartAt: reminder.seriesStartAt ?? original,
    occurrenceAt: reminder.occurrenceAt ?? original,
  };
}

/** Zaman değişirken serinin asıl takvimini korumak için eklenecek alanlar. */
function preserveSeries(reminder: Reminder): Partial<Reminder> {
  return reminder.recurrenceRule ? getSeriesAnchors(reminder) : {};
}

/** Görev ertelenir, taşınır veya biterse 5 dakika sayacı da kapanır. */
export function withoutFocus(reminder: Reminder): Reminder {
  const { focusUntil: _focusUntil, ...rest } = reminder;
  return rest;
}

/** Kullanıcının zamanı bilinçli olarak düzenlemesi: tekrarlı görevde seri de yeni saate taşınır. */
export function rescheduleReminder(reminder: Reminder, newDueAt: string): Reminder {
  return {
    ...withoutFocus(reminder),
    dueAt: newDueAt,
    status: 'scheduled',
    escalationLevel: reminder.priority === 'high' ? 2 : 1,
    ...(reminder.recurrenceRule ? { seriesStartAt: newDueAt, occurrenceAt: newDueAt } : {}),
  };
}

/**
 * Tamamlanan görevi yapılacaklara geri alır. Tamamlanınca oluşan sonraki tekrar henüz
 * dokunulmamışsa silinir; değilse seri orada sürdüğü için geri alınan kopya tekrarsız olur.
 */
export function restoreCompleted(
  done: Reminder,
  others: Reminder[]
): { restored: Reminder; deleteId?: string } {
  const { completedAt: _completedAt, nextOccurrenceId, ...rest } = done;
  const restored: Reminder = {
    ...rest,
    status: 'scheduled',
    escalationLevel: done.priority === 'high' ? 2 : 1,
  };
  if (!done.recurrenceRule) return { restored };

  const next = nextOccurrenceId ? others.find((r) => r.id === nextOccurrenceId) : undefined;
  if (next && next.status === 'scheduled' && next.snoozeCount === 0) {
    return { restored, deleteId: next.id };
  }

  const seriesContinues = others.some(
    (r) =>
      r.id !== done.id &&
      r.title === done.title &&
      r.recurrenceRule === done.recurrenceRule &&
      r.status !== 'completed' &&
      r.status !== 'archived'
  );
  if (seriesContinues) {
    delete restored.recurrenceRule;
    delete restored.seriesStartAt;
    delete restored.occurrenceAt;
  }
  return { restored };
}

export interface SnoozeRequest {
  newDueAt: string;
  reason: SnoozeReason;
  firstMicroStep?: string;
  now?: Date;
}

export type SnoozeResult =
  | {
      ok: true;
      requiresMicroStep: false;
      reminder: Reminder;
    }
  | {
      ok: false;
      requiresMicroStep: true;
      reminder: Reminder;
      message: string;
    };

/**
 * Transitions a reminder to 'notified' and records notification time & escalation level.
 */
export function markAsNotified(
  reminder: Reminder,
  escalationLevel: EscalationLevel,
  now: Date = new Date()
): Reminder {
  if (reminder.status === 'completed' || reminder.status === 'archived') {
    return reminder;
  }

  return {
    ...reminder,
    status: 'notified',
    escalationLevel,
    lastNotifiedAt: now.toISOString(),
  };
}

/**
 * Checks whether snoozing this reminder requires a 5-minute micro-start step first.
 * Rule: After 2 snoozes (snoozeCount >= 2), if no firstMicroStep has been captured yet,
 * the user must define the first 5-minute micro-step before snoozing again.
 */
export function needsMicroStepForSnooze(reminder: Reminder): boolean {
  return (
    reminder.snoozeCount >= MICRO_STEP_SNOOZE_THRESHOLD &&
    (!reminder.firstMicroStep || reminder.firstMicroStep.trim().length === 0)
  );
}

/**
 * Friction-based snooze state transition:
 * - Always requires a realistic newDueAt and a single-tap SnoozeReason.
 * - On the 3rd snooze attempt (when snoozeCount >= 2) without a saved firstMicroStep,
 *   transitions status to 'micro_step_required' and blocks snooze until micro-step is supplied.
 */
export function requestSnooze(
  reminder: Reminder,
  request: SnoozeRequest
): SnoozeResult {
  const now = request.now ?? new Date();
  const trimmedMicroStep = request.firstMicroStep?.trim();

  if (needsMicroStepForSnooze(reminder) && !trimmedMicroStep) {
    return {
      ok: false,
      requiresMicroStep: true,
      reminder: {
        ...reminder,
        status: 'micro_step_required',
      },
      message: 'Bu görevin sadece ilk 5 dakikalık adımı ne?',
    };
  }

  const nextMicroStep = trimmedMicroStep || reminder.firstMicroStep;
  const entry = {
    snoozedAt: now.toISOString(),
    previousDueAt: reminder.dueAt,
    newDueAt: request.newDueAt,
    reason: request.reason,
    ...(trimmedMicroStep ? { microStepAdded: trimmedMicroStep } : {}),
  };

  const updated: Reminder = {
    ...withoutFocus(reminder),
    ...preserveSeries(reminder),
    dueAt: request.newDueAt,
    status: 'snoozed',
    escalationLevel: reminder.priority === 'high' ? 2 : 1,
    snoozeCount: reminder.snoozeCount + 1,
    snoozeHistory: [...reminder.snoozeHistory, entry],
    ...(nextMicroStep ? { firstMicroStep: nextMicroStep } : {}),
  };

  return {
    ok: true,
    requiresMicroStep: false,
    reminder: updated,
  };
}

/**
 * Completes a reminder. If it is recurring, caller can spawn the next occurrence using recurrenceEngine.
 */
export function completeReminder(
  reminder: Reminder,
  now: Date = new Date()
): Reminder {
  return {
    ...withoutFocus(reminder),
    status: 'completed',
    completedAt: now.toISOString(),
  };
}

/**
 * Archives a reminder cleanly (used in Evening Triage or manual dismissal).
 */
export function archiveReminder(reminder: Reminder): Reminder {
  return {
    ...withoutFocus(reminder),
    status: 'archived',
  };
}

/**
 * Reschedules a reminder during Evening Triage to tomorrow morning (or chosen time)
 * without triggering friction-snooze guilt loop.
 */
export function deferToTomorrowTriage(
  reminder: Reminder,
  tomorrowMorningIso: string
): Reminder {
  return {
    ...withoutFocus(reminder),
    ...preserveSeries(reminder),
    dueAt: tomorrowMorningIso,
    status: 'scheduled',
    escalationLevel: reminder.priority === 'high' ? 2 : 1,
  };
}
