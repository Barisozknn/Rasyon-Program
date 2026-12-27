/**
 * RasyoMetri — Yasal Bilgilendirme Modalı (legalModal.js)
 *
 * 2 sekmeli yapı:
 *  - 'kvkk'  : 6698 sayılı KVKK m. 10 & Çerez / Zorunlu Yerel Depolama Aydınlatma Metni
 *  - 'terms' : Kullanım Koşulları & Veterinerlik / Zootekni Sorumluluk Reddi
 *
 * Geriye dönük uyumluluk için 'privacy' ve 'cookies' değerleri otomatik olarak
 * 'kvkk' sekmesine yönlendirilir.
 */

import { t, getLanguage } from '../i18n.js';
import {
  DATA_CONTROLLER_NAME,
  LEGAL_POLICY_VERSION,
  LEGAL_PUBLIC_PRIVACY_PATH,
  LEGAL_PUBLIC_TERMS_PATH,
  SUPPORT_CONTACT_EMAIL,
  getKvkkDisclosureSections,
  getTermsOfUseSections,
  readLegalConsent,
} from '../../data/legalConsent.js';

let _activeModal = null;

function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Sekme adını kanonik 'kvkk' | 'terms' değerine normalleştirir.
 * @param {string} tab
 * @returns {'kvkk' | 'terms'}
 */
export function normalizeLegalTab(tab) {
  if (tab === 'kvkk' || tab === 'privacy' || tab === 'cookies') return 'kvkk';
  if (tab === 'terms') return 'terms';
  return 'terms';
}

/**
 * Yasal bilgilendirme modalını kapatır.
 */
export function closeLegalModal() {
  if (_activeModal) {
    const modalToClose = _activeModal;
    _activeModal = null;
    modalToClose.classList.add('closing');
    setTimeout(() => {
      modalToClose?.remove();
    }, 200);
  }
  if (typeof document !== 'undefined') {
    document.removeEventListener('keydown', _escListener, true);
  }
}

function _escListener(e) {
  if (e.key === 'Escape') {
    e.stopPropagation();
    closeLegalModal();
  }
}

function getPublicPath(tab) {
  return tab === 'kvkk' ? LEGAL_PUBLIC_PRIVACY_PATH : LEGAL_PUBLIC_TERMS_PATH;
}

/**
 * Belirtilen sekme içeriğini HTML olarak üretir.
 * @param {'kvkk' | 'terms'} tab
 * @param {string|null} acceptedAt
 * @returns {string}
 */
