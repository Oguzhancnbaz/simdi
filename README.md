# Şimdi — Sakin, Yerel Öncelikli Görev Hatırlatıcı

**Şimdi**, klasik yapılacaklar listesi ve proje yönetimi kalabalığından ayrışan; yalnızca bir görevi doğru zamanda, ertelemeden ve suçluluk/yığılma hissi yaşamadan tamamlamaya odaklanan **local-first PWA** görev hatırlatıcısıdır.

## 5 Çekirdek Mekanizma

1. **Sürtünmeli Erteleme (`src/state/stateMachine.ts`, `FrictionSnoozeDialog`):** Tek tıkla sonsuz erteleme yoktur. Erteleme için gerçekçi yeni zaman ve tek dokunuşluk bir neden (*"Şu an meşgulüm"*, *"Enerjim düşük"*, *"Başka bir şeyi bekliyorum"*) zorunludur. Aynı görev 2 kez ertelendiğinde (`snoozeCount >= 2`), bir sonraki ertelemeden önce *"Bu görevin sadece ilk 5 dakikalık adımı ne?"* sorusu zorunlu açılır.
2. **Türkçe Öncelikli Doğal Dil ile Anında Giriş (`src/parser/turkishParser.ts`):** `Ctrl+K` veya `/` ile tek satırda form doldurmadan görev ekleme (`"yarın 14:30 hocaya mail at"`, `"her pazartesi 09:00 rapor kontrolü"`, `"2 saat sonra su iç"`, `"bu akşam 21:00 kod tekrarı"`, `"! acil bugün 16:00 sunum"`). Ayrıca `"25 aralık 14:00"`, `"haftaya salı"`, `"her salı ve perşembe"`, `"bir buçuk saat sonra"`, `"akşam 8"` ve `"gece 1"` gibi ifadeleri anlar. Çözülen tarih, tekrar ve öncelik yazarken önizlenir; geçmiş bir zaman yazılırsa uyarı çıkar.
3. **Kademeli Eskalasyon (`src/scheduler/deterministicScheduler.ts`, `CriticalFocusOverlay`):**
   - **Seviye 1 (Yumuşak):** Normal bildirim.
   - **Seviye 2 (Israrcı):** 5 dakika yanıt verilmediğinde belirgin yeniden hatırlatma.
   - **Seviye 3 (Kritik / Sabit Odak):** Yüksek öncelikli görevde zamanından 2 dakika önce, diğerlerinde 15 dakika gecikince dikkat dağıtmaz tam ekran geri sayımlı odak görünümü.
4. **Sıfır Yığılma & Gün Sonu Ayıklama (`EveningTriageModal`):** Ana ekranda *"Şimdi ve Bugün"* görünümünde en fazla 5 odak görevi gösterilir. Kısayol `E` veya üst çubuktan açılan 30 saniyelik Gün Sonu Ayıklama ile kalan görevler tek hamlede yarına aktarılır, ertelenir veya arşivlenir. Tamamlama, arşivleme ve silme "Geri Al" ile döndürülebilir; arşiv *Yapılan Görevler* sekmesinin altındadır.
5. **Local-First & Sıfır Kayıt Duvarı (`src/storage/db.ts`):** Giriş duvarı olmadan anında açılır; tüm veriler tarayıcıda **Dexie.js (IndexedDB)** üzerinde saklanır ve Ayarlar menüsünden JSON olarak dışa/içe aktarılır. Windows uygulaması ayrıca her gün otomatik yedek alır.

## Günlük Kullanım

- **Her yerden hızlı ekle (Windows, `electron/quickAdd.cjs`):** Başka bir programdayken `Ctrl+Alt+S` küçük giriş penceresini açar; Enter ekler, Esc kapatır. Tuşlar Ayarlar'dan değiştirilir veya kapatılır, seçim `%APPDATA%\simdi-reminder\ayarlar.json` dosyasında durur. Tepsi menüsündeki **Hızlı ekle** de aynı pencereyi açar.
- **Bu seferlik atla:** Tekrarlı görevi tamamlandı saymadan sıradaki tekrara geçirir; geri alınabilir.
- **Not:** Görevi düzenlerken eklenir; bağlantı, e-posta ve telefonlar dokunulabilir. Girişe yapıştırılan bağlantı kendiliğinden nota taşınır.
- **Sadece 5 dakika (`src/state/focusTimer.ts`):** Odak ekranındaki sayaç. Sürerken o görev için uyarı gelmez, bitince bildirim gelir; yanıt verilmezse 5 ve 15. dakika uyarıları sayacın bitişinden sayılır.

---

## Windows PowerShell Kurulum ve Çalıştırma

> **Ön Koşul:** Node.js **22.12+** veya **24 LTS** gereklidir. Sisteminizde Node.js kurulu değilse PowerShell'de şu komutla kurabilirsiniz:
> ```powershell
> winget install OpenJS.NodeJS.LTS
> ```
> Kurulum sonrası PowerShell penceresini yeniden açın.

### Tek Komutla Kurulum, Test ve Çalıştırma (PowerShell)

```powershell
npm install; npm test; npm run dev
```

### Doğrulama Komutları

