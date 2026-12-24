const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const path = require('path');
const { SHORTCUTS, readSettings, writeSettings } = require('./desktopSettings.cjs');

const WIDTH = 620;
const HEIGHT = 168;
const SAVE_TIMEOUT_MS = 4000;

const getSettingsFile = () => path.join(app.getPath('userData'), 'ayarlar.json');

let quickWindow = null;
let isQuitting = false;
app.on('before-quit', () => {
  isQuitting = true;
});

/** Küçük giriş penceresini imlecin bulunduğu ekranda açar; açıksa gizler. */
function toggleQuickAdd(loadPage, webPreferences) {
  if (quickWindow?.isVisible()) {
    quickWindow.hide();
    return;
  }

  const show = () => {
    const { x, y, width, height } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    quickWindow.setBounds({
      x: Math.round(x + (width - WIDTH) / 2),
      y: Math.round(y + height * 0.22),
      width: WIDTH,
      height: HEIGHT,
    });
    quickWindow.show();
    quickWindow.focus();
  };

  if (quickWindow) {
    show();
    return;
  }

  quickWindow = new BrowserWindow({
    show: false,
    width: WIDTH,
    height: HEIGHT,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    title: 'Şimdi: hızlı ekle',
    webPreferences,
  });
  quickWindow.once('ready-to-show', show);
  quickWindow.on('blur', () => quickWindow.hide());
  quickWindow.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    quickWindow.hide();
  });
  loadPage(quickWindow, 'hizli');
}

/** Ana pencere görevi yazıp yanıtlayana kadar bekler; yanıt gelmezse false. */
let requestId = 0;
function saveInMainWindow(mainWindow, text) {
  if (!mainWindow || typeof text !== 'string') return Promise.resolve(false);
  const id = ++requestId;
  return new Promise((resolve) => {
    const finish = (saved) => {
      clearTimeout(timer);
      ipcMain.removeListener('simdi:quick-add-saved', onSaved);
      resolve(saved);
    };
    const onSaved = (_event, savedId, saved) => {
      if (savedId === id) finish(saved === true);
    };
    const timer = setTimeout(() => finish(false), SAVE_TIMEOUT_MS);
    ipcMain.on('simdi:quick-add-saved', onSaved);
    mainWindow.webContents.send('simdi:quick-add-request', id, text);
  });
}

/** Kısayolu kurar ve pencereyi açan işlevi döndürür (sistem tepsisi menüsü için). */
function setupQuickAdd({ getMainWindow, loadPage, webPreferences }) {
  const open = () => toggleQuickAdd(loadPage, webPreferences);
  let { quickAddShortcut: shortcut } = readSettings(getSettingsFile());

  // Tuşlar başka programdaysa Windows kaydı reddeder; durum Ayarlar'da gösterilir
  const register = () => shortcut !== null && globalShortcut.register(shortcut, open);
  let active = register();
  const getState = () => ({ shortcut, active, options: SHORTCUTS });

  ipcMain.handle('simdi:get-quick-add-shortcut', getState);
  ipcMain.handle('simdi:set-quick-add-shortcut', (_event, wanted) => {
    writeSettings(getSettingsFile(), { quickAddShortcut: wanted });
    if (active) globalShortcut.unregister(shortcut);
    shortcut = wanted;
    active = register();
    return getState();
  });
  ipcMain.handle('simdi:quick-add', (_event, text) => saveInMainWindow(getMainWindow(), text));
  ipcMain.on('simdi:hide-quick-add', () => quickWindow?.hide());
  app.on('will-quit', () => globalShortcut.unregisterAll());

  return open;
}

module.exports = { setupQuickAdd };
