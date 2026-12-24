import { useEffect } from 'react';
import { Undo2 } from 'lucide-react';

export interface UndoAction {
  message: string;
  undo: () => Promise<void>;
}

interface UndoToastProps {
  action: UndoAction | null;
  onDone: () => void;
}

const VISIBLE_MS = 7000;

export function UndoToast({ action, onDone }: UndoToastProps) {
  useEffect(() => {
    if (!action) return;
    const id = window.setTimeout(onDone, VISIBLE_MS);
    return () => window.clearTimeout(id);
  }, [action, onDone]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-6"
    >
      {action && (
        <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-xl bg-stone-900 py-2 pl-4 pr-2 text-sm text-stone-50 shadow-lg dark:bg-stone-100 dark:text-stone-900">
          <span className="truncate">{action.message}</span>
          <button
            type="button"
            onClick={() => {
              void action.undo();
              onDone();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-white/15 dark:hover:bg-black/10"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Geri Al
          </button>
        </div>
      )}
    </div>
  );
}