```powershell
# 1. Tüm birim testlerini çalıştır
npm test

# 2. TypeScript tip kontrolü
npm run typecheck

# 3. Üretim PWA derlemesi
npm run build
```

---

## Klasör Yapısı

```text
src/
├── types/reminder.ts                    # Veri şeması ve durum tipleri
├── state/stateMachine.ts                # Durum makinesi + sürtünmeli erteleme kuralları
├── parser/turkishParser.ts              # İki aşamalı Türkçe doğal dil ayrıştırıcı
├── recurrence/recurrenceEngine.ts       # RFC 5545 / RFC 7529 (rrule-temporal) motoru
├── scheduler/deterministicScheduler.ts  # Zamanlayıcı, eskalasyon ve missed reconciliation
├── notifications/notificationService.ts # NotificationTransport soyutlaması
├── storage/db.ts                        # Dexie.js IndexedDB işlemleri
├── storage/backup.ts                    # Yedek dosyası doğrulama ve onarma
├── storage/saveFile.ts                  # Yedeği dosyaya kaydetme (web, Windows, Android)
├── sw.ts                                # Özel TypeScript Service Worker
└── ui/                                  # Minimalist React bileşenleri ve tema hook'u
tests/
├── turkishParser.test.ts                # 18 Türkçe NLP senaryosu
├── turkishParserEdgeCases.test.ts       # Geçmiş zaman, gün bölümü, yeni ifadeler
├── reliability.test.ts                  # Eskalasyon, tekrar takvimi, geri alma, yedek
├── backupStore.test.ts                  # Günlük otomatik yedek
├── dailyUse.test.ts                     # Atlama, not, 5 dakika sayacı
├── desktopSettings.test.ts              # Hızlı ekleme kısayolu ayarı
├── stateMachine.test.ts                 # Durum makinesi & snoozeCount === 2 testi
└── recurrenceAndScheduler.test.ts       # 29 Şubat artık yıl, kısa ay, zamanlayıcı testleri
```

## Masaüstü ve Android Sürümleri

- `npm run desktop:build` Windows uygulamasını `release-v3/win-unpacked/Simdi.exe` olarak derler (önce uygulamayı tepsiden kapatın).
- `simdi-android/src`, bu klasördeki `src` ile aynıdır; yalnızca `notifications/notificationService.ts` ve `index.css` farklıdır, `notifications/alarmPlan.ts` yalnızca oradadır, `sw.ts` ise orada yoktur. Diğer dosyalarda yapılan değişiklik oraya da kopyalanmalıdır.

Ayarlar'daki **Windows ile başlat** (varsayılan: kapalı) uygulamayı oturum açılışında `--hidden` ile, pencere göstermeden sistem tepsisinde başlatır. Uygulama klasörü taşınırsa seçeneğin yeniden açılması gerekir.

**Otomatik yedek (`electron/backupStore.cjs`):** Windows uygulaması günün ilk açılışında `%APPDATA%\simdi-reminder\yedekler` klasörüne bir JSON yazar ve son 14 kopyayı saklar. Liste boşken yedek alınmaz. Geri yüklemek için Ayarlar → İçe Aktar bu klasörde açılır. Yedekler aynı diskte durur; bilgisayar arızasına karşı arada bir Dışa Aktar ile başka yere de kopyalayın.

## Gizlilik ve Güvenlik

- Hesap, sunucu ve izleme yoktur. Derlenen sayfanın içerik güvenlik politikası (`vite.config.ts`) dışarıya bağlantıyı engeller; görevler yalnızca kullanıcı dışa aktarırsa cihazdan çıkar.
- Windows uygulaması başka sayfaya geçmez, kamera/mikrofon/konum izinlerini reddeder, notlardaki bağlantıları varsayılan programda açar.
- Android'de Google bulut yedeği kapalıdır (`allowBackup="false"`). Telefonu silmeden önce Ayarlar → Dışa Aktar ile yedek alın.
- Yedek dosyaları şifresiz JSON'dur; paylaşırken dikkat edin.

## Gelecekte Native Mobil Sürüme (iOS / Android) Geçiş

Tarayıcı PWA'larında uygulama tamamen kapalıyken sunucusuz kesin zamanlı arka plan bildirimi platform kısıtlarına tabidir. Uygulama bu geçişe hazır tasarlanmıştır:

1. **Capacitor Entegrasyonu:** Vite üretim çıktısı (`dist/`) doğrudan `@capacitor/core` ile sarılabilir.
2. **Yerel Bildirim Değişimi:** `src/notifications/notificationService.ts` içindeki `NotificationTransport` arayüzünü `@capacitor/local-notifications` ile uygulayan yeni bir adaptör yazıldığında, Android `AlarmManager` ve iOS `UNUserNotificationCenter` üzerinden **%100 çevrimdışı ve uygulama kapalıyken** yerel alarmlar çalışır — zamanlayıcı, ayrıştırıcı ve arayüz kodunda değişiklik gerekmez.
3. **Opsiyonel Web Push:** Saf web tarafında sekme kapalıyken bildirim istenirse `src/sw.ts` içindeki hazır `push` dinleyicisi anonim VAPID (`web-push`) cron işçisine bağlanabilir.
