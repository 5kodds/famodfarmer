import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Served from a sub-path on GitHub Pages (/famodfarmer/); '/' everywhere else.
const base = process.env.BASE_PATH ?? '/';
// CAPACITOR=1 builds the copy that goes inside the Android and iOS apps: no service worker there,
// because the app already ships its files on the phone.
const forApp = process.env.CAPACITOR === '1';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      disable: forApp,
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'FamodFarmer',
        short_name: 'FamodFarmer',
        description: 'Farm records that talk back.',
        lang: 'en-NG',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f3f2ee',
        theme_color: '#1f6b3a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        // The whole app shell is cached, so the dashboard opens with no signal.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Phones download a font subset only when a page needs it; don't pre-cache scripts we don't use.
        // og-card.png is only for link previews on X and elsewhere: farm phones never need it offline.
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,vietnamese}-*.woff2', '**/og-card.png'],
        navigateFallback: `${base}index.html`,
        // Public web pages (pricing, privacy) are plain HTML: open them, not the app shell.
        navigateFallbackDenylist: [/\/pricing\/?$/, /\/privacy\.html$/]
      }
    })
  ],
  test: {
    include: ['tests/**/*.test.ts']
  }
});
