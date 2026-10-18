/**
 * RasyoMetri — 7 Günlük Ücretsiz Deneme Kodu Karşılama Modalı (trialReadyModal.js)
 * 
 * Kullanıcı ilk kez oturum açıp tanıtım turunu (onboarding) bitirdiğinde veya atladığında
 * ekrana gelir.
 * 
 * Kurallar:
 *   - X (kapat) butonu bulunur.
 *   - Sadece ilk girişteki tanıtım turu sonrasında açılır (ayarlardan tekrar tura basılınca GELMEZ).
 *   - "Hemen Aktive Et" butonuyla doğrudan 'RASYOMETRİ7' kodunu tek tıkla hesaba tanımlar.
 */

import { activateLicenseCode } from '../../core/licenseManager.js';
import { getSyncState } from '../../data/sync/syncManager.js';
import { openAuthModal } from './authPanel.js';
import { showToast } from '../utils.js';
import { t } from '../i18n.js';

const SHOWN_KEY = 'rasyometri_trial_modal_shown';
let _activeModal = null;

function getShownKey() {
  const syncUser = getSyncState()?.user;
  return syncUser?.id ? `${SHOWN_KEY}_${syncUser.id}` : SHOWN_KEY;
}

export function shouldShowTrialReadyModal() {
  try {
    if (typeof localStorage === 'undefined') return false;
    const userShownKey = getShownKey();
    if (localStorage.getItem(userShownKey) === '1') return false;
    
    const syncUser = getSyncState()?.user;
    if (syncUser?.id && localStorage.getItem(`rasyometri_trial_used_${syncUser.id}`) === 'true') {
      return false;
    }
    if (syncUser?.email && localStorage.getItem(`rasyometri_trial_used_email_${syncUser.email.toLowerCase().trim()}`) === 'true') {
      return false;
    }
    if (localStorage.getItem('rasyometri_trial_used') === 'true') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function markTrialReadyModalShown() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getShownKey(), '1');
      localStorage.setItem(SHOWN_KEY, '1');
    }
  } catch { /* ignore */ }
}

export function closeTrialReadyModal() {
  if (_activeModal) {
    _activeModal.classList.add('closing');
    setTimeout(() => {
      _activeModal?.remove();
      _activeModal = null;
    }, 200);
  }
  document.removeEventListener('keydown', _escListener);
  markTrialReadyModalShown();
}

function _escListener(e) {
  if (e.key === 'Escape') closeTrialReadyModal();
}

