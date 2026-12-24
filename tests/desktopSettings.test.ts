import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const { readSettings, writeSettings, DEFAULT_SHORTCUT } = createRequire(import.meta.url)(
  '../electron/desktopSettings.cjs'
);

describe('Hızlı ekleme kısayolu ayarı', () => {
  let dir: string;
  let file: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'simdi-ayar-'));
    file = path.join(dir, 'ayarlar.json');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('dosya yokken, bozukken veya bilinmeyen değerde varsayılana döner', () => {
    expect(readSettings(file)).toEqual({ quickAddShortcut: DEFAULT_SHORTCUT });
    fs.writeFileSync(file, '{bozuk');
    expect(readSettings(file)).toEqual({ quickAddShortcut: DEFAULT_SHORTCUT });
    fs.writeFileSync(file, '{"quickAddShortcut":"Alt+F4"}');
    expect(readSettings(file)).toEqual({ quickAddShortcut: DEFAULT_SHORTCUT });
  });

  it('seçimi ve kapalı halini hatırlar, geçersizi kaydetmez', () => {
    writeSettings(file, { quickAddShortcut: 'Control+Alt+N' });
    expect(readSettings(file).quickAddShortcut).toBe('Control+Alt+N');
    writeSettings(file, { quickAddShortcut: null });
    expect(readSettings(file).quickAddShortcut).toBeNull();
    expect(() => writeSettings(file, { quickAddShortcut: 'A' })).toThrow();
    expect(readSettings(file).quickAddShortcut).toBeNull();
  });
});
