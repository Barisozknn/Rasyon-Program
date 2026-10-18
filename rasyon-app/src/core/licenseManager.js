/**
 * RasyoMetri — Lisans ve Kota Yöneticisi (licenseManager.js)
 * 
 * PRO lisans durumunu, kalan günleri, günlük AI ve GLPK solver kotalarını yönetir.
 * Çevrimdışı (offline) önbellekleme desteği sunar ve kota aşımlarında ProModal'ı tetikler.
 */

import { getSupabaseClient } from '../data/sync/supabaseClient.js';
import { getSyncState } from '../data/sync/syncManager.js';
import { openProModal } from '../ui/components/proModal.js';
import { t } from '../ui/i18n.js';

const CACHE_KEY = 'rasyon_license_cache';

let _state = {
  isPro: false,
  plan: 'free',
  validUntil: null,
  remainingDays: 0,
  hasUsedTrial: false,
  dailyUsage: {
    daily_solver_count: 0,
    daily_ai_count: 0,
    solver_limit: 3,
    ai_limit: 2,
    can_solve: true,
    can_ask_ai: true,
  },
  lastFetchedAt: null,
};

// Başlangıçta localStorage'dan önbelleği yükle
try {
  if (typeof localStorage !== 'undefined') {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && typeof parsed === 'object') {
        _state = { ..._state, ...parsed };
        _state.hasUsedTrial = Boolean(parsed.hasUsedTrial);
        // Tarih geçerlilik kontrolü
        if (_state.validUntil) {
          const diffMs = new Date(_state.validUntil).getTime() - Date.now();
          _state.remainingDays = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
          _state.isPro = _state.remainingDays > 0;
        }
      }
    }
  }
} catch (e) {
  console.warn('License cache okunamadı:', e);
}

/**
 * Mevcut lisans durumunu döndürür.
 */
export function getLicenseState() {
  return { ..._state };
}

/**
 * Kullanıcının PRO olup olmadığını döndürür.
 */
export function isUserPro() {
  return Boolean(_state.isPro);
}

/**
 * Kalan lisans günü sayısını döndürür.
 */
export function getRemainingDays() {
  return _state.remainingDays || 0;
}

/**
 * Günlük kullanım ve kotaları döndürür.
 */
export function getDailyQuota() {
  return { ..._state.dailyUsage };
}

/**
 * Canlı veritabanından lisans durumunu ve günlük sayaçları çeker.
 * @returns {Promise<object>}
 */
export async function fetchLicenseStatus() {
  try {
    const supabase = await getSupabaseClient();
    if (!supabase) return _state;

    const syncUser = getSyncState()?.user;
    let userId = syncUser?.id;

    if (!userId) {
      const { data: sessionData } = await supabase.auth.getSession();
      userId = sessionData?.session?.user?.id;
    }

    if (!userId) {
      // Giriş yapılmamışsa varsayılan Free durumu
      _state.isPro = false;
      _state.plan = 'free';
      _state.validUntil = null;
      _state.remainingDays = 0;
      _state.dailyUsage.solver_limit = 3;
      _state.dailyUsage.ai_limit = 2;
      return _state;
    }

    const { data, error } = await supabase.rpc('get_daily_usage', { p_user_id: userId });
    if (error) {
      console.warn('get_daily_usage RPC hatası:', error);
      return _state;
    }

    if (data && data.success) {
      let remainingDays = 0;
      if (data.valid_until) {
        const diffMs = new Date(data.valid_until).getTime() - Date.now();
        remainingDays = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      }

      const hasUsedTrial = Boolean(data.has_used_trial);
      if (hasUsedTrial && typeof localStorage !== 'undefined' && userId) {
        try {
          localStorage.setItem(`rasyometri_trial_used_${userId}`, 'true');
          localStorage.setItem('rasyometri_trial_used', 'true');
        } catch (e) {}
      }

      _state = {
        isPro: Boolean(data.is_pro),
        plan: data.plan || (data.is_pro ? 'pro' : 'free'),
        validUntil: data.valid_until || null,
        remainingDays,
        hasUsedTrial: hasUsedTrial || _state.hasUsedTrial,
        dailyUsage: {
          daily_solver_count: data.daily_solver_count ?? 0,
          daily_ai_count: data.daily_ai_count ?? 0,
          solver_limit: data.solver_limit ?? (data.is_pro ? -1 : 3),
          ai_limit: data.ai_limit ?? (data.is_pro ? 30 : 2),
          can_solve: data.can_solve ?? true,
          can_ask_ai: data.can_ask_ai ?? true,
        },
        lastFetchedAt: Date.now(),
      };

      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(CACHE_KEY, JSON.stringify(_state));
        }
      } catch (err) {
        /* ignore */
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('rasyon:license-updated', { detail: _state }));
      }
    }
  } catch (err) {
    console.error('fetchLicenseStatus hatası:', err);
  }

  return _state;
}

