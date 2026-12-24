$ErrorActionPreference = "Stop"

# 1. Android Studio ile kurulan SDK yolunu bul
$sdkCandidates = @(
    $env:ANDROID_HOME,
    $env:ANDROID_SDK_ROOT,
    "$env:LOCALAPPDATA\Android\Sdk",
    "C:\Android\Sdk"
) | Where-Object { $_ -and (Test-Path $_) }

$sdk = $sdkCandidates | Select-Object -First 1
if (-not $sdk) {
    Write-Error "Android SDK bulunamadı. Lütfen Android Studio'yu bir kez açıp ilk kurulum (SDK indirme) adımını tamamlayın."
    exit 1
}

Write-Host "Android SDK bulundu: $sdk" -ForegroundColor Green

# 2. local.properties oluştur
$androidDir = Join-Path $PSScriptRoot "android"
$escapedSdk = $sdk.Replace('\', '\\')
Set-Content -Path (Join-Path $androidDir "local.properties") -Value "sdk.dir=$escapedSdk" -Encoding ASCII

# 3. APK derle
Set-Location $androidDir
Write-Host "Simdi-Android.apk derleniyor..." -ForegroundColor Cyan
& .\gradlew.bat assembleRelease

# 4. Hazır APK'yı üst klasöre kopyala ve klasörü aç
$apkSrc = Join-Path $androidDir "app\build\outputs\apk\release\app-release.apk"
$apkDst = Join-Path $PSScriptRoot "Simdi-Android.apk"

if (Test-Path $apkSrc) {
    Copy-Item $apkSrc $apkDst -Force
    Write-Host "`nHAZIR! APK dosyası oluşturuldu: $apkDst" -ForegroundColor Green
    Start-Process explorer.exe "/select,`"$apkDst`""
} else {
    Write-Error "Derleme tamamlandı ancak APK dosyası bulunamadı: $apkSrc"
    exit 1
}
