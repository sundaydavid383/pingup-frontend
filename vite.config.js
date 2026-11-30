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
  build: {
    // The default 500 kB warning fires on the Bible chunks, which are
    // deliberately route-only; raise it so a real regression still shows.
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        /**
         * Split the vendor code the whole app depends on into a few stable
         * chunks. Previously everything landed in one 1.4 MB entry file, so
         * any app change re-downloaded React, the router and socket.io too —
         * and the browser couldn't fetch them in parallel.
         */
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
          if (/node_modules\/react-router/.test(id)) return 'vendor-router';
          if (/node_modules\/(socket\.io-client|engine\.io-client|socket\.io-parser|engine\.io-parser)/.test(id)) return 'vendor-socket';
          if (/node_modules\/@clerk/.test(id)) return 'vendor-clerk';
          if (/node_modules\/(three|@react-three)/.test(id)) return 'vendor-three';
          if (/node_modules\/recharts|node_modules\/d3-/.test(id)) return 'vendor-charts';
          if (/node_modules\/(jspdf|html2canvas)/.test(id)) return 'vendor-pdf';
          if (/node_modules\/framer-motion/.test(id)) return 'vendor-motion';
          if (/node_modules\/moment/.test(id)) return 'vendor-moment';
          if (/node_modules\/(lucide-react|react-icons)/.test(id)) return 'vendor-icons';
          return 'vendor';
        },
      },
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
        /**
         * Everything listed here is route-only: the Bible reader and its
         * search worker, the 3D sphere, PDF export, the admin dashboard and
         * its charts. They used to be precached, so a first visit downloaded
         * 7.5 MB before showing anything — and the old `biblereader-*`
         * pattern never matched the real `BibleReader-*` filename. They are
         * cached the first time they're actually opened instead.
         */
        globIgnores: [
          '**/BibleReader-*.js',
          '**/BibleReader-*.css',
          '**/scriptureSearch.worker-*.js',
          '**/ScriptureAssistant-*.js',
          '**/Spinning3DSphere-*.js',
          '**/exportUserDataPdf-*.js',
          '**/html2canvas*.js',
          '**/vendor-pdf-*.js',
          '**/vendor-charts-*.js',
          '**/vendor-three-*.js',
          '**/Dashboard-*.js',
          '**/index.es-*.js',
          '**/*.mp4',
        ],

        runtimeCaching: [
          {
            // Immutable hashed build assets: serve from cache, fetch once.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/assets\/.*\.(js|css)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'lazy-chunks', expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30 } }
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
