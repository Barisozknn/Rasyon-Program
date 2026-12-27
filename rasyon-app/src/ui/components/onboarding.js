/**
 * Onboarding Wizard — FAZ 7C
 *
 * İlk ziyarette açılan 5 adımlı rehber modal.
 * localStorage'daki 'onboarding_done' flag'ı kontrol eder.
 * Kullanıcı "Başla" diyene kadar her sayfayı yüklediğinde açılmaz — sadece ilk ziyarette.
 */

import { t } from '../i18n.js';
import { getSyncState } from '../../data/sync/syncManager.js';

const KEY = 'onboarding_done_v1';

// İçerik i18n'den (onboard.s{n}_title/desc/tip) — render anında çözülür
const STEP_ICONS = ['ti-clipboard-list', 'ti-leaf', 'ti-scale', 'ti-chart-bar', 'ti-report-analytics', 'ti-sparkles', 'ti-bulb', 'ti-cloud'];

function getStorageKey(userId) {
  const uid = userId || getSyncState()?.user?.id;
  return uid ? `onboarding_done_${uid}` : KEY;
}

export function shouldShowOnboarding(userId) {
  try {
    const key = getStorageKey(userId);
    return !localStorage.getItem(key);
  } catch {
    return false;
  }
}

export function markOnboardingDone(userId) {
  try {
    const key = getStorageKey(userId);
    localStorage.setItem(key, '1');
    localStorage.setItem(KEY, '1');
  } catch { /* ignore */ }
}

export function resetOnboarding(userId) {
  try {
    const key = getStorageKey(userId);
    localStorage.removeItem(key);
    localStorage.removeItem(KEY);
  } catch { /* ignore */ }
}

/**
 * Onboarding modalını oluşturur ve DOM'a ekler.
 * @param {function} [onDone] — kullanıcı tamamladığında çağrılır
 * @param {object} [options] — { isReplay: boolean }
 */
export function showOnboarding(onDone, options = {}) {
  // Zaten açık mı?
  if (document.getElementById('onboarding-modal')) return;

  // Giriş modalı hala DOM'daysa (kapanma animasyonu vb.), kapanmasını bekleyelim
  if (document.getElementById('auth-modal-overlay')) {
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;
      if (!document.getElementById('auth-modal-overlay')) {
        clearInterval(interval);
        showOnboarding(onDone, options);
      } else if (attempts > 30) {
        clearInterval(interval);
      }
    }, 100);
    return;
  }

  let currentStep = 0;

  const overlay = document.createElement('div');
  overlay.id = 'onboarding-modal';
  overlay.style.cssText = `
    position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;
    display:flex;align-items:center;justify-content:center;padding:16px
  `;

  const card = document.createElement('div');
  card.style.cssText = `
    background:var(--surface);border-radius:12px;max-width:520px;width:100%;
    box-shadow:0 8px 40px rgba(0,0,0,.25);overflow:hidden
  `;

  function render() {
    const n = currentStep + 1;
    const icon = STEP_ICONS[currentStep];
    const title = t(`onboard.s${n}_title`);
    const desc = t(`onboard.s${n}_desc`);
    const tip = t(`onboard.s${n}_tip`);
    const isLast = currentStep === STEP_ICONS.length - 1;
    const dots = STEP_ICONS.map((_, i) =>
      `<span style="display:inline-block;width:${i === currentStep ? '18px' : '8px'};height:8px;border-radius:999px;
       margin:0 3px;transition:all .2s ease;background:${i === currentStep ? 'var(--amber, #f59e0b)' : 'var(--border)'}"></span>`
    ).join('');

    card.innerHTML = `
      <div style="background:radial-gradient(circle at 85% 18%, rgba(245,158,11,0.26) 0%, transparent 48%), linear-gradient(135deg,#091930 0%,#0f2747 52%,#059669 100%);padding:24px;color:#fff;text-align:center;border-bottom:2px solid #f59e0b">
        <div style="font-size:46px;line-height:1.2;color:#fbbf24"><i class="ti ${icon}"></i></div>
        <h2 style="margin:8px 0 0;font-size:20px;font-weight:700">${title}</h2>
        <div style="margin-top:8px;font-size:13px;opacity:.85">
          ${n} / ${STEP_ICONS.length}
        </div>
      </div>

      <div style="padding:24px">
        <p style="font-size:15px;line-height:1.6;color:var(--text);margin:0 0 16px">${desc}</p>
        <div style="background:var(--amber-soft);border-left:3.5px solid var(--amber);border-radius:6px;padding:10px 14px;font-size:13px;color:var(--text)">
          <i class="ti ti-bulb" style="color:var(--amber-dark)"></i> <b>${t('onboard.tip')}</b> ${tip}
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:24px">
          <div>${dots}</div>
          <div style="display:flex;gap:8px">
            ${currentStep > 0
              ? `<button id="ob-prev" class="btn btn-secondary btn-sm">${t('onboard.back')}</button>`
              : ''}
            <button id="ob-skip" class="btn btn-secondary btn-sm" style="color:var(--text-muted)">
              ${t('onboard.skip')}
            </button>
            <button id="ob-next" class="btn ${isLast ? 'btn-accent' : 'btn-primary'} btn-sm">
              ${isLast ? t('onboard.start') : t('onboard.next')}
            </button>
          </div>
        </div>
      </div>
    `;

    card.querySelector('#ob-next').onclick = () => {
      if (isLast) finish();
      else { currentStep++; render(); }
    };
    card.querySelector('#ob-skip').onclick = finish;
    card.querySelector('#ob-prev')?.addEventListener('click', () => {
      currentStep--;
      render();
    });
  }

  function finish() {
    markOnboardingDone();
    overlay.remove();
    onDone?.();
  }

  overlay.appendChild(card);
  try {
    render();
    document.body.appendChild(overlay);
  } catch (err) {
    console.error('[onboarding] Render error:', err);
    overlay.remove();
  }
}
