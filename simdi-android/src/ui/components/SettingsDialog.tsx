import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Bell, Download, Upload, X } from 'lucide-react';
import { desktopBridge } from '../../desktop/desktopBridge';
import { notificationTransport } from '../../notifications/notificationService';
import { resyncAlarms } from '../../notifications/resyncAlarms';
import { exportRemindersJson, importRemindersJson } from '../../storage/db';
import { saveJsonFile } from '../../storage/saveFile';
import type { ThemeMode } from '../hooks/useTheme';
import { AutoBackupStatus } from './AutoBackupStatus';
import { AutoStartSetting } from './AutoStartSetting';
import { NotificationHealth } from './NotificationHealth';
import { QuickAddSetting } from './QuickAddSetting';

interface SettingsDialogProps {
  open: boolean;
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  onClose: () => void;
}

export function SettingsDialog({
  open,
  themeMode,
  onThemeChange,
  onClose,
}: SettingsDialogProps) {
  const [notifStatus, setNotifStatus] = useState(() => notificationTransport.getPermission());
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    void notificationTransport.refreshPermission().then(setNotifStatus);
  }, [open]);

  const handleRequestNotification = async () => {
    const res = await notificationTransport.requestPermission();
    setNotifStatus(res);
    if (res === 'granted') await resyncAlarms();
  };

  const handleExport = async () => {
    try {
      const name = `simdi-yedek-${new Date().toISOString().slice(0, 10)}.json`;
      const saved = await saveJsonFile(name, await exportRemindersJson());
      setFeedback(saved ? 'JSON yedeği kaydedildi.' : null);
    } catch {
      setFeedback('Yedek kaydedilemedi. Başka bir klasör seçip yeniden dene.');
    }
  };

  const importFrom = async (readText: () => Promise<string | null>) => {
    try {
      const text = await readText();
      if (text === null) return;
      const { imported, skipped } = await importRemindersJson(text);
      await resyncAlarms();
      setFeedback(
        `${imported} hatırlatıcı içe aktarıldı.` +
          (skipped > 0 ? ` ${skipped} bozuk kayıt atlandı.` : '')
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'İçe aktarma başarısız.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    await importFrom(() => file.text());
    input.value = '';
  };

  const handleImportClick = () => {
    const bridge = desktopBridge();
    if (bridge) void importFrom(bridge.pickBackup);
    else fileInputRef.current?.click();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-stone-950/35 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[92vw] max-w-md overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-stone-200 bg-white p-6 shadow-xl focus:outline-none dark:border-stone-800 dark:bg-[#1C1B1A]">
          <Dialog.Description className="sr-only">
            Görünüm, bildirim izni ve yedekleme ayarları
          </Dialog.Description>
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold text-stone-900 dark:text-stone-100">
              Ayarlar ve Yerel Veri
            </Dialog.Title>
            <Dialog.Close
              aria-label="Kapat"
              className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          <div className="mt-5 space-y-5 text-sm">
            {/* Theme */}
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Görünüm
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['system', 'light', 'dark'] as ThemeMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onThemeChange(m)}
                    className={`rounded-lg border py-2 text-xs font-medium transition-colors ${
                      themeMode === m
                        ? 'border-stone-900 bg-stone-900 text-stone-50 dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
                        : 'border-stone-200 text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                    }`}
                  >
                    {m === 'system' ? 'Sistem' : m === 'light' ? 'Açık' : 'Koyu'}
                  </button>
                ))}
              </div>
            </div>

            {/* Notifications */}
            <div className="rounded-xl border border-stone-200 p-3.5 dark:border-stone-800">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-stone-900 dark:text-stone-100">
                    Bildirimler
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Durum:{' '}
                    {notifStatus === 'granted'
                      ? 'İzin verildi'
                      : notifStatus === 'denied'
                        ? 'Engellendi'
                        : notifStatus === 'unsupported'
                          ? 'Desteklenmiyor'
                          : 'Henüz sorulmadı'}
                  </p>
                </div>
                {notifStatus !== 'granted' && notifStatus !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={handleRequestNotification}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-50 dark:bg-stone-100 dark:text-stone-900"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    İzin Ver
                  </button>
                )}
              </div>
              {notifStatus === 'granted' && <NotificationHealth />}
            </div>

            <AutoStartSetting />
            <QuickAddSetting />

            {/* Local-First JSON Backup */}
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Local-First Yedekleme (JSON)
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Tüm veriler yalnızca bu cihazda (IndexedDB) saklanır. Hesap gerekmez.
              </p>
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-200 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Dışa Aktar
                </button>
                <button
                  type="button"
                  onClick={handleImportClick}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-200 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
                >
                  <Upload className="h-3.5 w-3.5" />
                  İçe Aktar
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>
              <AutoBackupStatus />
              {feedback && (
                <p className="mt-2 text-xs text-stone-600 dark:text-stone-400">{feedback}</p>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
