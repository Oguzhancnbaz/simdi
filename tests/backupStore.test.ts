import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { batteryHint } from '../src/notifications/alarmHealth';

const { KEEP, saveDailyBackup, getBackupInfo } = createRequire(import.meta.url)(
  '../electron/backupStore.cjs'
);

let root: string;
let dir: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'simdi-yedek-'));
  dir = path.join(root, 'yedekler');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('Günlük otomatik yedek', () => {
  it('klasörü kendisi açar ve günde tek dosya yazar, ilkini ezmez', () => {
    expect(getBackupInfo(dir)).toEqual({ count: 0, lastBackupAt: null });
    expect(saveDailyBackup(dir, 'sabah', new Date(2026, 11, 24, 9))).toBe(true);
    expect(saveDailyBackup(dir, 'akşam', new Date(2026, 11, 24, 21))).toBe(false);
    expect(fs.readdirSync(dir)).toEqual(['simdi-otomatik-2026-12-24.json']);
    expect(fs.readFileSync(path.join(dir, 'simdi-otomatik-2026-12-24.json'), 'utf8')).toBe('sabah');
    expect(getBackupInfo(dir).count).toBe(1);
  });

  it('en yeni 14 kopyayı saklar, başka dosyalara dokunmaz', () => {
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'simdi-yedek-2020-01-01.json'), 'elle');
    for (let day = 1; day <= 20; day++) saveDailyBackup(dir, `${day}`, new Date(2026, 11, day, 9));
    const files = fs.readdirSync(dir).sort();
    expect(files.filter((f) => f.startsWith('simdi-otomatik-'))).toHaveLength(KEEP);
    expect(files).toContain('simdi-otomatik-2026-12-07.json');
    expect(files).not.toContain('simdi-otomatik-2026-12-06.json');
    expect(files).toContain('simdi-yedek-2020-01-01.json');
  });
});

describe('Pil ayarı rehberi', () => {
  it('üreticiye göre yönlendirir', () => {
    expect(batteryHint('Xiaomi')).toContain('Otomatik başlatma');
    expect(batteryHint('samsung')).toContain('uyutabilir');
    expect(batteryHint('Google')).toContain('Kısıtlanmamış');
  });
});
