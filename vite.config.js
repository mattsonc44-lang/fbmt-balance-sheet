import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // 'prompt': a new version waits until the user clicks Update in the
      // banner (see src/main.jsx). 'autoUpdate' reloaded open tabs mid-edit.
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'icons/*.png'],
      manifest: {
        name: 'FBMT Agricultural Balance Sheet',
        short_name: 'FBMT Balance Sheet',
        description: 'First Bank of Montana - Agricultural Loan Balance Sheet Tool',
        theme_color: '#6B0E1E',
        background_color: '#f9f5f5',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        // Icons are built from the bank's "F" mark in fbmt-login-logo.jpg.
        // Maskable versions have extra margin so Android's round/squircle
        // crop doesn't cut the mark.
        icons: [
          { src: 'icons/icon-152x152.png', sizes: '152x152', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,ico,png,svg}'],
        navigateFallback: null,
        globIgnores: ['**/index.html'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: { maxEntries: 10, maxAgeSeconds: 31536000 },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ],
  build: {
    // Minified (Vite's default) so phones download far less. 'hidden'
    // source maps are written next to the bundle but not linked from it:
    // browsers don't fetch them, and they can turn a minified error stack
    // trace back into real file/line numbers when debugging.
    sourcemap: 'hidden'
  }
})
