/**
 * Hesap & Bulut Modal'ı (FAZ 16.10 — Aşama 1).
 *
 * Giriş yapılmamışsa: Giriş / Kayıt (e-posta + şifre) + şifre sıfırlama.
 * Giriş yapılmışsa: hesap bilgisi + senkron durumu + "Şimdi senkronize et" + Çıkış.
 *
 * Mevcut `.feed-modal-*` stilleri yeniden kullanılır (koyu tema + mobil uyumlu).
 */

import {
  signIn, signUp, signOut, resetPassword, getCurrentUser, getSession, isCloudConfigured, deleteAccount, clearCloudData,
  verifyOtp, resendOtp
} from '../../data/auth.js';
import { syncNow, getSyncState, onSyncStatus } from '../../data/sync/syncManager.js';
import { resetSyncState } from '../../data/sync/syncEngine.js';
import { clearAllData } from '../../data/db.js';
import { showToast, escHtml } from '../utils.js';
import { t } from '../i18n.js';
import { shouldShowOnboarding, showOnboarding } from './onboarding.js';
import { openLegalModal } from './legalModal.js';
import { hasAcceptedLegalTerms, saveLegalConsent } from '../../data/legalConsent.js';

let _unsub = null;
let _cooldownTimer = null;
let _modalLock = Promise.resolve();
let _onDismissAsGuest = null;

const GUEST_MODE_KEY = 'rasyometri_guest_mode';

export function isGuestModeDismissed() {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(GUEST_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markGuestModeDismissed() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(GUEST_MODE_KEY, '1');
  } catch { /* ignore */ }
}

export function clearGuestModeDismissed() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(GUEST_MODE_KEY);
  } catch { /* ignore */ }
}

function checkAndTriggerOnboarding() {
  const syncUser = getSyncState()?.user;
  setTimeout(() => {
    if (shouldShowOnboarding(syncUser?.id)) {
      showOnboarding();
    }
  }, 250);
}

function closeAuthModal({ asGuest = false } = {}) {
  if (_cooldownTimer) { clearInterval(_cooldownTimer); _cooldownTimer = null; }
  document.getElementById('auth-modal-overlay')?.remove();
  document.removeEventListener('keydown', _escHandler);
  if (_unsub) { _unsub(); _unsub = null; }
  const cb = _onDismissAsGuest;
  _onDismissAsGuest = null;
  if (asGuest && typeof cb === 'function') {
    cb();
  }
}

function _escHandler(e) {
  if (e.key === 'Escape') {
    if (document.getElementById('legal-modal-overlay')) return;
    closeAuthModal({ asGuest: true });
  }
}

const STATUS_ICON = {
  idle: 'ti-cloud', syncing: 'ti-refresh', synced: 'ti-cloud-check', pending: 'ti-clock', offline: 'ti-cloud-off', error: 'ti-alert-triangle',
};

function statusLabel(state) {
  const base = t(`cloud.status_${state.status}`);
  if (state.status === 'pending' && state.pending > 0) {
    return `${base} (${state.pending})`;
  }
  return base;
}

/**
 * Hesap & Bulut modal'ını aç. Oturum durumuna göre uyarlanır.
 * Oturum açılmamışsa KESİNLİKLE zorunlu (kapatılamaz, çarpısız) modda açılır.
 * @param {object} [options] - { mandatory?: boolean, message?: string }
 */
export async function openAuthModal(options = {}) {
  _modalLock = _modalLock.then(() => _doOpenAuthModal(options)).catch(err => {
    console.error('[auth] Modal open error:', err);
  });
  return _modalLock;
}

