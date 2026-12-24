import { FOCUS_MINUTES } from '../state/focusTimer';
import type { Reminder } from '../types/reminder';

/** Sayaç bitişinin metni; Android'de uygulama kapalıyken çalan alarm da bunu kullanır. */
export function describeFocusEnd(reminder: Reminder): { title: string; body: string } {
  return {
    title: `${FOCUS_MINUTES} dakika doldu: ${reminder.title}`,
    body: 'Bittiyse tamamla, istersen 5 dakika daha devam et.',
  };
}
