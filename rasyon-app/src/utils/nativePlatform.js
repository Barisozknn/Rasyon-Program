import { Capacitor, registerPlugin } from '@capacitor/core';

let _nativeSpeechPlugin = null;

/**
 * Android APK içinde yerleşik NativeSpeech Capacitor eklentisi mevcutsa döndürür.
 * Web/PWA veya eski APK sürümlerinde `null` döner.
 */
export function getNativeSpeechPlugin() {
  if (!isNativeAndroidApp()) return null;
  try {
    if (!Capacitor.isPluginAvailable('NativeSpeech')) return null;
    if (!_nativeSpeechPlugin) {
      _nativeSpeechPlugin = registerPlugin('NativeSpeech');
    }
    return _nativeSpeechPlugin;
  } catch {
    return null;
  }
}

/**
 * Uygulama şu anda Capacitor native Android/iOS kabuğu içinde mi çalışıyor?
 * Web (Vercel / PWA / tarayıcı) ve Vitest ortamında her zaman `false` döner.
 */
export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroidApp() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/**
 * Yalnızca Android cihazlardaki web tarayıcılarında (Chrome, Samsung Internet vb.) `true` döner.
 * Bilgisayar (Windows/Mac/Linux), iPhone/iPad (iOS) ve kurulu Android APK içinde `false` döner.
 * @param {string} [userAgent]
 */
export function isAndroidWebBrowser(userAgent) {
  if (isNativeApp()) return false;
  const ua =
    typeof userAgent === 'string'
      ? userAgent
      : typeof navigator !== 'undefined'
        ? navigator.userAgent || ''
        : '';
  return /\bAndroid\b/i.test(ua);
}

function sanitizeFileName(rawName) {
  const trimmed = String(rawName || '').trim();
  const safe = trimmed.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
  return safe.length > 0 ? safe : `rasyometri-${Date.now()}`;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Native Android/iOS içinde oluşturulan Blob dosyasını (PDF, Excel, CSV, JSON yedek vb.)
 * önbelleğe yazıp cihazın yerel Paylaş / Kaydet menüsünü (WhatsApp, Dosyalarım, Drive vb.) açar.
 * Web'de `false` döner (standart tarayıcı indirmesi kullanılır).
 * @param {Blob} blob
 * @param {string} fileName
 * @param {string} [dialogTitle]
 * @returns {Promise<boolean>}
 */
export async function saveOrShareBlobNative(
  blob,
  fileName,
  dialogTitle = 'Dosyayı Paylaş veya Kaydet',
) {
  if (!isNativeApp()) return false;
  try {
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const safeName = sanitizeFileName(fileName);
    const base64Data = await blobToBase64(blob);
    const written = await Filesystem.writeFile({
      path: `exports/${safeName}`,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title: safeName,
      files: [written.uri],
      dialogTitle,
    });
    return true;
  } catch (err) {
    // Kullanıcı paylaşım ekranını kapattıysa hata fırlatma
    const message = err instanceof Error ? err.message : String(err);
    if (/cancel/i.test(message)) {
      return true;
    }
    return false;
  }
}

/**
 * Native Android/iOS GPS konumunu yerel izin isteyerek alır.
 * Web'de `null` döner (standart `navigator.geolocation` kullanılır).
 * @param {{ timeout?: number, enableHighAccuracy?: boolean }} [options]
 * @returns {Promise<{ coords: { latitude: number, longitude: number } } | null>}
 */
export async function getNativeCurrentPosition(options = {}) {
  if (!isNativeApp()) return null;
  const { Geolocation } = await import('@capacitor/geolocation');
  const perms = await Geolocation.checkPermissions();
  if (perms.location !== 'granted' && perms.coarseLocation !== 'granted') {
    const requested = await Geolocation.requestPermissions();
    if (requested.location !== 'granted' && requested.coarseLocation !== 'granted') {
      throw new Error('Konum izni reddedildi. Uygulama ayarlarından konum izni verin.');
    }
  }
  return Geolocation.getCurrentPosition({
    enableHighAccuracy: options.enableHighAccuracy ?? true,
    timeout: options.timeout ?? 10000,
  });
}

/**
 * Android sistem durum çubuğu (StatusBar) rengini ve ikon parlaklığını RasyoMetri temasına göre günceller.
 * Mobilde üst başlık her iki temada koyu lacivert (--sidebar-bg) olduğundan ikonlar daima açık (Style.Dark) tutulur.
 * @param {boolean} isDark
 */
export async function syncNativeStatusBar(isDark) {
  if (!isNativeApp()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({
      style: Style.Dark,
    });
    if (isNativeAndroidApp()) {
      await StatusBar.setBackgroundColor({
        color: isDark ? '#0a1322' : '#0f2747',
      });
    }
  } catch {
    // Android 15+ edge-to-edge modunda setBackgroundColor desteklenmeyebilir; sessizce geç
  }
}

/**
 * Android donanım / kaydırma Geri tuşunu yakalar.
 * `onBack` `true` dönerse olay işlenmiş sayılır; `false` dönerse uygulama arka plana alınır.
 * @param {() => boolean} onBack
 * @returns {() => void}
 */
export function registerNativeBackButtonHandler(onBack) {
  if (!isNativeAndroidApp()) return () => {};

  let disposed = false;
  let removeHandle = null;

  void import('@capacitor/app').then(async ({ App }) => {
    if (disposed) return;
    const handle = await App.addListener('backButton', () => {
      const handled = onBack();
      if (!handled) {
        void App.minimizeApp();
      }
    });
    if (disposed) {
      await handle.remove();
    } else {
      removeHandle = () => handle.remove();
    }
  });

  return () => {
    disposed = true;
    if (removeHandle) {
      void removeHandle();
      removeHandle = null;
    }
  };
}
