import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'node:fs'
import path from 'node:path'

const commitSha =
  process.env.COOLIFY_GIT_COMMIT_SHA ??
  process.env.SOURCE_COMMIT ??
  process.env.RAILWAY_GIT_COMMIT_SHA ??
  process.env.GITHUB_SHA ??
  'local'

const APP_VERSION = `${Date.now().toString(36)}-${commitSha.slice(0, 7)}`

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      devOptions: { enabled: false },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        globIgnores: ['**/index.html', '**/version.json'],
      },
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'RestoBar Manager',
        short_name: 'RestoBar Manager',
        description: 'Software de gestión para restaurantes y bares',
        theme_color: '#FF6600',
        background_color: '#111111',
        display: 'standalone',
        orientation: 'any',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
    {
      name: 'app-version-file',
      apply: 'build',
      closeBundle() {
        const outDir = path.resolve(import.meta.dirname, 'dist')
        fs.mkdirSync(outDir, { recursive: true })
        fs.writeFileSync(
          path.join(outDir, 'version.json'),
          JSON.stringify({ version: APP_VERSION }),
        )
      },
    },
    {
      name: 'app-version-inline',
      transformIndexHtml(html) {
        return html.replace('__APP_VERSION_INLINE__', APP_VERSION)
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})