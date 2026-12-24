const { app, BrowserWindow, Tray, Menu, nativeTheme, ipcMain, nativeImage, dialog, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { saveDailyBackup, getBackupInfo } = require('./backupStore.cjs');
const { setupQuickAdd } = require('./quickAdd.cjs');

// Windows 10/11 bildirim başlığı için AppUserModelID
app.setAppUserModelId('com.simdi.reminder');

// Windows açılışında başlatılınca pencere göstermeden tepside bekle
const HIDDEN_ARG = '--hidden';
const startHidden = process.argv.includes(HIDDEN_ARG);

let mainWindow = null;
let tray = null;
let isQuitting = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function getIconPath() {
  return path.join(__dirname, '..', 'public', 'icons', 'icon.png');
}

const webPreferences = {
  preload: path.join(__dirname, 'preload.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  backgroundThrottling: false, // Zamanlayıcının arka planda yavaşlamasını engeller
};

function loadPage(window, hash = '') {
  if (!app.isPackaged && process.env.ELECTRON_DEV === '1') window.loadURL(`http://localhost:5173/#${hash}`);
  else window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { hash });
}

// Notlardaki bağlantılar uygulamanın içinde değil, Windows'un varsayılan programında açılır
app.on('web-contents-created', (_event, contents) => {
  // Pencereye sürüklenen dosya veya başka sayfa görevlere erişemesin; yalnızca yeniden yükleme serbest
  contents.on('will-navigate', (event) => {
    if (event.url !== contents.getURL()) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
});

function createWindow() {
  mainWindow = new BrowserWindow({
    show: !startHidden,
    width: 820,
    height: 760,
    minWidth: 440,
    minHeight: 560,
    title: 'Şimdi — Sakin Görev Hatırlatıcı',
    icon: getIconPath(),
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141413' : '#F8F7F4',
    webPreferences,
  });
  loadPage(mainWindow);

  // Pencere kapatıldığında tamamen kapanmak yerine sistem tepsisine küçül
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray(openQuickAdd) {
  const icon = nativeImage.createFromPath(getIconPath()).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Şimdi — Sakin Görev Hatırlatıcı');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Şimdi'yi Aç",
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { label: 'Hızlı ekle', click: openQuickAdd },
    { type: 'separator' },
    {
      label: 'Çıkış',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

ipcMain.on('simdi:show-window', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

// Taşınabilir (portable) exe kendini geçici klasöre açar; kalıcı olan asıl dosyanın yoludur
function getLoginItem() {
  return { path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: [HIDDEN_ARG] };
}

// Durum ayrıca saklanmaz, hep Windows'tan okunur: Görev Yöneticisi'nden kapatılırsa da doğrudur
function readAutoStart() {
  if (process.platform !== 'win32' || !app.isPackaged) return null;
  return app.getLoginItemSettings(getLoginItem()).executableWillLaunchAtLogin;
}

ipcMain.handle('simdi:get-auto-start', () => readAutoStart());
ipcMain.handle('simdi:set-auto-start', (_event, enabled) => {
  if (readAutoStart() !== null) {
    app.setLoginItemSettings({ ...getLoginItem(), openAtLogin: enabled === true });
  }
  return readAutoStart();
});

// Otomatik yedekler uygulama verisinin yanında durur; veriler cihazdan çıkmaz
const getBackupDir = () => path.join(app.getPath('userData'), 'yedekler');
let backupFailed = false;

ipcMain.handle('simdi:save-daily-backup', (_event, json) => {
  try {
    if (typeof json !== 'string') throw new TypeError('Yedek metin olmalı');
    saveDailyBackup(getBackupDir(), json);
    backupFailed = false;
  } catch (err) {
    backupFailed = true;
    console.error('Otomatik yedek alınamadı:', err);
  }
});
ipcMain.handle('simdi:get-backup-info', () => {
  try {
    return { ...getBackupInfo(getBackupDir()), failed: backupFailed };
  } catch {
    return { count: 0, lastBackupAt: null, failed: true };
  }
});
ipcMain.handle('simdi:open-backup-folder', async () => {
  fs.mkdirSync(getBackupDir(), { recursive: true });
  await shell.openPath(getBackupDir());
});
ipcMain.handle('simdi:pick-backup', async () => {
  const dir = getBackupDir();
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Şimdi yedeği seç',
    ...(fs.existsSync(dir) ? { defaultPath: dir } : {}),
    filters: [{ name: 'Şimdi yedeği', extensions: ['json'] }],
    properties: ['openFile'],
  });
  return canceled ? null : fs.promises.readFile(filePaths[0], 'utf8');
});

app.whenReady().then(() => {
  // İkinci kopya kapanırken pencere açıp kapatmasın
  if (!gotLock) return;
  // Kamera, mikrofon, konum vb. hiç gerekmiyor; yalnızca bildirime izin ver
  session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) => allow(permission === 'notifications'));
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => permission === 'notifications');
  createWindow();
  createTray(setupQuickAdd({ getMainWindow: () => mainWindow, loadPage, webPreferences }));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else if (mainWindow) {
      mainWindow.show();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
