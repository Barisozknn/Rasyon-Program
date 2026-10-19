/**
 * RasyoMetri — Hukuki Bilgiler & Politikalar Modalı (legalModal.js)
 * 
 * Kullanım Koşulları (Veterinerlik Sorumluluk Reddi), Gizlilik & KVKK,
 * Çerez Politikası ve PRO Lisans İade Şartlarını sekmeli (tabbed)
 * modern bir arayüzle sunar.
 */

import { t } from '../i18n.js';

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
 * Hukuki metinler modalını kapatır.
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
    document.removeEventListener('keydown', _escListener);
  }
}

function _escListener(e) {
  if (e.key === 'Escape') closeLegalModal();
}

/**
 * Belirtilen sekme içeriğini HTML olarak üretir.
 * @param {'terms' | 'privacy' | 'cookies' | 'license'} tab
 * @returns {string}
 */
function getTabContentHtml(tab) {
  switch (tab) {
    case 'terms':
      return `
        <div class="legal-content-section">
          <h3>${escHtml(t('legal.terms_title'))}</h3>
          <p class="legal-lead">${escHtml(t('legal.terms_intro'))}</p>
          
          <div class="legal-callout legal-callout-warning">
            <div class="legal-callout-header">
              <i class="ti ti-alert-triangle"></i>
              <strong>${escHtml(t('legal.terms_disclaimer_title'))}</strong>
            </div>
            <p>${escHtml(t('legal.terms_disclaimer_p'))}</p>
          </div>

          <div class="legal-block">
            <h4><i class="ti ti-shield-lock"></i> ${escHtml(t('legal.terms_account_title'))}</h4>
            <p>${escHtml(t('legal.terms_account_p'))}</p>
          </div>
        </div>
      `;

    case 'privacy':
      return `
        <div class="legal-content-section">
          <h3>${escHtml(t('legal.privacy_title'))}</h3>
          <p class="legal-lead">${escHtml(t('legal.privacy_intro'))}</p>

          <div class="legal-block">
            <h4><i class="ti ti-database"></i> ${escHtml(t('legal.privacy_data_title'))}</h4>
            <p>${escHtml(t('legal.privacy_data_p'))}</p>
          </div>

          <div class="legal-callout legal-callout-info">
            <div class="legal-callout-header">
              <i class="ti ti-sparkles"></i>
              <strong>${escHtml(t('legal.privacy_ai_title'))}</strong>
            </div>
            <p>${escHtml(t('legal.privacy_ai_p'))}</p>
          </div>

          <div class="legal-block">
            <h4><i class="ti ti-user-check"></i> ${escHtml(t('legal.privacy_rights_title'))}</h4>
            <p>${escHtml(t('legal.privacy_rights_p'))}</p>
          </div>
        </div>
      `;

    case 'cookies':
      return `
        <div class="legal-content-section">
          <h3>${escHtml(t('legal.cookies_title'))}</h3>
          <p class="legal-lead">${escHtml(t('legal.cookies_intro'))}</p>

          <div class="legal-block">
            <h4><i class="ti ti-cookie"></i> ${escHtml(t('legal.cookies_types_title'))}</h4>
            <p>${escHtml(t('legal.cookies_types_p'))}</p>
          </div>

          <div class="legal-storage-cards">
            <div class="legal-storage-card">
              <div class="storage-tag storage-tag-essential">Zorunlu Teknik</div>
              <div class="storage-title"><i class="ti ti-lock"></i> Supabase Auth</div>
              <div class="storage-desc">Hesap oturumunuzun güvenliğini ve bulut senkronizasyonunu sağlar.</div>
            </div>
            <div class="legal-storage-card">
              <div class="storage-tag storage-tag-essential">Zorunlu Teknik</div>
              <div class="storage-title"><i class="ti ti-database"></i> IndexedDB (rasyon_db)</div>
              <div class="storage-desc">İnternet bağlantınız kopsa bile rasyon ve sürü verilerinize anında erişmenizi sağlar.</div>
            </div>
            <div class="legal-storage-card">
              <div class="storage-tag storage-tag-essential">Zorunlu Teknik</div>
              <div class="storage-title"><i class="ti ti-adjustments"></i> LocalStorage</div>
              <div class="storage-desc">Dil seçimi (TR/EN), koyu/açık tema ve çevrimdışı lisans önbelleğini tutar.</div>
            </div>
          </div>
        </div>
      `;

    case 'license':
      return `
        <div class="legal-content-section">
          <h3>${escHtml(t('legal.license_title'))}</h3>
          <p class="legal-lead">${escHtml(t('legal.license_intro'))}</p>

          <div class="legal-callout legal-callout-danger">
            <div class="legal-callout-header">
              <i class="ti ti-receipt-refund"></i>
              <strong>${escHtml(t('legal.license_refund_title'))}</strong>
            </div>
            <p>${escHtml(t('legal.license_refund_p'))}</p>
          </div>

          <div class="legal-block">
            <h4><i class="ti ti-clock-check"></i> ${escHtml(t('legal.license_support_title'))}</h4>
            <p>${escHtml(t('legal.license_support_p'))}</p>
          </div>
        </div>
      `;

    default:
      return '';
  }
}

