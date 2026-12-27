import { isNativeApp } from '../utils/nativePlatform.js';

export const DEFAULT_OTA_MANIFEST_URL =
  'https://rasyometri.com/ota/manifest.json';

export const DEFAULT_ANDROID_APK_URL =
  'https://github.com/Barisozknn/Rasyon-Program/releases/latest/download/RasyoMetri.apk';

const ALLOWED_OTA_HOSTS = new Set(['rasyometri.com', 'www.rasyometri.com']);
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
export const OTA_FETCH_TIMEOUT_MS = 10000;

export function getBundledWebVersion() {
  return typeof __RASYOMETRI_BUNDLE_VERSION__ === 'string' &&
    __RASYOMETRI_BUNDLE_VERSION__.trim().length > 0
    ? __RASYOMETRI_BUNDLE_VERSION__.trim()
    : '1.0.0-dev';
}

export function getAndroidApkDownloadUrl() {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_ANDROID_APK_URL
      ? String(import.meta.env.VITE_ANDROID_APK_URL).trim()
      : '';
  if (configured && /^https:\/\//i.test(configured)) {
    return configured;
  }
  return DEFAULT_ANDROID_APK_URL;
}

export function getOtaManifestUrl() {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_OTA_MANIFEST_URL
      ? String(import.meta.env.VITE_OTA_MANIFEST_URL).trim()
      : '';
  if (configured && /^https:\/\//i.test(configured)) {
    return configured;
  }
  return DEFAULT_OTA_MANIFEST_URL;
}

/**
 * İki semver sürümünü karşılaştırır: a < b -> -1, a === b -> 0, a > b -> 1.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareSemver(a, b) {
  const parse = (raw) => {
    const clean = String(raw || '').trim().replace(/^v/i, '').split('-')[0] || '0.0.0';
    const parts = clean.split('.').map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  };

  const [aMaj, aMin, aPatch] = parse(a);
  const [bMaj, bMin, bPatch] = parse(b);
  if (aMaj !== bMaj) return aMaj > bMaj ? 1 : -1;
  if (aMin !== bMin) return aMin > bMin ? 1 : -1;
  if (aPatch !== bPatch) return aPatch > bPatch ? 1 : -1;
  return 0;
}

function isTrustedHttpsUrl(rawUrl, manifestUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const manifestOriginHost = new URL(manifestUrl).hostname;
    return (
      ALLOWED_OTA_HOSTS.has(parsed.hostname) ||
      parsed.hostname === manifestOriginHost
    );
  } catch {
    return false;
  }
}

function isTrustedApkUrl(rawUrl, manifestUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (isTrustedHttpsUrl(rawUrl, manifestUrl)) return true;
    // GitHub Releases üzerindeki resmi depo APK'sı
    return (
      parsed.hostname === 'github.com' &&
      parsed.pathname.toLowerCase().startsWith('/barisozknn/')
    );
  } catch {
    return false;
  }
}

export function parseOtaManifest(raw, manifestUrl = DEFAULT_OTA_MANIFEST_URL) {
  if (!raw || typeof raw !== 'object') return null;
  const version = typeof raw.version === 'string' ? raw.version.trim() : '';
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  const sha256 = typeof raw.sha256 === 'string' ? raw.sha256.trim() : '';
  const minNativeVersion =
    typeof raw.minNativeVersion === 'string'
      ? raw.minNativeVersion.trim()
      : undefined;
  const rawApkUrl =
    typeof raw.apkDownloadUrl === 'string' ? raw.apkDownloadUrl.trim() : '';
  const apkDownloadUrl =
    rawApkUrl && isTrustedApkUrl(rawApkUrl, manifestUrl)
      ? rawApkUrl
      : undefined;
  const builtAt =
    typeof raw.builtAt === 'string' ? raw.builtAt.trim() : undefined;

  if (!version || version.length > 64) return null;
  if (!isTrustedHttpsUrl(url, manifestUrl)) return null;
  if (!SHA256_HEX_RE.test(sha256)) return null;

  return {
    version,
    url,
    sha256: sha256.toLowerCase(),
    minNativeVersion,
    apkDownloadUrl,
    builtAt,
  };
}

let appReadyNotified = false;
let inFlightCheck = null;

/**
 * Native APK içinde PWA Service Worker (Workbox precache) kaydı varsa temizler;
 * aksi hâlde Workbox eski index.html/JS dosyalarını önbellekten sunarak OTA
 * "Yenile" geçişini ilk yenilemede geciktirir. (IndexedDB ve diğer önbelleklere dokunmaz.)
 */
export async function cleanupNativeServiceWorkerCache() {
  if (!isNativeApp()) return;
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    }
  } catch {
    // Sessizce geç
  }
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('workbox-precache'))
          .map((key) => window.caches.delete(key)),
      );
    }
  } catch {
    // Sessizce geç
  }
}

/**
 * Uygulama açılışında native OTA eklentisine çalışan paketin sağlıklı olduğunu bildirir.
 * Çağrılmazsa plugin 10 sn içinde güvenlik gereği önceki sürüme geri döner.
 */
