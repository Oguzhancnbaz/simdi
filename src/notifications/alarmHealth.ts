/** Hatırlatmaların zamanında gelmesini etkileyen telefon ayarları (yalnızca Android). */
export interface AlarmHealth {
  /** Kapalıysa Android bildirimleri dakikalarca geciktirebilir. */
  exactAlarms: boolean;
  /** Uygulama pil kısıtlamasından muaf mı? Okunamadıysa null. */
  batteryUnrestricted: boolean | null;
  manufacturer: string;
}

/** scheduled: birkaç saniye sonrasına kuruldu (Android), sent: hemen gösterildi. */
export type TestNotificationResult = 'sent' | 'scheduled' | 'failed';

/** Üreticiye göre "uygulama ayarları" sayfasında ne yapılacağını anlatır. */
export function batteryHint(manufacturer: string): string {
  const brand = manufacturer.toLowerCase();
  if (/xiaomi|redmi|poco/.test(brand)) {
    return '"Otomatik başlatma"yı aç, "Pil tasarrufu"nu "Kısıtlama yok" yap.';
  }
  if (brand.includes('samsung')) {
    return '"Pil" bölümünde "Kısıtlanmamış"ı seç. Yoksa telefon, birkaç gün açmadığın uygulamayı uyutabilir.';
  }
  return '"Pil" bölümünde "Kısıtlanmamış" ya da "Optimize etme" seçeneğini seç.';
}
