import type { ParsedCaptureResult } from '../types/reminder';
import { parseTurkishReminder } from './turkishParser';

/** Girişteki bağlantıları nota taşır; içlerindeki sayılar tarih veya saat sanılmasın. */
export function parseCapture(input: string, now: Date): ParsedCaptureResult {
  const links = input.match(/https?:\/\/\S+/giu);
  const text = input.replace(/https?:\/\/\S+/giu, ' ').replace(/\s+/g, ' ').trim();
  if (!links || !text) return parseTurkishReminder(input, now);
  return { ...parseTurkishReminder(text, now), raw: input.trim(), note: links.join('\n') };
}
