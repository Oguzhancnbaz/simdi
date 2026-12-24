import { AlertCircle } from 'lucide-react';

interface MissedBannerProps {
  missedCount: number;
  onOpenTriage: () => void;
}

export function MissedBanner({ missedCount, onOpenTriage }: MissedBannerProps) {
  if (missedCount <= 0) return null;

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-orange-600/25 bg-orange-50/70 px-4 py-3 text-sm dark:border-orange-500/25 dark:bg-orange-950/20">
      <div className="flex items-center gap-2.5 text-orange-900 dark:text-orange-200">
        <AlertCircle className="h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
        <span>
          Sen yokken zamanı geçen <strong>{missedCount} hatırlatıcı</strong> var.
        </span>
      </div>
      <button
        type="button"
        onClick={onOpenTriage}
        className="shrink-0 rounded-lg bg-orange-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500"
      >
        Hızlı Ayıkla
      </button>
    </div>
  );
}