/**
 * Yeni lisans kodunu aktif eder (Stacking / Süre biriktirir).
 * @param {string} code
 * @returns {Promise<{success: boolean, message: string}>}
 */
export async function activateLicenseCode(code) {
  if (!code || !code.trim()) {
    return { success: false, message: t('pro.enter_valid_code') || 'Lütfen geçerli bir lisans kodu giriniz.' };
  }

  const supabase = await getSupabaseClient();
  if (!supabase) {
    return { success: false, message: t('pro.cloud_conn_error') || 'Bulut bağlantısı kurulamadı. Lütfen internet bağlantınızı kontrol ediniz.' };
  }

  const cleanInput = code.trim();
  const { data, error } = await supabase.rpc('activate_license_code', {
    p_code: cleanInput,
  });

  if (error) {
    return { success: false, message: error.message || t('pro.activation_failed') };
  }

  const normClean = cleanInput.toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/\s+/g, '');
  const isTrial = (normClean === 'RASYOMETRI7');

  if (data && data.success) {
    if (isTrial) {
      _state.hasUsedTrial = true;
      try {
        const syncUser = getSyncState()?.user;
        if (typeof localStorage !== 'undefined') {
          if (syncUser?.id) localStorage.setItem(`rasyometri_trial_used_${syncUser.id}`, 'true');
          localStorage.setItem('rasyometri_trial_used', 'true');
        }
      } catch (e) {}
    }

    await fetchLicenseStatus();
    const successMsg = data.duration_days
      ? t('pro.activation_success_days', { days: data.duration_days, plan: (data.plan || 'PRO').toUpperCase() })
      : (data.message || t('pro.activation_success'));

    return {
      success: true,
      message: successMsg,
      validUntil: data.valid_until,
      durationDays: data.duration_days,
    };
  }

  if (isTrial && data?.message && (data.message.includes('daha önce kullandınız') || data.message.includes('already used'))) {
    _state.hasUsedTrial = true;
    try {
      const syncUser = getSyncState()?.user;
      if (typeof localStorage !== 'undefined') {
        if (syncUser?.id) localStorage.setItem(`rasyometri_trial_used_${syncUser.id}`, 'true');
        localStorage.setItem('rasyometri_trial_used', 'true');
      }
    } catch (e) {}
  }

  let errorMsg = t('pro.invalid_code');
  if (data?.message) {
    if (data.message.includes('daha önce kullandınız') || data.message.includes('already used')) {
      errorMsg = t('pro.trial_already_used');
    } else if (data.message.includes('daha önce kullanılmıştır') || data.message.includes('already redeemed')) {
      errorMsg = t('pro.code_already_redeemed');
    } else if (data.message.includes('oturum açmalısınız') || data.message.includes('log in')) {
      errorMsg = t('pro.login_req_license');
    } else if (data.message.includes('Geçersiz lisans kodu')) {
      errorMsg = t('pro.invalid_code');
    } else {
      errorMsg = data.message;
    }
  }

  return {
    success: false,
    message: errorMsg,
  };
}

/**
 * Kota aşımlarında veya kilitli bir özelliğe tıklandığında PRO Tanıtım Penceresini açar.
 * @param {object} [opts]
 */
export function triggerProModal(opts = {}) {
  openProModal(opts);
}

// Oturum veya senkron durumu değiştiğinde lisansı tazele
if (typeof window !== 'undefined') {
  window.addEventListener('rasyon:sync-auth', () => {
    fetchLicenseStatus();
  });
  window.addEventListener('rasyon:quota-exceeded', (ev) => {
    const detail = ev.detail || {};
    triggerProModal({
      title: t('pro.quota_title'),
      message: detail.message || t('pro.quota_desc'),
      feature: detail.feature || 'quota',
    });
  });
}
