import { Component, type ReactNode } from 'react';

/** Beklenmeyen bir hatada boş beyaz ekran yerine açıklama ve yeniden deneme gösterir. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-lg font-semibold">Beklenmeyen bir hata oluştu.</h1>
        <p className="max-w-sm text-sm text-stone-500 dark:text-stone-400">
          Görevlerin bu cihazda kayıtlı. Uygulamayı yeniden yüklemek genellikle sorunu çözer.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-stone-50 dark:bg-stone-100 dark:text-stone-900"
        >
          Yeniden Yükle
        </button>
      </div>
    );
  }
}
