const fs = require('fs');
const path = require('path');

/** Kaç günlük otomatik yedek saklanır. */
const KEEP = 14;
const PATTERN = /^simdi-otomatik-\d{4}-\d{2}-\d{2}\.json$/;

function listBackups(dir) {
  try {
    return fs.readdirSync(dir).filter((name) => PATTERN.test(name)).sort();
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

function fileNameFor(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `simdi-otomatik-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

/**
 * Günün ilk yedeğini yazar; o gün zaten alındıysa dokunmaz. Böylece gün içinde bozulan veri
 * sağlam yedeğin üzerine yazılmaz. Yalnızca kendi dosyalarını (PATTERN) temizler.
 */
function saveDailyBackup(dir, json, now = new Date()) {
  const target = path.join(dir, fileNameFor(now));
  if (fs.existsSync(target)) return false;
  fs.mkdirSync(dir, { recursive: true });
  // Yarıda kesilirse eksik dosya "yedek" sanılmasın: önce geçici ada yaz, sonra adlandır
  const temp = `${target}.tmp`;
  fs.writeFileSync(temp, json, 'utf8');
  fs.renameSync(temp, target);
  for (const old of listBackups(dir).slice(0, -KEEP)) fs.unlinkSync(path.join(dir, old));
  return true;
}

function getBackupInfo(dir) {
  const names = listBackups(dir);
  const latest = names[names.length - 1];
  return {
    count: names.length,
    lastBackupAt: latest ? fs.statSync(path.join(dir, latest)).mtime.toISOString() : null,
  };
}

module.exports = { KEEP, saveDailyBackup, getBackupInfo };
