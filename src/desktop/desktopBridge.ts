export interface BackupInfo {
  count: number;
  lastBackupAt: string | null;
  /** Son yedekleme denemesi hata verdi. */
  failed: boolean;
}

export interface QuickAddShortcut {
  /** Seçili tuşlar; null ise kapalı. */
  shortcut: string | null;
  /** Windows kaydı kabul etti mi? Tuşlar başka programdaysa false. */
  active: boolean;
  options: string[];
}

/** electron/preload.cjs tarafından yalnızca masaüstü uygulamasında tanımlanır. */
interface SimdiDesktopBridge {
  isDesktop: boolean;
  showWindow: () => void;
  /** Desteklenmiyorsa (geliştirme modu) null döner. */
  getAutoStart: () => Promise<boolean | null>;
  /** Değişiklikten sonra Windows'tan okunan gerçek durumu döndürür. */
  setAutoStart: (enabled: boolean) => Promise<boolean | null>;
  /** Günde bir yedek yazar; o gün alınmışsa hiçbir şey yapmaz. */
  saveDailyBackup: (json: string) => Promise<void>;
  getBackupInfo: () => Promise<BackupInfo>;
  openBackupFolder: () => Promise<void>;
  /** Dosya seçiciyi yedek klasöründe açar; vazgeçilirse null döner. */
  pickBackup: () => Promise<string | null>;
  getQuickAddShortcut: () => Promise<QuickAddShortcut>;
  setQuickAddShortcut: (shortcut: string | null) => Promise<QuickAddShortcut>;
  /** Hızlı ekleme penceresinden: metni ana pencereye kaydettirir, kaydedildiyse true. */
  quickAdd: (text: string) => Promise<boolean>;
  hideQuickAdd: () => void;
  /** Ana pencerede: hızlı eklemeden gelen metni kaydeder; dönen işlev dinlemeyi bırakır. */
  onQuickAdd: (save: (text: string) => Promise<void>) => () => void;
}

export function desktopBridge(): SimdiDesktopBridge | undefined {
  return (window as Window & { simdiDesktop?: SimdiDesktopBridge }).simdiDesktop;
}
