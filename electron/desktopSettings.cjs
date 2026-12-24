const fs = require('fs');

const DEFAULT_SHORTCUT = 'Control+Alt+S';
const SHORTCUTS = [DEFAULT_SHORTCUT, 'Control+Alt+N', 'Control+Shift+Space'];

/** null: kısayol kapalı. */
const isShortcut = (value) => value === null || SHORTCUTS.includes(value);

/** Dosya yoksa veya bozuksa varsayılanlarla devam eder; ayar yüzünden uygulama açılmaz olmasın. */
function readSettings(file) {
  try {
    const { quickAddShortcut } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (isShortcut(quickAddShortcut)) return { quickAddShortcut };
  } catch {
    // varsayılana düş
  }
  return { quickAddShortcut: DEFAULT_SHORTCUT };
}

function writeSettings(file, settings) {
  if (!isShortcut(settings.quickAddShortcut)) throw new TypeError('Bilinmeyen kısayol');
  fs.writeFileSync(file, JSON.stringify(settings, null, 2));
}

module.exports = { DEFAULT_SHORTCUT, SHORTCUTS, readSettings, writeSettings };
