import { useEffect, useState } from 'react';
import { syncSystemBars } from '../systemBars';

export type ThemeMode = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'simdi-theme-mode';

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function readThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  const saved = window.localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
  return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
}

export function applyTheme(mode: ThemeMode): void {
  const isDark = resolveDark(mode);
  document.documentElement.classList.toggle('dark', isDark);
  syncSystemBars(isDark);
}

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(readThemeMode);

  useEffect(() => {
    const apply = () => applyTheme(mode);

    apply();
    window.localStorage.setItem(STORAGE_KEY, mode);

    if (mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [mode]);

  const cycleTheme = () => {
    setMode((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'));
  };

  return { mode, setMode, cycleTheme };
}
