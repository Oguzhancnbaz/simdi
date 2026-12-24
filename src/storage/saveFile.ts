interface NativeWindow {
  Capacitor?: {
    Plugins?: {
      DeviceHealth?: { saveFile(options: { name: string; text: string }): Promise<{ saved: boolean }> };
    };
  };
}

/**
 * JSON dosyasını kaydeder; kullanıcı vazgeçerse false. Android'in WebView'i indirme bağlantılarını
 * sessizce yok saydığı için orada sistemin "Farklı kaydet" ekranı açılır.
 */
export async function saveJsonFile(name: string, text: string): Promise<boolean> {
  const plugin = (window as Window & NativeWindow).Capacitor?.Plugins?.DeviceHealth;
  if (plugin) return (await plugin.saveFile({ name, text })).saved;

  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