function getTabContentHtml(tab, acceptedAt) {
  const lang = getLanguage();
  const isEn = lang === 'en';
  const sections =
    tab === 'kvkk'
      ? getKvkkDisclosureSections(lang)
      : getTermsOfUseSections(lang);

  const controllerHtml = `
    <div class="legal-controller-card">
      <div>
        <span class="legal-controller-label">${escHtml(t('legal.data_controller_label'))}:</span>
        <strong>${escHtml(DATA_CONTROLLER_NAME)}</strong>
      </div>
      <a href="mailto:${escHtml(SUPPORT_CONTACT_EMAIL)}" class="legal-controller-mail">
        <i class="ti ti-mail"></i> ${escHtml(SUPPORT_CONTACT_EMAIL)}
      </a>
    </div>
  `;

  const acceptedHtml = acceptedAt
    ? `
      <div class="legal-accepted-banner">
        <i class="ti ti-circle-check"></i>
        <span>${escHtml(t('legal.accepted_at_label'))}: <strong>${escHtml(new Date(acceptedAt).toLocaleString(isEn ? 'en-US' : 'tr-TR'))}</strong> (${escHtml(t('legal.version_short'))} ${escHtml(LEGAL_POLICY_VERSION)})</span>
      </div>
    `
    : '';

  const topNoticeHtml =
    tab === 'terms'
      ? `
        <div class="legal-callout legal-callout-warning">
          <div class="legal-callout-header">
            <i class="ti ti-alert-triangle"></i>
            <strong>${escHtml(t('legal.terms_disclaimer_title'))}</strong>
          </div>
          <p>${escHtml(t('legal.terms_disclaimer_p'))}</p>
        </div>
      `
      : '';

  const sectionsHtml = sections
    .map(
      (sec) => `
        <section class="legal-section-block">
          <h4>${escHtml(sec.title)}</h4>
          <ul class="legal-section-list">
            ${sec.items.map((item) => `<li>${escHtml(item)}</li>`).join('')}
          </ul>
        </section>
      `
    )
    .join('');

  const storageCardsHtml =
    tab === 'kvkk'
      ? `
        <div class="legal-storage-cards">
          <div class="legal-storage-card">
            <div class="storage-tag storage-tag-essential">${escHtml(t('legal.storage_tag_essential'))}</div>
            <div class="storage-title"><i class="ti ti-database"></i> IndexedDB (rasyon-db)</div>
            <div class="storage-desc">${escHtml(t('legal.storage_idb_desc'))}</div>
          </div>
          <div class="legal-storage-card">
            <div class="storage-tag storage-tag-essential">${escHtml(t('legal.storage_tag_essential'))}</div>
            <div class="storage-title"><i class="ti ti-adjustments"></i> localStorage</div>
            <div class="storage-desc">${escHtml(t('legal.storage_ls_desc'))}</div>
          </div>
          <div class="legal-storage-card">
            <div class="storage-tag storage-tag-essential">${escHtml(t('legal.storage_tag_essential'))}</div>
            <div class="storage-title"><i class="ti ti-lock"></i> Supabase Auth &amp; PWA Cache</div>
            <div class="storage-desc">${escHtml(t('legal.storage_auth_desc'))}</div>
          </div>
        </div>
      `
      : '';

  return `
    <div class="legal-content-section">
      ${controllerHtml}
      ${acceptedHtml}
      ${topNoticeHtml}
      ${sectionsHtml}
      ${storageCardsHtml}
    </div>
  `;
}

/**
 * Yasal bilgilendirme modalını açar.
 * @param {'kvkk' | 'terms' | 'privacy' | 'cookies'} [initialTab='kvkk']
 * @param {{ onAccept?: () => void, acceptedAt?: string | null }} [options]
 */
