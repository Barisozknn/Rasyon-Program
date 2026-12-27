import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function resolveBundleVersion() {
  const fromEnv = process.env.RASYOMETRI_BUNDLE_VERSION?.trim();
  if (fromEnv) return fromEnv;
  const pkg = JSON.parse(
    readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
  );
  const baseVersion = pkg.version || '1.0.0';
  const sha =
    process.env.VERCEL_GIT_COMMIT_SHA?.trim() ||
    process.env.GITHUB_SHA?.trim() ||
    (() => {
      try {
        return execSync('git rev-parse --short HEAD', {
          stdio: ['ignore', 'pipe', 'ignore'],
        })
          .toString()
          .trim();
      } catch {
        return 'local';
      }
    })();
  return `${baseVersion}-${sha.slice(0, 7)}`;
}

export default defineConfig({
  root: '.',
  publicDir: 'public',
  define: {
    __RASYOMETRI_BUNDLE_VERSION__: JSON.stringify(resolveBundleVersion()),
  },
  plugins: [
    // FAZ 15.3 — PWA: çevrimdışı çalışma + mobil install
    VitePWA({
      registerType: 'prompt',          // Yeni sürüm inince kullanıcıya bildirimi tetikler (onNeedRefresh)
      injectRegister: null,            // Kayıt app.js üzerinden yalnız web'de yapılır (native APK'da kapalı)
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'icon-192.png'],
      manifest: {
        name: 'RasyoMetri',
        short_name: 'RasyoMetri',
        description: 'NRC 2001 / NASEM 2021 / CNCPS v6.5 tabanlı süt sığırı rasyon optimizasyonu',
        lang: 'tr',
        dir: 'ltr',
        theme_color: '#0f2747',
        background_color: '#0f2747',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        categories: ['agriculture', 'productivity', 'business'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Tüm uygulama varlıkları precache (modern woff2 fontlar + WASM dahil;
        // 3,5 MB gereksiz eski .ttf/.woff/.eot ikon fontları hariç tutulur)
        globPatterns: ['**/*.{js,css,html,svg,wasm,woff2}'],
        globIgnores: [
          '**/ota/**',
          '**/location-button-*.js',
          '**/tabler-icons-*.ttf',
          '**/tabler-icons-*.woff',
          '**/tabler-icons-*.eot',
        ],
        // PDF/Excel dinamik chunk'ları büyük → precache limitini yükselt
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        navigateFallbackDenylist: [/^\/gizlilik\.html$/, /^\/kullanim-kosullari\.html$/],
        // Fontlar ve dinamik varlıklar ?v=... gibi versiyon query'leri ile çağrıldığında
        // Workbox precache eşleşmesinin bozulmasını engeller (çevrimdışı ikon kaybolması çözümü)
        ignoreURLParametersMatching: [/.*/],
        runtimeCaching: [
          {
            // PDF Türkçe fontu (DejaVu, jsDelivr CDN) — ilk çevrimiçi kullanımdan sonra cache
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'jsdelivr-cdn',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: {
        // SW yalnızca production build'de aktif. Dev'de kapalı: HMR ile SW cache
        // çakışmasını (stale asset sürprizi) önler. PWA bir production özelliğidir;
        // doğrulama `npm run build` + `npm run preview` ile yapılır.
        enabled: false,
        type: 'module',
      },
    }),
  ],
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: 'index.html',
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup/indexeddb.js'],
    coverage: {
      reporter: ['text', 'html'],
      include: ['src/core/**', 'src/solver/**', 'src/data/**'],
    },
  },
  worker: {
    format: 'es',
  },
});
