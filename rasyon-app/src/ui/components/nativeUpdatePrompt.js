/**
 * Native Android OTA Güncelleme Bildirimi
 * Yalnızca Capacitor native APK içinde çalışır; web/PWA'da tamamen no-op'tur.
 */

import {
  applyDownloadedNativeOtaUpdate,
  checkAndDownloadNativeOtaUpdate,
  markNativeAppReady,
} from '../../services/nativeOtaUpdater.js';
import { isNativeApp } from '../../utils/nativePlatform.js';
import { escHtml } from '../utils.js';
import { t } from '../i18n.js';

const NATIVE_OTA_INTERVAL_MS = 15 * 60 * 1000; // 15 dakika

let initialized = false;
let currentUpdateState = null;
let applying = false;

function removePromptElement() {
  const existing = document.getElementById('native-update-prompt');
  if (existing) existing.remove();
}

function renderPrompt() {
  if (!isNativeApp() || !currentUpdateState) {
    removePromptElement();
    return;
  }

  let root = document.getElementById('native-update-prompt');
  if (!root) {
    root = document.createElement('div');
    root.id = 'native-update-prompt';
    root.className = 'native-ota-toast';
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    root.setAttribute('data-testid', 'native-update-prompt');
    document.body.appendChild(root);
  }

  const isApkRequired = currentUpdateState.kind === 'apk-required';
  const titleText = isApkRequired
    ? t('nativeApp.ota_apk_title')
    : t('nativeApp.ota_ready_title');
  const descText = isApkRequired
    ? t('nativeApp.ota_apk_desc')
    : t('nativeApp.ota_ready_desc');

  root.innerHTML = `
    <div class="native-ota-card">
      <div class="native-ota-icon">
        <i class="ti ${isApkRequired ? 'ti-download' : 'ti-refresh'} ${applying ? 'ti-spin' : ''}"></i>
      </div>
      <div class="native-ota-body">
        <div class="native-ota-title">${escHtml(titleText)}</div>
        <div class="native-ota-desc">${escHtml(descText)}</div>
        <div class="native-ota-actions">
          ${
            isApkRequired
              ? `<a href="${escHtml(currentUpdateState.apkDownloadUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm native-ota-primary-btn">
                  <i class="ti ti-download"></i> ${escHtml(t('nativeApp.download_apk_short'))}
                 </a>`
              : `<button type="button" id="native-ota-apply-btn" class="btn btn-sm native-ota-primary-btn" ${applying ? 'disabled' : ''}>
                  <i class="ti ti-refresh ${applying ? 'ti-spin' : ''}"></i> ${escHtml(applying ? t('nativeApp.ota_updating') : t('pwa.refresh'))}
                 </button>`
          }
          <button type="button" id="native-ota-later-btn" class="btn btn-sm native-ota-later-btn">
            ${escHtml(t('nativeApp.ota_later'))}
          </button>
        </div>
      </div>
      <button type="button" id="native-ota-close-btn" class="native-ota-close-btn" aria-label="${escHtml(t('pwa.close'))}">
        <i class="ti ti-x"></i>
      </button>
    </div>
  `;

  root.querySelector('#native-ota-apply-btn')?.addEventListener('click', async () => {
    if (!currentUpdateState || currentUpdateState.kind !== 'ota-ready' || applying) return;
    applying = true;
    renderPrompt();
    try {
      await applyDownloadedNativeOtaUpdate(currentUpdateState.bundleId);
    } catch {
      applying = false;
      renderPrompt();
    }
  });

  const dismiss = () => {
    currentUpdateState = null;
    applying = false;
    removePromptElement();
  };

  root.querySelector('#native-ota-later-btn')?.addEventListener('click', dismiss);
  root.querySelector('#native-ota-close-btn')?.addEventListener('click', dismiss);
}

/**
 * Native OTA denetim döngüsünü başlatır.
 * @returns {() => void} temizleme fonksiyonu
 */
export function initNativeUpdatePrompt() {
  if (!isNativeApp() || initialized) return () => {};
  initialized = true;

  void markNativeAppReady();

  const runCheck = async () => {
    const result = await checkAndDownloadNativeOtaUpdate();
    if (result.status === 'ota-ready') {
      currentUpdateState = {
        kind: 'ota-ready',
        bundleId: result.bundleId,
        version: result.version,
      };
      renderPrompt();
    } else if (result.status === 'native-apk-required') {
      currentUpdateState = {
        kind: 'apk-required',
        apkDownloadUrl: result.apkDownloadUrl,
        version: result.version,
      };
      renderPrompt();
    }
  };

  // İlk açılış animasyonunu yavaşlatmadan 2 sn sonra arka planda kontrol et
  const bootTimer = window.setTimeout(() => {
    void runCheck();
  }, 2000);

  const intervalId = window.setInterval(() => {
    void runCheck();
  }, NATIVE_OTA_INTERVAL_MS);

  const handleOnline = () => {
    void runCheck();
  };
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      void runCheck();
    }
  };
  const handleLangChange = () => {
    if (currentUpdateState) renderPrompt();
  };

  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('language-changed', handleLangChange);

  return () => {
    initialized = false;
    window.clearTimeout(bootTimer);
    window.clearInterval(intervalId);
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('language-changed', handleLangChange);
    removePromptElement();
  };
}
