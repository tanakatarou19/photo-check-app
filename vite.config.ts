import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// LAN内HTTPS用の証明書（mkcertで作成し certs/ に置く。Gitには含めない）
const certDir = path.resolve(import.meta.dirname, 'certs')
const certFile = path.join(certDir, 'dev-cert.pem')
const keyFile = path.join(certDir, 'dev-key.pem')
const https =
  fs.existsSync(certFile) && fs.existsSync(keyFile)
    ? { cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }
    : undefined

// GitHub Pages では https://<アカウント>.github.io/photo-check-app/ で公開される
const base = process.env.GITHUB_PAGES === 'true' ? '/photo-check-app/' : '/'

// https://vite.dev/config/
const pkg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf-8')) as { version: string }

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // アイコンは globPatterns で含めるので二重登録しない
      includeManifestIcons: false,
      manifest: {
        name: '写真確認支援アプリ',
        short_name: '写真確認',
        description: '提出写真の確認を支援するアプリ（端末内で処理）',
        lang: 'ja',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#1f5f8b',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // キャッシュするのはビルド済みのアプリ資材だけ。
        // 提出写真は対象外（実行時キャッシュは設定しない）。
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        runtimeCaching: [],
        // HEIC 変換部品（約2MB）もオフラインで使えるようにアプリ資材として保存する
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      // 開発サーバーではService Workerを動かさない（確認は build + preview で行う）
      devOptions: { enabled: false },
    }),
  ],
  // 同じWi-FiのGalaxyからアクセスできるようにLANへ公開する
  // HEIC 変換部品（libheif-js）は約2MBの単独チャンクになるため警告の基準を上げる
  build: { chunkSizeWarningLimit: 2200 },
  // ONNX Runtime は wasm を自分で読み込むため、開発サーバーの事前変換から外す
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: { host: true, port: 5173, strictPort: true, https },
  preview: { host: true, port: 4173, strictPort: true, https },
})
