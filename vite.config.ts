import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Use relative base "./" so GitHub Pages subpath (/ibadah-harian/) and root previews both work cleanly
export default defineConfig({
  base: './',
  plugins: [
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'icons/apple-touch-icon.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-maskable-512.png',
        'icons/icon.svg',
        'fonts/AmiriQuran-Regular.woff2'
      ],
      manifest: {
        name: 'Ibadah Harian',
        short_name: 'Ibadah',
        description: 'Senarai semak ibadah harian, zikir 33x, Surah Al-Mulk, Surah Al-Waqiah dan bacaan Al-Quran luar talian.',
        lang: 'ms-MY',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#061b14',
        theme_color: '#061b14',
        icons: [
          {
            src: './icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: './icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: './icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,json}'],
        cleanupOutdatedCaches: true,
        clientsClaim: false,
        skipWaiting: false,
        navigateFallback: 'index.html'
      }
    })
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts']
  }
});
