import { describe, expect, it } from 'vitest';
import { parseTurkishReminder } from '../src/parser/turkishParser';

// 18 Aralık 2026 Cuma, 10:00 (yerel)
const FRIDAY_10 = new Date(2026, 11, 18, 10, 0);

function check(input: string, title: string, when: string, rule?: string, now = FRIDAY_10) {
  const res = parseTurkishReminder(input, now);
  const d = new Date(res.dueAt);
  const p = (n: number) => String(n).padStart(2, '0');
  const local = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  expect({ title: res.title, when: local, rule: res.recurrenceRule }).toEqual({ title, when, rule });
  return res;
}

describe('Ayrıştırıcı: zamanı geçmiş ifadeler ileri sarılır', () => {
  it.each([
    ['her gün su iç', 'su iç', '2026-12-19 09:00', 'FREQ=DAILY'],
    ['her sabah ilaç', 'ilaç', '2026-12-19 09:00', 'FREQ=DAILY'],
    ['her hafta içi 09:30 toplantı', 'toplantı', '2026-12-21 09:30', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'],
    ['her cuma 08:00 rapor', 'rapor', '2026-12-25 08:00', 'FREQ=WEEKLY;BYDAY=FR'],
    ["her ayın 18'i 08:00 kira", 'kira', '2027-01-18 08:00', 'FREQ=MONTHLY;BYMONTHDAY=18'],
    ['2 günde bir 08:00 çiçek sula', 'çiçek sula', '2026-12-19 08:00', 'FREQ=DAILY;INTERVAL=2'],
    ['cuma 08:00 rapor', 'rapor', '2026-12-25 08:00'],
    ['cuma 18:00 maç', 'maç', '2026-12-18 18:00'],
    ['bugün alışveriş', 'alışveriş', '2026-12-18 11:00'],
    ["bugün 8'de arkadaşlar", 'arkadaşlar', '2026-12-18 20:00'],
  ])('%s', (input, title, when, rule?: string) => {
    expect(check(input, title, when, rule).isPast).toBe(false);
  });

  it('kısa ayda "her ayın 31\'i" ayın son gününe düşer', () => {
    check("her ayın 31'i kira", 'kira', '2027-02-28 09:00', 'FREQ=MONTHLY;BYMONTHDAY=31', new Date(2027, 1, 10, 10, 0));
  });

  it('gece geç saatte "bugün" ertesi güne taşmaz', () => {
    check('bugün çöpü at', 'çöpü at', '2026-12-18 23:59', undefined, new Date(2026, 11, 18, 23, 30));
  });

  it('açıkça yazılan geçmiş saat değiştirilmez, işaretlenir', () => {
    expect(check('bugün 08:00 ilaç', 'ilaç', '2026-12-18 08:00').isPast).toBe(true);
  });
});

describe('Ayrıştırıcı: gün bölümü ile saat', () => {
  it.each([
    ['bu akşam 8:30 film', 'film', '2026-12-18 20:30'],
    ['akşam 8 yürüyüş', 'yürüyüş', '2026-12-18 20:00'],
    ['öğlen 1 yemek', 'yemek', '2026-12-18 13:00'],
    ['öğleden sonra 3 görüşme', 'görüşme', '2026-12-18 15:00'],
    ['gece 1 yedek al', 'yedek al', '2026-12-19 01:00'],
    ['gece 12 alarm', 'alarm', '2026-12-19 00:00'],
    ['gece 11 dizi', 'dizi', '2026-12-18 23:00'],
    ['sabah 8 koşu', 'koşu', '2026-12-19 08:00'],
  ])('%s', (input, title, when) => {
    check(input, title, when);
  });

  it('gece yarısından sonra yazılan "gece 3" aynı gecedir', () => {
    check('gece 3 uçak', 'uçak', '2026-12-18 03:00', undefined, new Date(2026, 11, 18, 1, 0));
  });
});

describe('Ayrıştırıcı: yeni tarih ve tekrar ifadeleri', () => {
  it.each([
    ['25 aralık 14:00 diş', 'diş', '2026-12-25 14:00'],
    ['3 Mart kontrol', 'kontrol', '2027-03-03 09:00'],
    ['3 mart 2028 cuma vize', 'vize', '2028-03-03 09:00'],
    ['25/12 hediye', 'hediye', '2026-12-25 09:00'],
    ['25.12 hediye', 'hediye', '2026-12-25 09:00'],
    ['haftaya salı 10:00 toplantı', 'toplantı', '2026-12-22 10:00'],
    ['haftaya cuma sınav', 'sınav', '2026-12-25 09:00'],
    ['haftaya fatura', 'fatura', '2026-12-25 09:00'],
    ['önümüzdeki cuma sunum', 'sunum', '2026-12-25 09:00'],
    ['hafta sonu temizlik', 'temizlik', '2026-12-19 09:00'],
    ['cuma günü 18:00 maç', 'maç', '2026-12-18 18:00'],
    ['bir saat sonra çay', 'çay', '2026-12-18 11:00'],
    ['1 saat 30 dk sonra çay', 'çay', '2026-12-18 11:30'],
    ['bir buçuk saat sonra çay', 'çay', '2026-12-18 11:30'],
    ['3 ay sonra lastik', 'lastik', '2027-03-18 09:00'],
    ['iki hafta sonra kontrol', 'kontrol', '2027-01-01 09:00'],
    ['her salı ve perşembe 19:00 spor', 'spor', '2026-12-22 19:00', 'FREQ=WEEKLY;BYDAY=TU,TH'],
    ['her iki haftada bir 12:00 berber', 'berber', '2026-12-18 12:00', 'FREQ=WEEKLY;INTERVAL=2'],
    ['ayda bir kitap al', 'kitap al', '2027-01-18 09:00', 'FREQ=MONTHLY'],
  ])('%s', (input, title, when, rule?: string) => {
    check(input, title, when, rule);
  });
});

describe('Ayrıştırıcı: başlıktaki sayılar saat sanılmaz', () => {
  it.each([
    ['yarın 14:00 2 saat ders çalış', '2 saat ders çalış', '2026-12-19 14:00'],
    ['her gün 2 litre su iç', '2 litre su iç', '2026-12-19 09:00', 'FREQ=DAILY'],
    ['her gün 10 sayfa oku', '10 sayfa oku', '2026-12-19 09:00', 'FREQ=DAILY'],
    ['yarın 3 yumurta al', '3 yumurta al', '2026-12-19 09:00'],
    ['yarın 16 toplantı', 'toplantı', '2026-12-19 16:00'],
    ['yarın 12.50 tl öde', '12.50 tl öde', '2026-12-19 09:00'],
    ['5 dk su iç', 'su iç', '2026-12-18 10:05'],
    ['31.02.2027 rapor', '31.02.2027 rapor', '2026-12-18 11:00'],
  ])('%s', (input, title, when, rule?: string) => {
    check(input, title, when, rule);
  });
});
