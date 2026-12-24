# Şimdi — Android Uygulaması (Capacitor)

Bu klasör, **Şimdi** görev hatırlatıcı uygulamasının **Android'e özel, tamamen bağımsız** Capacitor projesidir.

## Android'e Özel Farklar
- **Uygulama Kapalıyken Çevrimdışı Kesin Alarm:** `@capacitor/local-notifications` (`allowWhileIdle: true`) ile Android `AlarmManager` üzerinden çalışır; uygulama tamamen kapalı veya ekran kilitliyken bile internet gerekmeden bildirim verir.
- **Kapalıyken Tekrar Uyarı (`src/notifications/alarmPlan.ts`):** Her görev için 0, 5 ve 15. dakika alarmları baştan kurulur; görev tamamlanınca, ertelenince veya arşivlenince kalanlar silinir.
- **5 Dakika Sayacı:** Bitiş bildirimi de işletim sistemi alarmıdır; uygulama kapansa bile gelir.
- **Alarm ve Pil Denetimi:** Android 14+ temiz kurulumda tam zamanlı alarm izni kapalı gelir ve bildirimler gecikebilir. Uygulama bunu ana ekranda söyler, izin sayfasını açar. Pil kısıtlaması ve test bildirimi Ayarlar'dadır (`DeviceHealthPlugin.java`).
- **Mobil Ekran & Güvenli Alan Uyumu:** Çentik (notch) ve alt gezinme çubuğu için `viewport-fit=cover` ve `safe-area-inset` uyarlamaları eklidir.
- **Sıfır Kayıt Duvarı & Local-First:** Veriler cihaz içi IndexedDB'de saklanır, Ayarlar'dan JSON dışa/içe aktarılabilir. Google bulut yedeği kapalıdır.

## Telefona Kurulabilir `.apk` Üretme Adımları

Bilgisayarınızda **JDK 21** zaten kurulu. `.apk` derlemek için yalnızca **Android Studio** (Android SDK) kurmanız yeterlidir:

1. **Android Studio'yu kurun:** [developer.android.com/studio](https://developer.android.com/studio) (kurulum sırasında Android SDK otomatik iner).
2. **Projeyi Android Studio'da açın:**
   ```powershell
   $env:Path = "C:\Program Files\nodejs;" + $env:Path
   Set-Location simdi-android
   npx.cmd cap open android
   ```
3. Android Studio'da üst menüden **Build → Build Bundle(s) / APK(s) → Build APK(s)** seçeneğine tıklayın (veya USB ile bağlı telefonunuza doğrudan **Run ▶** ile yükleyin).
4. Oluşan `.apk` dosyası şu yolda hazır olur:
   `simdi-android\android\app\build\outputs\apk\debug\app-debug.apk`

### Komut Satırından APK Derleme (Android SDK kurulduktan sonra)
```powershell
Set-Location simdi-android\android
.\gradlew.bat assembleRelease
```

Yayın sürümünde hata ayıklama kapalıdır; `assembleDebug` çıktısını yalnızca geliştirirken kullanın. İkisi de bilgisayarınızın hata ayıklama anahtarıyla imzalanır, bu yüzden birbirinin üstüne kurulabilir.
