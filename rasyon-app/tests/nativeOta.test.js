import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isNativeApp,
  isNativeAndroidApp,
  isAndroidWebBrowser,
} from '../src/utils/nativePlatform.js';
import {
  DEFAULT_OTA_MANIFEST_URL,
  DEFAULT_ANDROID_APK_URL,
  compareSemver,
  parseOtaManifest,
  getAndroidApkDownloadUrl,
  getOtaManifestUrl,
  getBundledWebVersion,
  checkAndDownloadNativeOtaUpdate,
} from '../src/services/nativeOtaUpdater.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, '..');

describe('Native Platform & Android Web Detection', () => {
  it('web/test ortamında isNativeApp ve isNativeAndroidApp false döner', () => {
    expect(isNativeApp()).toBe(false);
    expect(isNativeAndroidApp()).toBe(false);
  });

  it('isAndroidWebBrowser yalnızca Android mobil tarayıcılarda true döner (masaüstü ve iOS gizli)', () => {
    // Android tarayıcılar -> true
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(true);
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(true);

    // Windows / macOS / Linux masaüstü -> false
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      ),
    ).toBe(false);
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
      ),
    ).toBe(false);
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0',
      ),
    ).toBe(false);

    // iPhone / iPad (iOS) -> false
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(false);
    expect(
      isAndroidWebBrowser(
        'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe(false);
  });
});

describe('Native OTA Güncelleyici & Manifest Doğrulama', () => {
  const VALID_SHA = 'a'.repeat(64);

  it('varsayılan OTA manifest ve GitHub APK URL değerleri doğru', () => {
    expect(DEFAULT_OTA_MANIFEST_URL).toBe('https://rasyometri.com/ota/manifest.json');
    expect(DEFAULT_ANDROID_APK_URL).toBe(
      'https://github.com/Barisozknn/Rasyon-Program/releases/latest/download/RasyoMetri.apk',
    );
    expect(getOtaManifestUrl()).toBe(DEFAULT_OTA_MANIFEST_URL);
    expect(getAndroidApkDownloadUrl()).toBe(DEFAULT_ANDROID_APK_URL);
    expect(getBundledWebVersion()).toBeTruthy();
  });

  it('compareSemver semver sürümlerini doğru karşılaştırır', () => {
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('v1.0.0-abc1234', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
    expect(compareSemver('1.2.0', '1.1.9')).toBe(1);
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('0.9.9', '1.0.0')).toBe(-1);
  });

  it('parseOtaManifest geçerli manifesti kabul eder ve güvensiz/bozuk manifesti reddeder', () => {
    const valid = parseOtaManifest({
      version: '1.0.0-abc1234',
      url: 'https://rasyometri.com/ota/bundle.zip',
      sha256: VALID_SHA.toUpperCase(),
      minNativeVersion: '1.0.0',
      apkDownloadUrl: DEFAULT_ANDROID_APK_URL,
      builtAt: '2026-12-27T12:00:00.000Z',
    });
    expect(valid).toEqual({
      version: '1.0.0-abc1234',
      url: 'https://rasyometri.com/ota/bundle.zip',
      sha256: VALID_SHA,
      minNativeVersion: '1.0.0',
      apkDownloadUrl: DEFAULT_ANDROID_APK_URL,
      builtAt: '2026-12-27T12:00:00.000Z',
    });

    // HTTP (HTTPS değil) -> reddedilir
    expect(
      parseOtaManifest({
        version: '1.0.0-abc1234',
        url: 'http://rasyometri.com/ota/bundle.zip',
        sha256: VALID_SHA,
      }),
    ).toBeNull();

    // Güvenilmeyen host -> reddedilir
    expect(
      parseOtaManifest({
        version: '1.0.0-abc1234',
        url: 'https://evil.example.com/ota/bundle.zip',
        sha256: VALID_SHA,
      }),
    ).toBeNull();

    // Geçersiz SHA-256 -> reddedilir
    expect(
      parseOtaManifest({
        version: '1.0.0-abc1234',
        url: 'https://rasyometri.com/ota/bundle.zip',
        sha256: 'not-a-valid-sha',
      }),
    ).toBeNull();
  });

  it('web ortamında checkAndDownloadNativeOtaUpdate güvenli biçimde skipped döner', async () => {
    const res = await checkAndDownloadNativeOtaUpdate();
    expect(res).toEqual({ status: 'skipped' });
  });
});

