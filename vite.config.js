import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

// Backend API and images. Real-time data (notifications, chat, calls,
// settings, admin) is never served from cache — a stale cached response is
// exactly what made the notification UI disagree with reality.
const API_URL_PATTERN = ({ url }) =>
  url.origin === 'https://pingup-zwit.onrender.com' &&
  url.pathname.startsWith('/api/') &&
  !/^\/api\/(notifications|chat|messages|calls|settings|admin|subscribe|auth)/.test(url.pathname);
const IMAGE_URL_PATTERN = /^https:\/\/pingup-zwit\.onrender\.com\/images\/.*$/;

export default defineConfig(({ mode }) => ({
  // Production builds drop console.log/info/debug (they printed user data to
  // the browser console). console.warn/error are kept for real problems.
  esbuild: mode === 'production' ? { pure: ['console.log', 'console.info', 'console.debug'] } : {},
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 'prompt' — a new deploy NEVER reloads open tabs by itself. The new
      // service worker waits; src/utils/registerServiceWorker.js shows an
      // "Update available" toast and only reloads when the user taps it.
      registerType: 'prompt',
      injectRegister: false,
      // Enabled in `vite dev` so push notifications can be tested locally.
      // Safe now that registerType is 'prompt': a regenerated dev SW shows the
      // "new version" toast instead of reloading the page.
      // (Output goes to dev-dist/, which is git-ignored.)
      devOptions: { enabled: true, type: 'classic' },

      includeAssets: [
        'icons/icon-192.png',
        'icons/icon-512.png',
        'favicon.ico',
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'icons/badge-96.png',
        'sitemap.xml',       // <-- Add this
        'robots.txt'
      ],

      // The single app manifest (installing to the Home Screen / Start menu is
      // what enables notifications on iPhone and iPad).
      manifest: {
        id: '/',
        name: 'SpringsCircle',
        short_name: 'SpringsCircle',
        description: 'Connect, grow spiritually, and walk daily in faith',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        background_color: '#ffffff',
        theme_color: '#2f5bd8',
        categories: ['social', 'lifestyle'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          // The logo sits well inside the safe zone, so it also works as a
          // maskable icon (Android shapes it into a circle/squircle).
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },

      workbox: {
        // Push / notification-click handlers live in public/push-sw.js
        importScripts: ['/push-sw.js'],
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/push-sw\.js$/, /^\/sitemap\.xml$/, /^\/robots\.txt$/],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024, // 10 MB
        // Large route-only chunks are cached the first time they're used
        // instead of being downloaded by every visitor at install time.
        globIgnores: ['**/biblereader-*.js', '**/Spinning3DSphere-*.js', '**/*.mp4'],

        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/assets\/(biblereader|Spinning3DSphere)-.*\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'lazy-chunks', expiration: { maxEntries: 10 } }
          },
         // SPA pages
          {
            urlPattern: ({ request, url }) => {
              // Only intercept navigation requests that are NOT static assets like sitemaps or robots
              return request.mode === 'navigate' &&
                    !url.pathname.endsWith('.xml') &&
                    !url.pathname.endsWith('.txt');
            },
            handler: 'NetworkFirst',
            options: { cacheName: 'pages', networkTimeoutSeconds: 5 }
          },
          // API responses
          {
            urlPattern: API_URL_PATTERN,
            handler: 'NetworkFirst',
            options: { cacheName: 'api-cache', networkTimeoutSeconds: 5 }
          },
          // Images
          {
            urlPattern: IMAGE_URL_PATTERN,
            handler: 'CacheFirst',
            options: { cacheName: 'image-cache' }
          }
        ]
      }
    })
  ]
}));
