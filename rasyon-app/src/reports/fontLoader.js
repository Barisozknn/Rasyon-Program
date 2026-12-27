/**
 * PDF için Türkçe font yükleyici
 * DejaVu Sans TTF — Extended Latin (ş, ğ, ı, ü, ö, ç) desteği vardır.
 * CDN'den bir kez çekilir; sonraki çağrılarda bellekten döner.
 * Fetch başarısız olursa '' döner → pdfExport.js ASCII translit fallback kullanır.
 */

let _cache = null;
let _promise = null;
let _cacheBold = null;
let _promiseBold = null;

export const FONT_FETCH_TIMEOUT_MS = 5000;

const CDN_URL =
  'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf';
const CDN_URL_BOLD =
  'https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf';

async function fetchFontBase64(url, timeoutMs = FONT_FETCH_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer = null;
  if (controller && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
    if (typeof timer?.unref === 'function') timer.unref();
  }
  try {
    const res = await fetch(url, {
      cache: 'force-cache',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    return bufToBase64(buf);
  } finally {
    if (timer != null) clearTimeout(timer);
  }
}

export async function loadTurkishFont() {
  if (_cache) return _cache;
  if (_promise) return _promise;

  _promise = (async () => {
    try {
      const b64 = await fetchFontBase64(CDN_URL);
      _cache = b64;
      return b64;
    } catch {
      // Başarısızlık kalıcı önbelleklenmez: bağlantı geri gelince yeniden denenebilir
      _promise = null;
      return '';
    }
  })();

  return _promise;
}

export async function loadTurkishFontBold() {
  if (_cacheBold) return _cacheBold;
  if (_promiseBold) return _promiseBold;

  _promiseBold = (async () => {
    try {
      const b64 = await fetchFontBase64(CDN_URL_BOLD);
      _cacheBold = b64;
      return b64;
    } catch {
      _promiseBold = null;
      return '';
    }
  })();

  return _promiseBold;
}

/** Test ortamı için font önbelleğini sıfırlar. */
export function _resetFontCache() {
  _cache = null;
  _promise = null;
  _cacheBold = null;
  _promiseBold = null;
}

function bufToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
  }
  return btoa(s);
}
