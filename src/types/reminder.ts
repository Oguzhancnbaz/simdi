export type ReminderStatus =
  | 'scheduled'
  | 'notified'
  | 'snoozed'
  | 'micro_step_required'
  | 'completed'
  | 'archived';

export type ReminderPriority = 'normal' | 'high';

/**
 * 1 = Yumuşak Hatırlatma
 * 2 = Israrcı Hatırlatma
 * 3 = Kritik / Sabit Odak
 */
export type EscalationLevel = 1 | 2 | 3;

export type SnoozeReason = 'busy' | 'low_energy' | 'waiting_on_other';

export const SNOOZE_REASON_LABELS: Record<SnoozeReason, string> = {
  busy: 'Şu an meşgulüm',
  low_energy: 'Enerjim düşük',
  waiting_on_other: 'Başka bir şeyi bekliyorum',
};

export interface SnoozeHistoryEntry {
  snoozedAt: string;
  previousDueAt: string;
  newDueAt: string;
  reason: SnoozeReason;
  microStepAdded?: string;
}

export interface Reminder {
  id: string;
  title: string;
  firstMicroStep?: string;
  /** Serbest not: telefon, adres, toplantı bağlantısı. */
  note?: string;
  /** ISO 8601 timestamp (UTC or offset-aware) */
  dueAt: string;
  /** IANA timezone identifier, e.g. 'Europe/Istanbul' */
  timezone: string;
  /** Optional RFC 5545 RRULE string (without DTSTART), e.g. 'FREQ=WEEKLY;BYDAY=MO' */
  recurrenceRule?: string;
  priority: ReminderPriority;
  escalationLevel: EscalationLevel;
  snoozeCount: number;
  snoozeHistory: SnoozeHistoryEntry[];
  status: ReminderStatus;
  createdAt: string;
  completedAt?: string;
  lastNotifiedAt?: string;
  /** Tekrarlı görevlerde serinin DTSTART'ı; erteleme bunu değiştirmez. */
  seriesStartAt?: string;
  /** Tekrarlı görevlerde bu tekrarın asıl (ertelenmemiş) zamanı. */
  occurrenceAt?: string;
  /** Tamamlanınca oluşturulan bir sonraki tekrarın kimliği (geri alma için). */
  nextOccurrenceId?: string;
  /** "Sadece 5 dakika" sayacının bitişi; o ana kadar bu görev için uyarı verilmez. */
  focusUntil?: string;
}

export interface HighlightToken {
  text: string;
  kind: 'date' | 'time' | 'recurrence' | 'priority';
  start: number;
  end: number;
}

export interface ParsedCaptureResult {
  raw: string;
  title: string;
  dueAt: string;
  timezone: string;
  recurrenceRule?: string;
  recurrenceLabel?: string;
  /** Girişe yapıştırılan bağlantılar. */
  note?: string;
  priority: ReminderPriority;
  escalationLevel: EscalationLevel;
  highlights: HighlightToken[];
  hasExplicitDateTime: boolean;
  confidence: 'high' | 'medium' | 'fallback';
  /** Yazılan zaman çoktan geçmişse true (önizlemede uyarı gösterilir). */
  isPast: boolean;
}

export interface ExportPayload {
  schemaVersion: 1;
  exportedAt: string;
  app: 'simdi-reminder';
  reminders: Reminder[];
}
