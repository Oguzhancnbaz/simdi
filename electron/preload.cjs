const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('simdiDesktop', {
  isDesktop: true,
  showWindow: () => ipcRenderer.send('simdi:show-window'),
  getAutoStart: () => ipcRenderer.invoke('simdi:get-auto-start'),
  setAutoStart: (enabled) => ipcRenderer.invoke('simdi:set-auto-start', enabled),
  saveDailyBackup: (json) => ipcRenderer.invoke('simdi:save-daily-backup', json),
  getBackupInfo: () => ipcRenderer.invoke('simdi:get-backup-info'),
  openBackupFolder: () => ipcRenderer.invoke('simdi:open-backup-folder'),
  pickBackup: () => ipcRenderer.invoke('simdi:pick-backup'),
  getQuickAddShortcut: () => ipcRenderer.invoke('simdi:get-quick-add-shortcut'),
  setQuickAddShortcut: (shortcut) => ipcRenderer.invoke('simdi:set-quick-add-shortcut', shortcut),
  quickAdd: (text) => ipcRenderer.invoke('simdi:quick-add', text),
  hideQuickAdd: () => ipcRenderer.send('simdi:hide-quick-add'),
  onQuickAdd: (save) => {
    const listener = async (_event, id, text) => {
      const saved = await save(text).then(() => true, () => false);
      ipcRenderer.send('simdi:quick-add-saved', id, saved);
    };
    ipcRenderer.on('simdi:quick-add-request', listener);
    return () => ipcRenderer.removeListener('simdi:quick-add-request', listener);
  },
});