export function showTrialReadyModal() {
  if (document.getElementById('trial-ready-modal-overlay')) return;
  if (!shouldShowTrialReadyModal()) return;

  const overlay = document.createElement('div');
  overlay.className = 'trial-ready-modal-overlay';
  overlay.id = 'trial-ready-modal-overlay';

  overlay.innerHTML = `
    <div class="trial-ready-modal-dialog" role="dialog" aria-modal="true">
      <button class="trial-ready-close" id="btn-close-trial-ready" title="${t('common.close') || 'Kapat'}" aria-label="Kapat">&times;</button>
      
      <div class="trial-ready-hero">
        <div class="trial-ready-badge">
          <i class="ti ti-gift"></i>
        </div>
        <h2 class="trial-ready-title">${t('trialModal.title')}</h2>
        <p class="trial-ready-subtitle">${t('trialModal.subtitle')}</p>
      </div>

      <div class="trial-ready-code-box">
        <div class="trial-ready-code-label">
          <i class="ti ti-ticket"></i> ${t('trialModal.code_label')}
        </div>
        <div class="trial-ready-code-row">
          <span class="trial-ready-code-display" id="trial-ready-code-text" title="${t('trialModal.copy_code')}">RASYOMETRİ7</span>
          <button type="button" class="btn btn-outline-primary btn-sm" id="btn-trial-modal-copy">
            <i class="ti ti-copy"></i> ${t('trialModal.copy_code')}
          </button>
        </div>
      </div>

      <div class="trial-ready-features">
        <div class="trial-ready-feat-item">
          <i class="ti ti-check-circle trial-ready-feat-icon"></i>
          <div>
            <strong>${t('trialModal.feat_1_title')}</strong>
            <span>${t('trialModal.feat_1_desc')}</span>
          </div>
        </div>
        <div class="trial-ready-feat-item">
          <i class="ti ti-check-circle trial-ready-feat-icon"></i>
          <div>
            <strong>${t('trialModal.feat_2_title')}</strong>
            <span>${t('trialModal.feat_2_desc')}</span>
          </div>
        </div>
        <div class="trial-ready-feat-item">
          <i class="ti ti-check-circle trial-ready-feat-icon"></i>
          <div>
            <strong>${t('trialModal.feat_3_title')}</strong>
            <span>${t('trialModal.feat_3_desc')}</span>
          </div>
        </div>
        <div class="trial-ready-feat-item">
          <i class="ti ti-check-circle trial-ready-feat-icon"></i>
          <div>
            <strong>${t('trialModal.feat_4_title')}</strong>
            <span>${t('trialModal.feat_4_desc')}</span>
          </div>
        </div>
      </div>

      <div class="trial-ready-actions">
        <button type="button" class="btn btn-primary trial-ready-btn-activate" id="btn-trial-modal-activate">
          <i class="ti ti-bolt"></i> ${t('trialModal.activate_now')}
        </button>
        <button type="button" class="btn btn-secondary trial-ready-btn-skip" id="btn-trial-modal-skip">
          ${t('trialModal.maybe_later')}
        </button>
      </div>

      <div class="trial-ready-footer-hint">
        ${t('trialModal.no_card_hint')}
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  _activeModal = overlay;
  markTrialReadyModalShown();

  document.addEventListener('keydown', _escListener);

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closeTrialReadyModal();
    }
  });

  const btnClose = overlay.querySelector('#btn-close-trial-ready');
  btnClose?.addEventListener('click', closeTrialReadyModal);

  const btnSkip = overlay.querySelector('#btn-trial-modal-skip');
  btnSkip?.addEventListener('click', closeTrialReadyModal);

  // Kopyalama Butonu
  const btnCopy = overlay.querySelector('#btn-trial-modal-copy');
  const codeText = overlay.querySelector('#trial-ready-code-text');
  const copyCode = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText('RASYOMETRİ7');
      }
      showToast(t('trialModal.copied_toast'), 'info');
    } catch {
      showToast('RASYOMETRİ7', 'info');
    }
  };
  btnCopy?.addEventListener('click', copyCode);
  codeText?.addEventListener('click', copyCode);

  // Hemen Aktive Et
  const btnActivate = overlay.querySelector('#btn-trial-modal-activate');
  btnActivate?.addEventListener('click', async () => {
    const syncUser = getSyncState()?.user;
    if (!syncUser) {
      closeTrialReadyModal();
      showToast(t('pro.trial_login_req') || 'Deneme kodunu kullanabilmek için lütfen önce giriş yapınız.', 'warning');
      openAuthModal();
      return;
    }

    btnActivate.disabled = true;
    btnActivate.innerHTML = `<i class="ti ti-loader-2 ti-spin"></i> ${t('trialModal.activating')}`;

    try {
      const result = await activateLicenseCode('RASYOMETRİ7');
      if (result.success) {
        showToast(t('trialModal.success_toast'), 'success');
        closeTrialReadyModal();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('rasyon:license-activated', { detail: result }));
        }
      } else {
        const isTrialAlreadyUsedError = Boolean(result?.isTrialAlreadyUsed) || Boolean(result?.message && (
          result.message.includes('daha önce') ||
          result.message.includes('kullanılmış') ||
          result.message.includes('kullandınız') ||
          result.message.includes('already used') ||
          result.message.includes('already redeemed') ||
          result.message.includes('deneme kodu')
        ));
        if (isTrialAlreadyUsedError) {
          closeTrialReadyModal();
        }
        showToast(result.message || t('pro.activation_failed'), 'error');
        btnActivate.disabled = false;
        btnActivate.innerHTML = `<i class="ti ti-bolt"></i> ${t('trialModal.activate_now')}`;
      }
    } catch (err) {
      console.error('Trial activation error:', err);
      showToast(err.message || t('pro.activation_failed'), 'error');
      btnActivate.disabled = false;
      btnActivate.innerHTML = `<i class="ti ti-bolt"></i> ${t('trialModal.activate_now')}`;
    }
  });
}
