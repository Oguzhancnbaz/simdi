import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Derlenen sayfa yalnızca kendi dosyalarını yükler ve hiçbir sunucuya bağlanamaz;
 * görevler bir hata veya kötü niyetli paket yüzünden de dışarı gönderilemez.
 *
 * 'unsafe-inline': Capacitor, eski WebView'lerde köprüsünü sayfaya satır içi betikle ekler.
 */
const contentSecurityPolicy: Plugin = {
  name: 'simdi-csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  // Vite 8'in varsayılanı Chrome 111 ister; WebView'i eski kalmış telefonlar da açabilsin
  build: { target: ['es2020', 'chrome87'] },
  base: './',
  plugins: [react(), tailwindcss(), contentSecurityPolicy],
});