export async function markNativeAppReady() {
  if (!isNativeApp() || appReadyNotified) return;
  void cleanupNativeServiceWorkerCache();
  try {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    await CapacitorUpdater.notifyAppReady();
    appReadyNotified = true;
  } catch {
    // Sessizce geç
  }
}

export async function getNativeAppVersionInfo() {
  if (!isNativeApp()) return null;
  try {
    const [{ App }, { CapacitorUpdater }] = await Promise.all([
      import('@capacitor/app'),
      import('@capgo/capacitor-updater'),
    ]);
    const [appInfo, currentBundle] = await Promise.all([
      App.getInfo(),
      CapacitorUpdater.current(),
    ]);
    const activeWebVersion =
      currentBundle.bundle.version &&
      currentBundle.bundle.version !== 'builtin'
        ? currentBundle.bundle.version
        : getBundledWebVersion();
    return {
      nativeVersion: appInfo.version || '1.0.0',
      webVersion: activeWebVersion,
    };
  } catch {
    return {
      nativeVersion: '1.0.0',
      webVersion: getBundledWebVersion(),
    };
  }
}

/**
 * Vercel'deki `/ota/manifest.json` dosyasını kontrol eder; yeni web sürümü varsa
 * arka planda indirip doğruladıktan sonra bir sonraki açılışta uygulanmak üzere sıraya alır.
 */
export function checkAndDownloadNativeOtaUpdate() {
  if (!isNativeApp()) {
    return Promise.resolve({ status: 'skipped' });
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.resolve({ status: 'skipped' });
  }
  if (inFlightCheck) {
    return inFlightCheck;
  }

  inFlightCheck = (async () => {
    try {
      await markNativeAppReady();
      const manifestUrl = getOtaManifestUrl();
      const separator = manifestUrl.includes('?') ? '&' : '?';
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller
        ? setTimeout(() => controller.abort(), OTA_FETCH_TIMEOUT_MS)
        : null;
      let response;
      try {
        response = await fetch(`${manifestUrl}${separator}t=${Date.now()}`, {
          cache: 'no-store',
          ...(controller ? { signal: controller.signal } : {}),
        });
      } finally {
        if (timer != null) clearTimeout(timer);
      }
      if (!response.ok) {
        return {
          status: 'error',
          message: `Güncelleme bilgisi alınamadı (HTTP ${response.status}).`,
        };
      }

      const rawJson = await response.json();
      const manifest = parseOtaManifest(rawJson, manifestUrl);
      if (!manifest) {
        return {
          status: 'error',
          message: 'Güncelleme paketi doğrulanamadı.',
        };
      }

      const [{ App }, { CapacitorUpdater }] = await Promise.all([
        import('@capacitor/app'),
        import('@capgo/capacitor-updater'),
      ]);

      const [appInfo, currentInfo] = await Promise.all([
        App.getInfo(),
        CapacitorUpdater.current(),
      ]);

      const nativeVersion = appInfo.version || '1.0.0';
      const runningVersion =
        currentInfo.bundle.version && currentInfo.bundle.version !== 'builtin'
          ? currentInfo.bundle.version
          : getBundledWebVersion();

      if (
        manifest.minNativeVersion &&
        compareSemver(nativeVersion, manifest.minNativeVersion) < 0
      ) {
        return {
          status: 'native-apk-required',
          version: manifest.version,
          minNativeVersion: manifest.minNativeVersion,
          apkDownloadUrl: manifest.apkDownloadUrl ?? getAndroidApkDownloadUrl(),
        };
      }

      if (manifest.version === runningVersion) {
        return { status: 'up-to-date', currentVersion: runningVersion };
      }

      // Kurulu APK sürümü sunucudaki OTA sürümünden yüksekse (Capgo builtinMinimum
      // kilidi sürüm düşürmeyi reddeder) indirme hatası vermek yerine güncel say.
      if (compareSemver(manifest.version, nativeVersion) < 0) {
        return { status: 'up-to-date', currentVersion: runningVersion };
      }

      // Aynı sürüm zaten önceden indirilmiş mi kontrol et
      const listed = await CapacitorUpdater.list();
      const existing = listed.bundles.find(
        (b) => b.version === manifest.version && b.status !== 'error',
      );

      const bundle =
        existing ??
        (await CapacitorUpdater.download({
          url: manifest.url,
          version: manifest.version,
          checksum: manifest.sha256,
        }));

      // Kullanıcı "Sonra" dese bile uygulamayı kapatıp açtığında otomatik uygulansın
      await CapacitorUpdater.next({ id: bundle.id });

      return {
        status: 'ota-ready',
        version: manifest.version,
        bundleId: bundle.id,
        currentVersion: runningVersion,
      };
    } catch (err) {
      return {
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Güncelleme kontrolü sırasında beklenmeyen bir hata oluştu.',
      };
    } finally {
      inFlightCheck = null;
    }
  })();

  return inFlightCheck;
}

export async function applyDownloadedNativeOtaUpdate(bundleId) {
  if (!isNativeApp()) return;
  await cleanupNativeServiceWorkerCache();
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  await CapacitorUpdater.set({ id: bundleId });
}