async function _doOpenAuthModal(options = {}) {
  // 1. Önce oturum durumunu netleştir (0ms - yerel storage/cache)
  const syncUser = getSyncState().user;
  let user = null;
  try {
    const session = await getSession();
    if (session?.user) {
      user = session.user;
    } else if (syncUser) {
      user = { email: syncUser.email, id: syncUser.id };
    } else {
      const withTimeout = (p, ms) => Promise.race([
        p,
        new Promise((_, r) => setTimeout(() => r(new Error('auth timeout')), ms)),
      ]);
      user = await withTimeout(getCurrentUser(), 5000);
    }
  } catch (err) {
    if (syncUser) user = { email: syncUser.email, id: syncUser.id };
  }

  // Açılışta giriş zorunlu değildir — kullanıcı dilerse kapatabilir veya "Kaydolmadan Devam Et" seçebilir.
  const mandatory = options.mandatory === true;
  const message = options.message || null;

  // Giriş ekranı açılırken arkada açık kalan tanıtım turu varsa kapat
  document.getElementById('onboarding-modal')?.remove();

  closeAuthModal();

  if (!user) {
    _onDismissAsGuest = () => {
      markGuestModeDismissed();
      checkAndTriggerOnboarding();
    };
  }

  const overlay = document.createElement('div');
  overlay.className = 'feed-modal-overlay auth-modal-overlay';
  overlay.id = 'auth-modal-overlay';
  overlay.innerHTML = `
    <div class="feed-modal auth-modal" role="dialog" aria-modal="true" aria-label="${t('cloud.aria')}">
      <div class="auth-hero-banner">
        <div class="auth-hero-brand">
          <div class="auth-hero-logo">
            <div class="auth-hero-icon-wrap">
              <img src="/icon-192.png?v=3" alt="RasyoMetri" width="40" height="40" />
            </div>
            <div>
              <div style="font-size:1.15rem; font-weight:800; line-height:1.2;">RasyoMetri</div>
              <div style="font-size:0.68rem; font-weight:500; opacity:0.85; letter-spacing:0.04em;">NRC • NASEM • CNCPS v6.5</div>
            </div>
          </div>
          ${mandatory ? '' : `<button class="auth-hero-close modal-close-btn" type="button" aria-label="${t('cloud.close')}"><i class="ti ti-x"></i></button>`}
        </div>
        <p class="auth-hero-desc">
          ${t('cloud.optional_hero_desc') || 'Verilerinizi buluta yedekleyin, tüm cihazlarınızda rasyonlarınıza erişin ve yapay zeka asistanını kullanın.'}
        </p>
      </div>
      <div class="feed-modal-body auth-modal-body" id="auth-modal-body"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  if (!mandatory) {
    overlay.querySelector('.modal-close-btn')?.addEventListener('click', () => closeAuthModal({ asGuest: !user }));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAuthModal({ asGuest: !user }); });
    document.addEventListener('keydown', _escHandler);
  }

  const body = overlay.querySelector('#auth-modal-body');

  if (message) {
    const alertBox = document.createElement('div');
    alertBox.className = 'box-warn';
    alertBox.style.marginBottom = '1rem';
    alertBox.style.fontSize = '0.85rem';
    alertBox.style.lineHeight = '1.45';
    alertBox.style.borderRadius = '10px';
    alertBox.innerHTML = `<i class="ti ti-info-circle" style="margin-right:0.4rem; color:var(--primary);"></i> ${escHtml(message)}`;
    body.appendChild(alertBox);
  }

  if (!isCloudConfigured()) {
    const notConf = document.createElement('div');
    notConf.className = 'box-warn';
    notConf.textContent = t('cloud.not_configured');
    body.appendChild(notConf);
    return;
  }

  if (user) renderAccountView(body, user);
  else renderAuthForms(body);
}

// ─── Giriş yapılmış: hesap görünümü ───────────────────────────────────────────

function renderAccountView(body, user) {
  const render = (state) => {
    body.innerHTML = `
      <div class="auth-account">
        <div class="box-ok" style="border-radius:12px; margin-bottom:1rem;">
          <div style="font-size:0.8rem; color:var(--text-muted);">${t('cloud.signed_in_as')}</div>
          <div style="font-weight:700; font-size:1rem; color:var(--text); margin-top:2px;">${escHtml(user.email || '')}</div>
        </div>
        <div class="auth-status-row">
          <span class="auth-status-icon" style="color:var(--primary);"><i class="ti ${STATUS_ICON[state.status] || 'ti-cloud'}"></i></span>
          <span style="font-weight:500;">${escHtml(statusLabel(state))}</span>
        </div>
        ${state.lastSyncAt ? `<div class="text-small text-muted" style="margin-top:0.3rem;"><i class="ti ti-history"></i> ${t('cloud.last_sync')}: ${new Date(state.lastSyncAt).toLocaleString()}</div>` : ''}
        
        <div class="mt-2">
          <button class="btn btn-primary" id="auth-sync-now" ${state.status === 'syncing' ? 'disabled' : ''} style="width: 100%; padding:0.75rem; border-radius:10px;">
            <i class="ti ti-cloud-upload"></i> ${t('cloud.save_sync')}
          </button>
        </div>
        
        <div class="flex gap-1 mt-1" style="flex-wrap:wrap">
          <button class="btn btn-secondary" id="auth-logout" style="flex:1; border-radius:10px;">
            <i class="ti ti-logout"></i> ${t('cloud.logout')}
          </button>
          <button class="btn btn-ghost" id="auth-clear-cloud" style="flex:1; border-radius:10px; color:var(--danger); border:1px solid var(--border);">
            <i class="ti ti-trash"></i> ${t('cloud.clear_cloud')}
          </button>
        </div>
        <div class="flex justify-center mt-1">
          <button class="btn-link" id="auth-delete-account" style="opacity: 0.8; font-size: 0.8rem; color:var(--danger);">
            ${t('cloud.delete_account')}
          </button>
        </div>
        <div class="text-small text-muted mt-1 text-center">${t('cloud.auto_save_warning')}</div>
        <div class="text-center mt-2 auth-account-legal-links" style="font-size:0.75rem; display:flex; justify-content:center; flex-wrap:wrap; gap:0.75rem;">
          <a href="#" class="auth-account-legal-link" data-tab="kvkk" style="color:var(--text-muted); text-decoration:underline; display:inline-flex; align-items:center; gap:4px;">
            <i class="ti ti-shield-check"></i> ${t('legal.tab_kvkk')}
          </a>
          <a href="#" class="auth-account-legal-link" data-tab="terms" style="color:var(--text-muted); text-decoration:underline; display:inline-flex; align-items:center; gap:4px;">
            <i class="ti ti-file-text"></i> ${t('legal.tab_terms')}
          </a>
        </div>
      </div>
    `;
    body.querySelectorAll('.auth-account-legal-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        openLegalModal(link.dataset.tab || 'kvkk');
      });
    });
    body.querySelector('#auth-sync-now').addEventListener('click', () => syncNow());
    body.querySelector('#auth-logout').addEventListener('click', async (e) => {
      const btn = e.target.closest('button');
      btn.disabled = true;
      btn.innerHTML = `<i class="ti ti-loader-2 ti-spin"></i> Lütfen bekleyin...`;
      try {
        showToast('Kalan veriler buluta yükleniyor...', 'info');
        await syncNow();
        await signOut();
        markGuestModeDismissed();
        showToast(t('cloud.logout_done'), 'info');
        closeAuthModal();
      } catch (err) {
        btn.disabled = false;
        btn.innerHTML = `<i class="ti ti-logout"></i> ${t('cloud.logout')}`;
        showToast(t('cloud.err_generic') + err.message, 'error');
      }
    });
    body.querySelector('#auth-clear-cloud').addEventListener('click', async (e) => {
      if (!confirm('DİKKAT: Buluttaki TÜM verileriniz kalıcı olarak silinecektir! (Cihazınızdaki mevcut veriler silinmez). Onaylıyor musunuz?')) return;
      const btn = e.target.closest('button');
      btn.disabled = true;
      btn.innerHTML = `<i class="ti ti-loader-2 ti-spin"></i> Temizleniyor...`;
      try {
        await clearCloudData();
        showToast('Bulut verileri başarıyla temizlendi.', 'success');
      } catch (err) {
        showToast(t('cloud.err_generic') + err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = `<i class="ti ti-trash"></i> ${t('cloud.clear_cloud')}`;
      }
    });
    body.querySelector('#auth-delete-account').addEventListener('click', async () => {
      if (!confirm(t('cloud.delete_account_confirm'))) return;
      try {
        await deleteAccount();
        await clearAllData({ includeUserFeeds: true }).catch(() => {});
        resetSyncState();
        markGuestModeDismissed();
        showToast(t('cloud.logout_done'), 'info');
        closeAuthModal();
      } catch (err) {
        showToast(t('cloud.err_generic') + err.message, 'error');
      }
    });
  };

  render(getSyncState());
  _unsub = onSyncStatus((state) => {
    if (document.getElementById('auth-modal-overlay')) render(state);
  });
}

// ─── Giriş yapılmamış: Giriş / Kayıt / OTP formları ─────────────────────────

function renderAuthForms(body) {
  let mode = 'login';   // 'login' | 'signup' | 'otp'
  let pendingEmail = '';
  let resendCooldown = 0;
  let termsAlreadyAccepted = hasAcceptedLegalTerms();
  let termsChecked = false; // Başlangıçta daima boş (ön işaretli değil)

  const startCooldown = (seconds = 60) => {
    resendCooldown = seconds;
    if (_cooldownTimer) clearInterval(_cooldownTimer);
    _cooldownTimer = setInterval(() => {
      resendCooldown--;
      const resendBtn = body.querySelector('#otp-resend');
      if (resendBtn) {
        if (resendCooldown > 0) {
          resendBtn.disabled = true;
          resendBtn.innerHTML = `<i class="ti ti-clock"></i> ${resendCooldown} ${t('cloud.otp_resend_wait')}`;
        } else {
          resendBtn.disabled = false;
          resendBtn.innerHTML = `<i class="ti ti-rotate-clockwise"></i> ${t('cloud.otp_resend_btn')}`;
          clearInterval(_cooldownTimer);
          _cooldownTimer = null;
        }
      } else {
        clearInterval(_cooldownTimer);
        _cooldownTimer = null;
      }
    }, 1000);
  };

  const render = () => {
    if (mode === 'otp') {
      renderOtpView();
      return;
    }

    const isLogin = mode === 'login';
    body.innerHTML = `
      <!-- 3'lü Avantaj Kartları -->
      <div class="auth-feature-pills">
        <div class="auth-feature-pill">
          <i class="ti ti-cloud-check"></i>
          <span>${t('cloud.pill_cloud')}</span>
        </div>
        <div class="auth-feature-pill">
          <i class="ti ti-sparkles"></i>
          <span>${t('cloud.pill_ai')}</span>
        </div>
        <div class="auth-feature-pill">
          <i class="ti ti-bolt"></i>
          <span>${t('cloud.pill_solver')}</span>
        </div>
      </div>

      <!-- Segment Tabs -->
      <div class="auth-segment-tabs">
        <button type="button" class="auth-segment-tab ${isLogin ? 'active' : ''}" data-mode="login">
          <i class="ti ti-login"></i> ${t('cloud.login_tab') || 'Giriş Yap'}
        </button>
        <button type="button" class="auth-segment-tab ${!isLogin ? 'active' : ''}" data-mode="signup">
          <i class="ti ti-user-plus"></i> ${t('cloud.signup_tab') || 'Kayıt Ol'}
        </button>
      </div>

      <form class="auth-form" id="auth-form" novalidate>
        <div class="form-group">
          <label for="auth-email">
            <span>${t('cloud.email')}</span>
          </label>
          <div class="auth-input-wrap">
            <span class="input-icon"><i class="ti ti-mail"></i></span>
            <input type="email" id="auth-email" autocomplete="email" placeholder="ornek@ciftlik.com" value="${escHtml(pendingEmail)}" required />
          </div>
        </div>

        <div class="form-group">
          <label for="auth-password">
            <span>${t('cloud.password')}</span>
            ${isLogin ? `<button class="btn-link" id="auth-forgot" type="button" style="padding:0; margin:0; font-size:0.78rem;">${t('cloud.forgot')}</button>` : ''}
          </label>
          <div class="auth-input-wrap">
            <span class="input-icon"><i class="ti ti-lock"></i></span>
            <input type="password" id="auth-password" autocomplete="${isLogin ? 'current-password' : 'new-password'}" placeholder="${isLogin ? '••••••••' : 'En az 6 karakter'}" required />
            <button type="button" class="auth-toggle-pwd" id="auth-toggle-pwd" title="Şifreyi Göster/Gizle" tabindex="-1">
              <i class="ti ti-eye"></i>
            </button>
          </div>
        </div>

        <!-- KVKK Aydınlatma Bilgilendirmesi (Onay kutusundan bağımsız şeffaf bilgilendirme) -->
        <div class="auth-kvkk-notice" data-testid="kvkk-disclosure-notice">
          <i class="ti ti-shield-check"></i>
          <span>
            ${t('legal.auth_kvkk_notice', {
              kvkk: `<button type="button" class="auth-legal-link" data-tab="kvkk">${escHtml(t('legal.kvkk_link_text'))}</button>`
            })}
          </span>
        </div>

        ${!termsAlreadyAccepted ? `
        <!-- Kullanım Koşulları & Sorumluluk Reddi Onay Kutusu (Başlangıçta boş) -->
        <div class="auth-terms-box" data-testid="terms-consent-box">
          <label class="auth-terms-label" for="auth-terms-checkbox">
            <input type="checkbox" id="auth-terms-checkbox" class="auth-terms-checkbox" ${termsChecked ? 'checked' : ''} aria-label="${escHtml(t('legal.terms_checkbox_aria'))}" />
            <span>
              ${t('legal.auth_terms_checkbox', {
                terms: `<button type="button" class="auth-legal-link" data-tab="terms">${escHtml(t('legal.read_terms_link'))}</button>`
              })}
            </span>
          </label>
        </div>
        ` : ''}

        <div id="auth-msg" style="min-height:1.2em; margin-bottom:0.5rem;"></div>

        <button type="submit" class="auth-submit-btn" id="auth-submit" ${(!termsAlreadyAccepted && !termsChecked) ? 'disabled' : ''}>
          <i class="ti ${isLogin ? 'ti-login' : 'ti-user-check'}"></i>
          <span>${isLogin ? t('cloud.login_btn') : t('cloud.signup_btn')}</span>
        </button>

        <button type="button" class="btn btn-secondary auth-guest-btn" id="auth-continue-guest" style="width:100%; margin-top:0.65rem; padding:0.72rem; border-radius:10px; display:flex; align-items:center; justify-content:center; gap:0.45rem; font-weight:600;">
          <i class="ti ti-arrow-right"></i>
          <span>${t('cloud.continue_guest')}</span>
        </button>
        <div class="text-center text-muted" style="font-size:0.73rem; margin-top:0.35rem; line-height:1.4;">
          ${t('cloud.continue_guest_hint')}
        </div>
      </form>
    `;

    const msg = body.querySelector('#auth-msg');
    const submitBtn = body.querySelector('#auth-submit');
    const termsCheckbox = body.querySelector('#auth-terms-checkbox');

    const syncSubmitDisabled = () => {
      if (submitBtn) {
        submitBtn.disabled = !termsAlreadyAccepted && !termsChecked;
      }
    };

    const handleAcceptTermsDirectly = () => {
      saveLegalConsent();
      termsAlreadyAccepted = true;
      termsChecked = true;
      if (termsCheckbox) termsCheckbox.checked = true;
      const box = body.querySelector('[data-testid="terms-consent-box"]');
      if (box) box.style.display = 'none';
      if (msg) msg.innerHTML = '';
      syncSubmitDisabled();
    };

    if (termsCheckbox) {
      termsCheckbox.addEventListener('change', (e) => {
        termsChecked = Boolean(e.target.checked);
        if (termsChecked && msg) msg.innerHTML = '';
        syncSubmitDisabled();
      });
    }

    // Şifre Göster/Gizle Toggle
    body.querySelector('#auth-toggle-pwd')?.addEventListener('click', (e) => {
      e.preventDefault();
      const pwdInput = body.querySelector('#auth-password');
      const icon = e.currentTarget.querySelector('i');
      if (pwdInput.type === 'password') {
        pwdInput.type = 'text';
        icon.className = 'ti ti-eye-off';
      } else {
        pwdInput.type = 'password';
        icon.className = 'ti ti-eye';
      }
    });

    body.querySelectorAll('.auth-segment-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const emailInput = body.querySelector('#auth-email');
        if (emailInput) pendingEmail = emailInput.value.trim();
        mode = tab.dataset.mode;
        render();
      });
    });

    body.querySelectorAll('.auth-legal-link').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const targetTab = link.dataset.tab || 'kvkk';
        openLegalModal(targetTab, {
          onAccept: !termsAlreadyAccepted ? handleAcceptTermsDirectly : undefined,
        });
      });
    });

    body.querySelector('#auth-continue-guest')?.addEventListener('click', () => {
      closeAuthModal({ asGuest: true });
    });

    const form = body.querySelector('#auth-form');

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!termsAlreadyAccepted && !termsChecked) {
        msg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-triangle"></i> ${escHtml(t('legal.terms_required_error'))}</span>`;
        return;
      }
      const email = body.querySelector('#auth-email').value.trim();
      const password = body.querySelector('#auth-password').value;
      if (!email || !password) {
        msg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-triangle"></i> ${t('cloud.fill_fields')}</span>`;
        return;
      }
      if (password.length < 6) {
        msg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-triangle"></i> ${t('cloud.password_min')}</span>`;
        return;
      }

      submitBtn.disabled = true;
      submitBtn.innerHTML = `<i class="ti ti-loader-2 ti-spin"></i> Lütfen bekleyin...`;
      msg.innerHTML = '';

      try {
        if (mode === 'login') {
          await signIn(email, password);
          if (!termsAlreadyAccepted) {
            saveLegalConsent();
            termsAlreadyAccepted = true;
          }
          clearGuestModeDismissed();
          showToast(t('cloud.login_success'), 'success');
          closeAuthModal();
          checkAndTriggerOnboarding();
        } else {
          const { needsConfirmation } = await signUp(email, password);
          if (!termsAlreadyAccepted) {
            saveLegalConsent();
            termsAlreadyAccepted = true;
          }
          if (needsConfirmation) {
            pendingEmail = email;
            mode = 'otp';
            render();
            startCooldown(60);
          } else {
            clearGuestModeDismissed();
            showToast(t('cloud.signup_success'), 'success');
            closeAuthModal();
            checkAndTriggerOnboarding();
          }
        }
      } catch (err) {
        const errorText = translateAuthError(err);
        const isAlready = (err?.code === 'user_already_exists') ||
                          (err?.message || '').toLowerCase().includes('already') ||
                          (err?.message || '').toLowerCase().includes('zaten');
        const isUnconfirmed = (err?.message || '').toLowerCase().includes('not confirmed');

        if (isAlready) {
          msg.innerHTML = `
            <div style="background: rgba(239, 68, 68, 0.08); border: 1.5px solid rgba(239, 68, 68, 0.3); border-radius: 12px; padding: 0.75rem 0.9rem; margin-top: 0.25rem;">
              <div style="color: var(--danger, #ef4444); font-weight: 700; display: flex; align-items: center; gap: 0.4rem; font-size: 0.9rem;">
                <i class="ti ti-alert-circle"></i> Bu E-posta Zaten Kayıtlı!
              </div>
              <div style="font-size: 0.82rem; color: var(--text); margin-top: 0.3rem; line-height: 1.45;">
                <strong>${escHtml(email)}</strong> adresi ile açılmış bir hesap bulunmaktadır. Lütfen şifrenizle giriş yapınız.
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="auth-btn-goto-login" style="margin-top: 0.6rem; width: 100%; font-size: 0.85rem; padding: 7px 12px; border-radius: 8px;">
                <i class="ti ti-login"></i> Giriş Yap Sekmesine Geç
              </button>
            </div>
          `;
          body.querySelector('#auth-btn-goto-login')?.addEventListener('click', () => {
            pendingEmail = email;
            mode = 'login';
            render();
            setTimeout(() => {
              body.querySelector('#auth-password')?.focus();
            }, 60);
          });
        } else {
          msg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-circle"></i> ${escHtml(errorText)}</span>`;
          if (isUnconfirmed) {
            msg.innerHTML += `
              <div style="margin-top:0.5rem">
                <button type="button" class="btn btn-secondary btn-sm" id="auth-btn-goto-otp" style="width:100%; font-size:0.85rem; padding:6px 10px; border-radius:8px;">
                  <i class="ti ti-key"></i> ${t('cloud.err_unconfirmed_action')}
                </button>
              </div>
            `;
            body.querySelector('#auth-btn-goto-otp')?.addEventListener('click', () => {
              pendingEmail = email;
              mode = 'otp';
              render();
            });
          }
        }
      } finally {
        syncSubmitDisabled();
        submitBtn.innerHTML = `
          <i class="ti ${isLogin ? 'ti-login' : 'ti-user-check'}"></i>
          <span>${isLogin ? t('cloud.login_btn') : t('cloud.signup_btn')}</span>
        `;
      }
    });

    const forgot = body.querySelector('#auth-forgot');
    if (forgot) forgot.addEventListener('click', async () => {
      const email = body.querySelector('#auth-email').value.trim();
      if (!email) {
        msg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-triangle"></i> ${t('cloud.forgot_need_email')}</span>`;
        return;
      }
      try {
        await resetPassword(email);
        msg.innerHTML = `<span style="color:var(--primary); font-size:0.85rem;"><i class="ti ti-mail-forward"></i> ${t('cloud.reset_sent')}</span>`;
      } catch (err) {
        msg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-circle"></i> ${escHtml(err.message)}</span>`;
      }
    });
  };

  const renderOtpView = () => {
    body.innerHTML = `
      <div class="auth-otp-view" style="text-align:center; padding: 0.5rem 0;">
        <div style="width:64px; height:64px; border-radius:50%; background:rgba(37, 99, 235, 0.1); color:var(--primary, #2563eb); display:flex; align-items:center; justify-content:center; font-size:2rem; margin:0 auto 1rem; border:1px solid rgba(37, 99, 235, 0.2);">
          <i class="ti ti-mail-check"></i>
        </div>
        <h3 style="margin:0 0 0.4rem 0; font-size:1.2rem; font-weight:700; color:var(--text);">${t('cloud.otp_title')}</h3>
        <p class="text-small text-muted" style="margin-bottom:1.5rem; line-height:1.45;">
          <strong style="color:var(--text); font-weight:600;">${escHtml(pendingEmail)}</strong> ${t('cloud.otp_subtitle')}
        </p>
        <form class="auth-form" id="otp-form" novalidate style="margin-top:0;">
          <div class="form-group" style="margin-bottom:1.2rem;">
            <input
              type="text"
              id="auth-otp-code"
              maxlength="6"
              inputmode="numeric"
              autocomplete="one-time-code"
              placeholder="000000"
              style="text-align:center; font-size:2rem; letter-spacing:0.4em; font-weight:700; width:100%; max-width:260px; margin:0 auto; display:block; padding:10px 14px; font-family:var(--font-mono, monospace); border:2px solid var(--primary, #2563eb); border-radius:12px; background:var(--bg-main, #f8fafc); box-shadow:0 2px 10px rgba(37,99,235,0.1);"
              required
              autofocus
            />
          </div>
          <div id="otp-msg" class="text-small" style="min-height:1.2em; margin-bottom:0.75rem;"></div>
          <button type="submit" class="auth-submit-btn" id="otp-submit">
            <i class="ti ti-check"></i>
            <span>${t('cloud.otp_verify_btn')}</span>
          </button>
        </form>
        <div class="flex justify-between items-center mt-2" style="font-size:0.85rem; border-top:1px solid var(--border); padding-top:0.85rem;">
          <button class="btn-link" id="otp-resend" type="button" style="padding:0; text-decoration:none; font-weight:500;" ${resendCooldown > 0 ? 'disabled' : ''}>
            ${resendCooldown > 0
              ? `<i class="ti ti-clock"></i> ${resendCooldown} ${t('cloud.otp_resend_wait')}`
              : `<i class="ti ti-rotate-clockwise"></i> ${t('cloud.otp_resend_btn')}`}
          </button>
          <button class="btn-link" id="otp-back" type="button" style="color:var(--text-muted); padding:0; text-decoration:none; font-weight:500;">
            <i class="ti ti-arrow-left"></i> ${t('cloud.otp_back')}
          </button>
        </div>
      </div>
    `;

    const otpInput = body.querySelector('#auth-otp-code');
    const otpForm = body.querySelector('#otp-form');
    const otpMsg = body.querySelector('#otp-msg');
    const otpSubmit = body.querySelector('#otp-submit');
    const resendBtn = body.querySelector('#otp-resend');
    const backBtn = body.querySelector('#otp-back');

    otpInput.focus();

    otpInput.addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 6);
      if (e.target.value.length === 6) {
        otpSubmit.click();
      }
    });

    otpForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = otpInput.value.trim();
      if (!code || code.length < 6) {
        otpMsg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-triangle"></i> ${t('cloud.otp_placeholder')}</span>`;
        return;
      }

      otpSubmit.disabled = true;
      otpSubmit.innerHTML = `<i class="ti ti-loader-2 ti-spin"></i> Doğrulanıyor...`;
      otpMsg.innerHTML = '';
      try {
        await verifyOtp(pendingEmail, code, 'signup');
        clearGuestModeDismissed();
        showToast(t('cloud.otp_success'), 'success');
        closeAuthModal();
        checkAndTriggerOnboarding();
      } catch (err) {
        otpMsg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-circle"></i> ${escHtml(translateAuthError(err))}</span>`;
        otpSubmit.disabled = false;
        otpSubmit.innerHTML = `<i class="ti ti-check"></i> <span>${t('cloud.otp_verify_btn')}</span>`;
        otpInput.focus();
        otpInput.select();
      }
    });

    resendBtn.addEventListener('click', async () => {
      if (resendCooldown > 0) return;
      resendBtn.disabled = true;
      otpMsg.innerHTML = `<span class="text-muted"><i class="ti ti-loader-2 ti-spin"></i> Gönderiliyor...</span>`;
      try {
        await resendOtp(pendingEmail, 'signup');
        otpMsg.innerHTML = `<span style="color:var(--primary); font-size:0.85rem;"><i class="ti ti-check"></i> ${t('cloud.otp_resend_success')}</span>`;
        startCooldown(60);
      } catch (err) {
        otpMsg.innerHTML = `<span style="color:var(--danger); font-size:0.85rem;"><i class="ti ti-alert-circle"></i> ${escHtml(translateAuthError(err))}</span>`;
        resendBtn.disabled = false;
      }
    });

    backBtn.addEventListener('click', () => {
      if (_cooldownTimer) { clearInterval(_cooldownTimer); _cooldownTimer = null; }
      mode = 'signup';
      render();
    });
  };

  render();
}

/** Supabase'in yaygın İngilizce hata mesajlarını anlaşılır metne çevirir. */
function translateAuthError(err) {
  const m = (err?.message || '').toLowerCase();
  const c = (err?.code || '').toLowerCase();
  if (c === 'user_already_exists' || m.includes('already registered') || m.includes('already been registered') || m.includes('zaten mevcut') || m.includes('zaten kayıtlı')) {
    return t('cloud.err_already') || 'Bu e-posta zaten kayıtlı. Giriş yapmayı deneyin.';
  }
  if (m.includes('invalid login') || m.includes('invalid credentials')) return t('cloud.err_invalid_login');
  if (m.includes('otp') || m.includes('token') || (m.includes('invalid') && m.includes('code'))) return t('cloud.err_invalid_otp');
  if (m.includes('email') && (m.includes('confirm') || m.includes('not confirmed'))) return t('cloud.signup_confirm');
  return err?.message || t('cloud.err_generic');
}
