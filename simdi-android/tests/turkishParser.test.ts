import { describe, expect, it } from 'vitest';
import { parseTurkishReminder } from '../src/parser/turkishParser';

// Sabit referans zamanı: 19 Aralık 2026 Cumartesi, 10:00 (yerel)
const REF_NOW = new Date(2026, 11, 19, 10, 0, 0, 0);

describe('Türkçe Doğal Dil Tarih/Saat Ayrıştırıcı (18 Senaryo)', () => {
  it('1. "yarın 14:30 hocaya mail at"', () => {
    const res = parseTurkishReminder('yarın 14:30 hocaya mail at', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('hocaya mail at');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(20);
    expect(d.getHours()).toBe(14);
    expect(d.getMinutes()).toBe(30);
    expect(res.confidence).toBe('high');
  });

  it('2. "her pazartesi 09:00 rapor kontrolü"', () => {
    const res = parseTurkishReminder('her pazartesi 09:00 rapor kontrolü', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('rapor kontrolü');
    expect(res.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=MO');
    expect(d.getDay()).toBe(1); // Pazartesi
    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(0);
  });

  it('3. "2 saat sonra su iç"', () => {
    const res = parseTurkishReminder('2 saat sonra su iç', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('su iç');
    expect(d.getHours()).toBe(12);
    expect(d.getMinutes()).toBe(0);
  });

  it('4. "bu akşam 21:00 kod tekrarı"', () => {
    const res = parseTurkishReminder('bu akşam 21:00 kod tekrarı', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('kod tekrarı');
    expect(d.getDate()).toBe(19);
    expect(d.getHours()).toBe(21);
    expect(d.getMinutes()).toBe(0);
  });

  it('5. "yarın öğlen yemek siparişi"', () => {
    const res = parseTurkishReminder('yarın öğlen yemek siparişi', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('yemek siparişi');
    expect(d.getDate()).toBe(20);
    expect(d.getHours()).toBe(12);
    expect(d.getMinutes()).toBe(30);
  });

  it('6. "3 gün sonra 17:00 fatura öde"', () => {
    const res = parseTurkishReminder('3 gün sonra 17:00 fatura öde', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('fatura öde');
    expect(d.getDate()).toBe(22);
    expect(d.getHours()).toBe(17);
    expect(d.getMinutes()).toBe(0);
  });

  it('7. "her hafta cuma 18:30 haftalık yedek"', () => {
    const res = parseTurkishReminder('her hafta cuma 18:30 haftalık yedek', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('haftalık yedek');
    expect(res.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=FR');
    expect(d.getDay()).toBe(5);
    expect(d.getHours()).toBe(18);
    expect(d.getMinutes()).toBe(30);
  });

  it('8. "bu akşam yürüyüş"', () => {
    const res = parseTurkishReminder('bu akşam yürüyüş', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('yürüyüş');
    expect(d.getDate()).toBe(19);
    expect(d.getHours()).toBe(20);
    expect(d.getMinutes()).toBe(0);
  });

  it('9. "25 dk sonra fırını kapat"', () => {
    const res = parseTurkishReminder('25 dk sonra fırını kapat', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('fırını kapat');
    expect(d.getHours()).toBe(10);
    expect(d.getMinutes()).toBe(25);
  });

  it('10. "yarım saat sonra annemi ara"', () => {
    const res = parseTurkishReminder('yarım saat sonra annemi ara', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('annemi ara');
    expect(d.getHours()).toBe(10);
    expect(d.getMinutes()).toBe(30);
  });

  it('11. "her gün 08:00 vitamin al"', () => {
    const res = parseTurkishReminder('her gün 08:00 vitamin al', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('vitamin al');
    expect(res.recurrenceRule).toBe('FREQ=DAILY');
    // 10:00 olduğu için 08:00 yarına sarılmalı
    expect(d.getDate()).toBe(20);
    expect(d.getHours()).toBe(8);
  });

  it('12. "her hafta içi 09:30 günlük kontrol"', () => {
    const res = parseTurkishReminder('her hafta içi 09:30 günlük kontrol', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('günlük kontrol');
    expect(res.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
    // Cumartesi olduğu için sonraki hafta içi Pazartesi (21 Aralık)
    expect(d.getDate()).toBe(21);
    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(30);
  });

  it('13. "2 günde bir 20:00 çiçekleri sula"', () => {
    const res = parseTurkishReminder('2 günde bir 20:00 çiçekleri sula', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('çiçekleri sula');
    expect(res.recurrenceRule).toBe('FREQ=DAILY;INTERVAL=2');
    expect(d.getHours()).toBe(20);
  });

  it('14. "her ayın 15\'i kira öde"', () => {
    const res = parseTurkishReminder("her ayın 15'i kira öde", REF_NOW);
    expect(res.title).toBe('kira öde');
    expect(res.recurrenceRule).toBe('FREQ=MONTHLY;BYMONTHDAY=15');
  });

  it('15. "her ay sonu bütçe özeti"', () => {
    const res = parseTurkishReminder('her ay sonu bütçe özeti', REF_NOW);
    expect(res.title).toBe('bütçe özeti');
    expect(res.recurrenceRule).toBe('FREQ=MONTHLY;BYMONTHDAY=-1');
  });

  it('16. "15.11.2026 10:00 diş hekimi"', () => {
    const res = parseTurkishReminder('15.11.2026 10:00 diş hekimi', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('diş hekimi');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(10); // Kasım (0-indexed)
    expect(d.getDate()).toBe(15);
    expect(d.getHours()).toBe(10);
  });

  it('17. "öbür gün sabah kargo takip"', () => {
    const res = parseTurkishReminder('öbür gün sabah kargo takip', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('kargo takip');
    expect(d.getDate()).toBe(21);
    expect(d.getHours()).toBe(9);
  });

  it('18. "! acil bugün 16:00 sunum provası"', () => {
    const res = parseTurkishReminder('! acil bugün 16:00 sunum provası', REF_NOW);
    const d = new Date(res.dueAt);
    expect(res.title).toBe('sunum provası');
    expect(res.priority).toBe('high');
    expect(res.escalationLevel).toBe(2);
    expect(d.getDate()).toBe(19);
    expect(d.getHours()).toBe(16);
  });
});
