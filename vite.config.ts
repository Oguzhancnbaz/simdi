import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Derlenen sayfa yalnızca kendi dosyalarını yükler ve hiçbir sunucuya bağlanamaz;
 * görevler bir hata veya kötü niyetli paket yüzünden de dışarı gönderilemez.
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
          "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    contentSecurityPolicy,
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'Şimdi — Sakin Görev Hatırlatıcı',
        short_name: 'Şimdi',
        description: 'Ertelemeden ve yığılmadan, yalnızca doğru zamanda hatırlatan yerel öncelikli görev hatırlatıcı.',
        lang: 'tr',
        start_url: './',
        display: 'standalone',
        background_color: '#F8F7F4',
        theme_color: '#1C1917',
        icons: [
          {
            src: 'icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      },
      devOptions: {
        enabled: true,
        type: 'module'
      }
    })
  ]
});
