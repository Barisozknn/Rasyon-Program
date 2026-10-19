/**
 * RasyoMetri — Çerez & Yerel Depolama Bilgilendirme Bandı (cookieBanner.js)
 * 
 * Sitede yalnızca zorunlu teknik depolama (IndexedDB & LocalStorage) yapıldığını
 * şeffafça belirten, kullanıcıyı rahatsız etmeyen modern bilgilendirme bandı.
 * 
 * - Kullanıcı "Anladım ve Kabul Ediyorum" veya "Kapat (×)" butonuna bastığında
 *   tercih localStorage'a ('rasyometri_cookie_consent') kaydedilir.
 * - Yumuşak bir animasyonla kaybolur ve bir daha ASLA gösterilmez.
 * - "Hukuki Koşullar & Gizlilik" bağlantısına tıklandığında hukuki modalı tetikler.
 */

import { t } from '../i18n.js';

const CONSENT_KEY = 'rasyometri_cookie_consent';

/**
 * Kullanıcının daha önce çerez/depolama bilgilendirmesini onaylayıp onaylamadığını döndürür.
 * @returns {boolean}
 */
export function isCookieConsentGiven() {
  try {
    if (typeof localStorage === 'undefined') return true;
    return localStorage.getItem(CONSENT_KEY) === 'true';
  } catch (_) {
    return true;
  }
}

/**
 * Çerez bilgilendirme bandını başlatır.
 * Önceden onay verildiyse DOM'a hiçbir şey eklemez.
 */
export function initCookieBanner() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (isCookieConsentGiven()) return;

  // Çift eklemeyi önle
  if (document.getElementById('rasyon-cookie-banner')) return;

  const banner = document.createElement('div');
  banner.id = 'rasyon-cookie-banner';
  banner.className = 'cookie-banner';
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', 'Çerez ve Depolama Bildirimi');

  const renderContent = () => {
    banner.innerHTML = `
      <div class="cookie-banner-content">
        <div class="cookie-banner-icon">
          <i class="ti ti-cookie"></i>
        </div>
        <div class="cookie-banner-text">
          <span>${t('cookieBanner.message')}</span>
          <button type="button" class="cookie-banner-link" id="cookie-banner-policy-btn">
            ${t('cookieBanner.policy_link')}
          </button>
        </div>
        <div class="cookie-banner-actions">
          <button type="button" class="btn btn-sm btn-primary cookie-banner-accept" id="btn-cookie-accept">
            <i class="ti ti-check"></i> ${t('cookieBanner.accept')}
          </button>
          <button type="button" class="cookie-banner-close" id="btn-cookie-close" title="${t('legal.close') || 'Kapat'}" aria-label="${t('legal.close') || 'Kapat'}">
            <i class="ti ti-x"></i>
          </button>
        </div>
      </div>
    `;

    // Buton dinleyicilerini bağla
    banner.querySelector('#btn-cookie-accept')?.addEventListener('click', dismissBanner);
    banner.querySelector('#btn-cookie-close')?.addEventListener('click', dismissBanner);
    banner.querySelector('#cookie-banner-policy-btn')?.addEventListener('click', () => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('rasyon:open-legal-modal', { detail: { tab: 'cookies' } }));
      }
    });
  };

  const dismissBanner = () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CONSENT_KEY, 'true');
      }
    } catch (_) {}

    banner.classList.add('cookie-banner-closing');
    setTimeout(() => {
      if (banner.parentNode) {
        banner.remove();
      }
    }, 320);
  };

  renderContent();
  document.body.appendChild(banner);

  // Dil değiştiğinde içeriği güncelle
  window.addEventListener('language-changed', () => {
    if (document.getElementById('rasyon-cookie-banner') && !banner.classList.contains('cookie-banner-closing')) {
      renderContent();
    }
  });
}