/**
 * Hukuki metinler modalını açar.
 * @param {'terms' | 'privacy' | 'cookies' | 'license'} [initialTab='terms']
 */
export function openLegalModal(initialTab = 'terms') {
  if (typeof document === 'undefined') return;
  closeLegalModal();

  let activeTab = ['terms', 'privacy', 'cookies', 'license'].includes(initialTab) ? initialTab : 'terms';

  const overlay = document.createElement('div');
  overlay.className = 'legal-modal-overlay';
  overlay.id = 'legal-modal-overlay';

  overlay.innerHTML = `
    <div class="legal-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="legal-modal-title">
      <div class="legal-modal-header">
        <div class="legal-modal-title-wrap">
          <div class="legal-modal-icon-badge">
            <i class="ti ti-scale"></i>
          </div>
          <div>
            <h2 id="legal-modal-title">${escHtml(t('legal.modal_title'))}</h2>
            <div class="legal-modal-sub">RasyoMetri Kullanıcı ve Veri Güvenliği Standartları</div>
          </div>
        </div>
        <button class="legal-modal-close" id="btn-close-legal-modal" title="${escHtml(t('legal.close'))}" aria-label="Kapat">&times;</button>
      </div>

      <!-- Sekme Barı -->
      <div class="legal-tabs-bar" role="tablist">
        <button type="button" class="legal-tab-btn ${activeTab === 'terms' ? 'active' : ''}" data-tab="terms" role="tab">
          <i class="ti ti-file-text"></i> <span>${escHtml(t('legal.tab_terms'))}</span>
        </button>
        <button type="button" class="legal-tab-btn ${activeTab === 'privacy' ? 'active' : ''}" data-tab="privacy" role="tab">
          <i class="ti ti-shield-lock"></i> <span>${escHtml(t('legal.tab_privacy'))}</span>
        </button>
        <button type="button" class="legal-tab-btn ${activeTab === 'cookies' ? 'active' : ''}" data-tab="cookies" role="tab">
          <i class="ti ti-cookie"></i> <span>${escHtml(t('legal.tab_cookies'))}</span>
        </button>
        <button type="button" class="legal-tab-btn ${activeTab === 'license' ? 'active' : ''}" data-tab="license" role="tab">
          <i class="ti ti-receipt-refund"></i> <span>${escHtml(t('legal.tab_license'))}</span>
        </button>
      </div>

      <!-- Kaydırılabilir İçerik Alanı -->
      <div class="legal-modal-body" id="legal-modal-body">
        ${getTabContentHtml(activeTab)}
      </div>

      <!-- Alt Bar -->
      <div class="legal-modal-footer">
        <div class="legal-footer-badge">
          <i class="ti ti-shield-check"></i>
          <span>KVKK 6698 • GDPR • 6502 Tüketici Kanunu Uyumlu</span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-footer-close-legal">
          ${escHtml(t('legal.close'))}
        </button>
      </div>
    </div>
  `;

  // Sekme değiştirme işlevi
  const bodyEl = overlay.querySelector('#legal-modal-body');
  const tabs = overlay.querySelectorAll('.legal-tab-btn');

  const switchTab = (newTab) => {
    activeTab = newTab;
    tabs.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === newTab);
    });
    if (bodyEl) {
      bodyEl.innerHTML = getTabContentHtml(newTab);
      bodyEl.scrollTop = 0;
    }
  };

  tabs.forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Kapatma butonları
  overlay.querySelector('#btn-close-legal-modal')?.addEventListener('click', closeLegalModal);
  overlay.querySelector('#btn-footer-close-legal')?.addEventListener('click', closeLegalModal);

  // Dışına tıklayınca kapatma
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeLegalModal();
  });

  document.body.appendChild(overlay);
  _activeModal = overlay;

  document.addEventListener('keydown', _escListener);
}

// Global olay dinleyicisi: Çerez bandı veya başka yerlerden tetiklendiğinde modalı aç
if (typeof window !== 'undefined') {
  window.addEventListener('rasyon:open-legal-modal', (e) => {
    const targetTab = e.detail?.tab || 'terms';
    openLegalModal(targetTab);
  });
}
