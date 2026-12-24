interface NativeWindow {
  Capacitor?: {
    Plugins?: { DeviceHealth?: { setBarsTheme(options: { dark: boolean }): Promise<void> } };
  };
}

/** Android'de saat/pil yazısını uygulamanın temasına uydurur; web ve masaüstünde etkisizdir. */
export function syncSystemBars(dark: boolean): void {
  const plugin = (window as Window & NativeWindow).Capacitor?.Plugins?.DeviceHealth;
  void plugin?.setBarsTheme({ dark }).catch(() => {});
}
