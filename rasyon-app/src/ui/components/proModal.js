/**
 * RasyoMetri — PRO Lisans ve Satın Alma Modalı (proModal.js)
 * 
 * Kullanıcı kota sınırına ulaştığında veya kilitli bir özelliğe tıkladığında açılır.
 * Paket seçeneklerini (80 TL, 420 TL, 740 TL), e-posta ile satın alma bağlantısını
 * ve lisans kodu doğrudan aktivasyon formunu barındırır.
 */

import { activateLicenseCode, isUserPro } from '../../core/licenseManager.js';
import { showToast } from '../utils.js';
import { t } from '../i18n.js';
import { openLegalModal } from './legalModal.js';

let _activeModal = null;

/**
 * PRO Lisans modalını açar.
 * @param {object} [options]
 *   @param {string} [options.title] - Özel başlık
 *   @param {string} [options.message] - Neden kilitlendiğine dair açıklama
 *   @param {string} [options.feature] - 'solver' | 'ai' | 'ration' | 'farm' | 'feed' | 'observation' | 'science'
 */
export function openProModal(options = {}) {
  closeProModal();

  const title = options.title || t('pro.default_title');
  const message = options.message || t('pro.default_desc');

  const overlay = document.createElement('div');
  overlay.className = 'pro-modal-overlay';
  overlay.id = 'pro-modal-overlay';

  overlay.innerHTML = `
    <div class="pro-modal-dialog" role="dialog" aria-modal="true">
      <button class="pro-modal-close" id="btn-close-pro-modal" title="${t('pro.close')}">&times;</button>
      
      <div class="pro-modal-header">
        <div class="pro-badge-glow"><i class="ti ti-crown"></i> ${t('pro.membership')}</div>
        <h2>${escapeHtml(title)}</h2>
        <p class="pro-modal-sub">${escapeHtml(message)}</p>
      </div>

      <!-- Özellik Karşılaştırması -->
      <div class="pro-features-grid">
        <div class="pro-feat-item">
          <i class="ti ti-check-circle pro-feat-check"></i>
          <div>
            <strong>${t('pro.feat_solver_title')}</strong>
            <span>${t('pro.feat_solver_desc')}</span>
          </div>
        </div>
        <div class="pro-feat-item">
          <i class="ti ti-check-circle pro-feat-check"></i>
          <div>
            <strong>${t('pro.feat_ai_title')}</strong>
            <span>${t('pro.feat_ai_desc')}</span>
          </div>
        </div>
        <div class="pro-feat-item">
          <i class="ti ti-check-circle pro-feat-check"></i>
          <div>
            <strong>${t('pro.feat_ration_farm_title')}</strong>
            <span>${t('pro.feat_ration_farm_desc')}</span>
          </div>
        </div>
        <div class="pro-feat-item">
          <i class="ti ti-check-circle pro-feat-check"></i>
          <div>
            <strong>${t('pro.feat_science_reports_title')}</strong>
            <span>${t('pro.feat_science_reports_desc')}</span>
          </div>
        </div>
      </div>

      <!-- Fiyatlandırma Paketleri -->
      <div class="pro-pricing-cards">
        <div class="pro-plan-card" data-plan="1-month">
          <div class="plan-period">${t('pro.plan_1m_period')}</div>
          <div class="plan-price">${t('pro.plan_1m_price')} <span class="currency">${t('pro.currency')}</span></div>
          <div class="plan-desc">${t('pro.plan_1m_desc')}</div>
          <a href="mailto:rasyometri@gmail.com?subject=RasyoMetri%201%20Ayl%C4%B1k%20PRO%20Lisans%20Talebi&body=Merhaba,%20RasyoMetri%20i%C3%A7in%201%20Ayl%C4%B1k%20(80%20TL)%20PRO%20lisans%C4%B1%20sat%C4%B1n%20almak%20istiyorum." class="btn btn-outline-primary btn-plan-order">
            <i class="ti ti-mail"></i> ${t('pro.request_btn')}
          </a>
        </div>

        <div class="pro-plan-card" data-plan="6-month">
          <div class="plan-period">${t('pro.plan_6m_period')}</div>
          <div class="plan-price">${t('pro.plan_6m_price')} <span class="currency">${t('pro.currency')}</span></div>
          <div class="plan-desc">${t('pro.plan_6m_desc')}</div>
          <a href="mailto:rasyometri@gmail.com?subject=RasyoMetri%206%20Ayl%C4%B1k%20PRO%20Lisans%20Talebi&body=Merhaba,%20RasyoMetri%20i%C3%A7in%206%20Ayl%C4%B1k%20(420%20TL)%20PRO%20lisans%C4%B1%20sat%C4%B1n%20almak%20istiyorum." class="btn btn-outline-primary btn-plan-order">
            <i class="ti ti-mail"></i> ${t('pro.request_btn')}
          </a>
        </div>

        <div class="pro-plan-card featured" data-plan="1-year">
          <div class="plan-ribbon">${t('pro.plan_popular')}</div>
          <div class="plan-period">${t('pro.plan_1y_period')}</div>
          <div class="plan-price">${t('pro.plan_1y_price')} <span class="currency">${t('pro.currency')}</span></div>
          <div class="plan-desc">${t('pro.plan_1y_desc')}</div>
          <a href="mailto:rasyometri@gmail.com?subject=RasyoMetri%201%20Y%C4%B1ll%C4%B1k%20PRO%20Lisans%20Talebi&body=Merhaba,%20RasyoMetri%20i%C3%A7in%201%20Y%C4%B1ll%C4%B1k%20(740%20TL)%20PRO%20lisans%C4%B1%20sat%C4%B1n%20almak%20istiyorum." class="btn btn-primary btn-plan-order">
            <i class="ti ti-mail"></i> ${t('pro.buy_yearly_btn')}
          </a>
        </div>
      </div>

      <!-- Lisans Kodu Aktivasyon Alanı -->
      <div class="pro-activation-box">
        <div class="pro-act-label">
          <i class="ti ti-key"></i> ${t('pro.have_code')}
        </div>
        <form class="pro-act-form" id="pro-modal-act-form">
          <input type="text" id="pro-modal-code-input" placeholder="${t('pro.code_ph')}" autocomplete="off" spellcheck="false" required />
          <button type="submit" class="btn btn-success" id="btn-modal-activate">
            <i class="ti ti-bolt"></i> ${t('pro.activate_btn')}
          </button>
        </form>
      </div>

      <!-- Lisans & İade Koşulları -->
      <div class="pro-modal-legal text-center mt-2" style="font-size:0.75rem; color:var(--text-muted); padding-top:0.25rem;">
        <a href="#" id="pro-modal-license-link" style="color:var(--text-muted); text-decoration:underline; display:inline-flex; align-items:center; gap:4px;">
          <i class="ti ti-shield-check"></i> ${t('legal.license_link_text')}
        </a>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  _activeModal = overlay;

  // Event Listener'lar
  const btnClose = overlay.querySelector('#btn-close-pro-modal');
  btnClose?.addEventListener('click', closeProModal);

  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) closeProModal();
  });

  overlay.querySelector('#pro-modal-license-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    openLegalModal('license');
  });

  const actForm = overlay.querySelector('#pro-modal-act-form');
  const codeInput = overlay.querySelector('#pro-modal-code-input');
  const btnActivate = overlay.querySelector('#btn-modal-activate');

  actForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = codeInput?.value?.trim();
    if (!code) return;

    btnActivate.disabled = true;
    btnActivate.innerHTML = `<i class="ti ti-loader-2 ti-spin"></i> ${t('pro.validating')}`;

    try {
      const result = await activateLicenseCode(code);
      if (result.success) {
        showToast(result.message, 'success');
        closeProModal();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('rasyon:license-activated', { detail: result }));
        }
      } else {
        showToast(result.message || t('pro.invalid_code'), 'error');
        btnActivate.disabled = false;
        btnActivate.innerHTML = `<i class="ti ti-bolt"></i> ${t('pro.activate_btn')}`;
      }
    } catch (err) {
      showToast(err.message || t('pro.activation_failed'), 'error');
      btnActivate.disabled = false;
      btnActivate.innerHTML = `<i class="ti ti-bolt"></i> ${t('pro.activate_btn')}`;
    }
  });

  // ESC tuşuyla kapatma
  const onKeyDown = (ev) => {
    if (ev.key === 'Escape') {
      closeProModal();
      window.removeEventListener('keydown', onKeyDown);
    }
  };
  window.addEventListener('keydown', onKeyDown);
}

/**
 * Modalı kapatır.
 */
export function closeProModal() {
  if (_activeModal) {
    _activeModal.remove();
    _activeModal = null;
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