describe('Capacitor 9 & Vercel OTA Yapılandırma Bütünlüğü', () => {
  it('package.json ve package-lock.json sürümleri eşleşir (>= 1.1.0) ve build:ota + cap:sync komutları mevcut', () => {
    const pkg = JSON.parse(readFileSync(resolve(APP_ROOT, 'package.json'), 'utf8'));
    const lock = JSON.parse(readFileSync(resolve(APP_ROOT, 'package-lock.json'), 'utf8'));
    expect(compareSemver(pkg.version, '1.1.0')).toBeGreaterThanOrEqual(0);
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages?.['']?.version).toBe(pkg.version);
    expect(pkg.scripts['build:ota']).toContain('generate-ota-bundle.mjs');
    expect(pkg.scripts['cap:sync']).toContain('cap sync android');
  });

  it('capacitor.config.json com.rasyometri.app ve RasyoMetri ile yapılandırılmış', () => {
    const cfg = JSON.parse(readFileSync(resolve(APP_ROOT, 'capacitor.config.json'), 'utf8'));
    expect(cfg.appId).toBe('com.rasyometri.app');
    expect(cfg.appName).toBe('RasyoMetri');
    expect(cfg.webDir).toBe('dist');
    expect(cfg.server?.androidScheme).toBe('https');
    expect(cfg.plugins?.CapacitorUpdater?.autoUpdate).toBe(false);
    expect(cfg.plugins?.CapacitorUpdater?.statsUrl).toBe('');
    expect(cfg.plugins?.CapacitorUpdater?.resetWhenUpdate).toBe(true);
  });

  it('vercel.json build:ota çalıştırır ve /ota/(.*) için CORS + no-cache başlıkları içerir', () => {
    const cfg = JSON.parse(readFileSync(resolve(APP_ROOT, 'vercel.json'), 'utf8'));
    expect(cfg.buildCommand).toBe('npm run build:ota');
    const otaRule = cfg.headers.find((h) => h.source === '/ota/(.*)');
    expect(otaRule).toBeDefined();
    expect(otaRule.headers).toContainEqual({ key: 'Access-Control-Allow-Origin', value: '*' });
    expect(otaRule.headers).toContainEqual({
      key: 'Cache-Control',
      value: 'no-cache, no-store, must-revalidate',
    });
  });

  it('vite.config.js Workbox globIgnores içinde **/ota/** var ve injectRegister kapalı', () => {
    const src = readFileSync(resolve(APP_ROOT, 'vite.config.js'), 'utf8');
    expect(src).toContain('__RASYOMETRI_BUNDLE_VERSION__');
    expect(src).toContain("'**/ota/**'");
    expect(src).toContain('injectRegister: null');
  });

  it('app.js native APK içinde registerSW çağrısını atlar ve eski Workbox önbelleğini temizler', () => {
    const src = readFileSync(resolve(APP_ROOT, 'src/ui/app.js'), 'utf8');
    expect(src).toContain('if (isNativeApp())');
    expect(src).toContain('cleanupNativeServiceWorkerCache()');
    expect(src).toContain('initNativeUpdatePrompt()');
  });

  it('ask-ai Edge Function Capacitor native origin (https://localhost) izinli', () => {
    const src = readFileSync(resolve(APP_ROOT, 'supabase/functions/ask-ai/index.ts'), 'utf8');
    expect(src).toContain('"https://localhost"');
    expect(src).toContain('"capacitor://localhost"');
  });

  it('index.html ve styles.css kaydırma sırasında sabit durum çubuğu lacivert şeridini (status-bar-scrim) içerir', () => {
    const html = readFileSync(resolve(APP_ROOT, 'index.html'), 'utf8');
    const css = readFileSync(resolve(APP_ROOT, 'src/ui/styles.css'), 'utf8');
    expect(html).toContain('class="status-bar-scrim"');
    expect(css).toContain('.status-bar-scrim');
    expect(css).toContain('height: env(safe-area-inset-top, 0px);');
    expect(css).toContain('background: var(--sidebar-bg);');
  });

  it('Android NativeSpeech eklentisi, manifest sorgusu ve mobil klavye alt-bar gizleme kuralları tanımlı', () => {
    const mainAct = readFileSync(
      resolve(APP_ROOT, 'android/app/src/main/java/com/rasyometri/app/MainActivity.java'),
      'utf8',
    );
    const speechPlugin = readFileSync(
      resolve(APP_ROOT, 'android/app/src/main/java/com/rasyometri/app/NativeSpeechPlugin.java'),
      'utf8',
    );
    const manifest = readFileSync(
      resolve(APP_ROOT, 'android/app/src/main/AndroidManifest.xml'),
      'utf8',
    );
    const css = readFileSync(resolve(APP_ROOT, 'src/ui/styles.css'), 'utf8');
    const askAi = readFileSync(resolve(APP_ROOT, 'supabase/functions/ask-ai/index.ts'), 'utf8');

    expect(mainAct).toContain('registerPlugin(NativeSpeechPlugin.class)');
    expect(speechPlugin).toContain('name = "NativeSpeech"');
    expect(manifest).toContain('android.speech.RecognitionService');
    expect(manifest).toContain('android:windowSoftInputMode="adjustResize"');
    expect(css).toContain('body.keyboard-open .bottom-nav');
    expect(askAi).toContain('refund_daily_ai_quota');
  });
});
