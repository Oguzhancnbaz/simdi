import { db } from '../storage/db';
import { syncNativeAlarms } from './notificationService';

/** Telefondaki alarmları kayıtlarla eşitler (masaüstünde etkisizdir). */
export async function resyncAlarms(): Promise<void> {
  await syncNativeAlarms(await db.reminders.toArray());
}