export function openLegalModal(initialTab = 'kvkk', options = {}) {
  if (typeof document === 'undefined') return;
  closeLegalModal();

  let activeTab = normalizeLegalTab(initialTab);
  const onAccept = typeof options?.onAccept === 'function' ? options.onAccept : null;
  const acceptedAt =
    options?.acceptedAt !== undefined
      ? options.acceptedAt
      : (readLegalConsent()?.acceptedAt || null);

  const overlay = document.createElement('div');
  overlay.className = 'legal-modal-overlay';
  overlay.id = 'legal-modal-overlay';

  const titleFor = (tab) =>
    tab === 'kvkk' ? t('legal.kvkk_modal_heading') : t('legal.terms_modal_heading');

  overlay.innerHTML = `
    <div class="legal-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="legal-modal-title">
      <div class="legal-modal-header">
        <div class="legal-modal-title-wrap">
          <div class="legal-modal-icon-badge" id="legal-modal-icon-badge">
            <i class="ti ${activeTab === 'kvkk' ? 'ti-shield-check' : 'ti-file-text'}"></i>
          </div>
          <div>
            <h2 id="legal-modal-title">${escHtml(titleFor(activeTab))}</h2>
            <div class="legal-modal-sub">${escHtml(t('legal.modal_subtitle', { version: LEGAL_POLICY_VERSION }))}</div>
          </div>
        </div>
        <button type="button" class="legal-modal-close" id="btn-close-legal-modal" title="${escHtml(t('legal.close'))}" aria-label="${escHtml(t('legal.close'))}">&times;</button>
      </div>

      <!-- Sekme Barı: KVKK & Çerez | Kullanım Koşulları -->
      <div class="legal-tabs-bar" role="tablist">
        <button type="button" class="legal-tab-btn ${activeTab === 'kvkk' ? 'active' : ''}" data-tab="kvkk" role="tab" aria-selected="${activeTab === 'kvkk'}">
          <i class="ti ti-shield-check"></i> <span>${escHtml(t('legal.tab_kvkk'))}</span>
        </button>
        <button type="button" class="legal-tab-btn ${activeTab === 'terms' ? 'active' : ''}" data-tab="terms" role="tab" aria-selected="${activeTab === 'terms'}">
          <i class="ti ti-file-text"></i> <span>${escHtml(t('legal.tab_terms'))}</span>
        </button>
      </div>

      <!-- Kaydırılabilir İçerik Alanı -->
      <div class="legal-modal-body" id="legal-modal-body">
        ${getTabContentHtml(activeTab, acceptedAt)}
      </div>

      <!-- Alt Bar -->
      <div class="legal-modal-footer">
        <a
          id="legal-public-page-link"
          href="${escHtml(getPublicPath(activeTab))}"
          target="_blank"
          rel="noopener noreferrer"
          class="legal-public-link"
        >
          <i class="ti ti-external-link"></i>
          <span>${escHtml(t('legal.open_public_page'))}</span>
        </a>
        <div class="legal-footer-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-footer-close-legal">
            ${escHtml(t('legal.close'))}
          </button>
          ${onAccept ? `
            <button type="button" class="btn btn-primary btn-sm" id="btn-accept-legal-terms">
              <i class="ti ti-circle-check"></i> ${escHtml(t('legal.accept_terms_btn'))}
            </button>
          ` : ''}
        </div>
      </div>
    </div>
  `;

  const bodyEl = overlay.querySelector('#legal-modal-body');
  const titleEl = overlay.querySelector('#legal-modal-title');
  const iconBadgeEl = overlay.querySelector('#legal-modal-icon-badge');
  const publicLinkEl = overlay.querySelector('#legal-public-page-link');
  const tabs = overlay.querySelectorAll('.legal-tab-btn');

  const switchTab = (newTab) => {
    activeTab = normalizeLegalTab(newTab);
    tabs.forEach((btn) => {
      const isCurrent = btn.dataset.tab === activeTab;
      btn.classList.toggle('active', isCurrent);
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('aria-selected', String(isCurrent));
      }
    });
    if (titleEl) titleEl.textContent = titleFor(activeTab);
    if (iconBadgeEl) {
      iconBadgeEl.innerHTML = `<i class="ti ${activeTab === 'kvkk' ? 'ti-shield-check' : 'ti-file-text'}"></i>`;
    }
    if (publicLinkEl && typeof publicLinkEl.setAttribute === 'function') {
      publicLinkEl.setAttribute('href', getPublicPath(activeTab));
    }
    if (bodyEl) {
      bodyEl.innerHTML = getTabContentHtml(activeTab, acceptedAt);
      bodyEl.scrollTop = 0;
    }
  };

  tabs.forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  overlay.querySelector('#btn-close-legal-modal')?.addEventListener('click', closeLegalModal);
  overlay.querySelector('#btn-footer-close-legal')?.addEventListener('click', closeLegalModal);
  overlay.querySelector('#btn-accept-legal-terms')?.addEventListener('click', () => {
    if (onAccept) onAccept();
    closeLegalModal();
  });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeLegalModal();
  });

  document.body.appendChild(overlay);
  _activeModal = overlay;

  document.addEventListener('keydown', _escListener, true);
}

// Global olay dinleyicisi
if (typeof window !== 'undefined') {
  window.addEventListener('rasyon:open-legal-modal', (e) => {
    const targetTab = e.detail?.tab || 'kvkk';
    openLegalModal(targetTab, e.detail?.options || {});
  });
}
