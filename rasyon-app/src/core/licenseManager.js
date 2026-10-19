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
    let userEmail = syncUser?.email;

    if (!userId) {
      const { data: sessionData } = await supabase.auth.getSession();
      userId = sessionData?.session?.user?.id;
      userEmail = sessionData?.session?.user?.email;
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

      const userTrialKey = userId ? `rasyometri_trial_used_${userId}` : null;
      const userEmailKey = userEmail ? `rasyometri_trial_used_email_${userEmail.toLowerCase().trim()}` : null;
      const isTrialUsedInStorage = (userTrialKey && typeof localStorage !== 'undefined' && localStorage.getItem(userTrialKey) === 'true') ||
                                   (userEmailKey && typeof localStorage !== 'undefined' && localStorage.getItem(userEmailKey) === 'true') ||
                                   (typeof localStorage !== 'undefined' && localStorage.getItem('rasyometri_trial_used') === 'true');

      const hasUsedTrial = Boolean(data.has_used_trial) || isTrialUsedInStorage || Boolean(_state.hasUsedTrial);
      if (hasUsedTrial && typeof localStorage !== 'undefined') {
        try {
          if (userId) localStorage.setItem(`rasyometri_trial_used_${userId}`, 'true');
          if (userEmail) localStorage.setItem(`rasyometri_trial_used_email_${userEmail.toLowerCase().trim()}`, 'true');
          localStorage.setItem('rasyometri_trial_used', 'true');
        } catch (e) {}
      }

      _state = {
        isPro: Boolean(data.is_pro),
        plan: data.plan || (data.is_pro ? 'pro' : 'free'),
        validUntil: data.valid_until || null,
        remainingDays,
        hasUsedTrial,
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
 * @returns {Promise<{success: boolean, message: string, isTrialAlreadyUsed?: boolean}>}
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
          if (syncUser?.email) localStorage.setItem(`rasyometri_trial_used_email_${syncUser.email.toLowerCase().trim()}`, 'true');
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

  const rawMsg = data?.message || '';
  const isTrialAlreadyUsed = isTrial && (
    rawMsg.includes('daha önce') ||
    rawMsg.includes('kullanılmış') ||
    rawMsg.includes('kullandınız') ||
    rawMsg.includes('already used') ||
    rawMsg.includes('already redeemed') ||
    rawMsg.includes('deneme kodu')
  );

  if (isTrialAlreadyUsed) {
    _state.hasUsedTrial = true;
    try {
      const syncUser = getSyncState()?.user;
      if (typeof localStorage !== 'undefined') {
        if (syncUser?.id) localStorage.setItem(`rasyometri_trial_used_${syncUser.id}`, 'true');
        if (syncUser?.email) localStorage.setItem(`rasyometri_trial_used_email_${syncUser.email.toLowerCase().trim()}`, 'true');
        localStorage.setItem('rasyometri_trial_used', 'true');
      }
    } catch (e) {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('rasyon:trial-already-used', {
        detail: { code: cleanInput, message: rawMsg }
      }));
    }
  }

  let errorMsg = t('pro.invalid_code');
  if (rawMsg) {
    if (rawMsg.includes('e-posta') || rawMsg.includes('email')) {
      errorMsg = t('pro.trial_email_already_used') || rawMsg;
    } else if (rawMsg.includes('daha önce kullandınız') || rawMsg.includes('already used')) {
      errorMsg = t('pro.trial_already_used');
    } else if (rawMsg.includes('daha önce kullanılmıştır') || rawMsg.includes('already redeemed')) {
      errorMsg = isTrial ? (t('pro.trial_already_used') || rawMsg) : t('pro.code_already_redeemed');
    } else if (rawMsg.includes('oturum açmalısınız') || rawMsg.includes('log in')) {
      errorMsg = t('pro.login_req_license');
    } else if (rawMsg.includes('Geçersiz lisans kodu')) {
      errorMsg = t('pro.invalid_code');
    } else {
      errorMsg = rawMsg;
    }
  }

  return {
    success: false,
    message: errorMsg,
    isTrialAlreadyUsed: Boolean(isTrialAlreadyUsed),
  };
}

/**
 * Kullanıcının daha önce PRO olup süresinin dolup dolmadığını döndürür.
 * @returns {boolean}
 */
export function hasExpiredPro() {
  if (_state.isPro) return false;
  return Boolean(_state.validUntil || _state.hasUsedTrial || _state.plan === 'expired');
}

const FEATURE_LIMITS = {
  farm: 1,
  farms: 1,
  herdGroups: 3,
  group: 3,
  animalProfiles: 3,
  animal_profile: 3,
  profile: 3,
  rations: 3,
  ration: 3,
  userFeeds: 3,
  feed: 3,
  fieldObservations: 1,
  observation: 1,
  solver: 3,
  optimization: 3,
  ai: 2,
  reports: 0,
  pdf: 0,
  excel: 0,
};

/**
 * Özelliğe ve mevcut kayıt sayısına göre uygun kota veya süre bitimi mesajını döndürür.
 * @param {string} feature
 * @param {number} [count=0]
 * @returns {string}
 */
export function getQuotaMessage(feature, count = 0) {
  const limit = FEATURE_LIMITS[feature] ?? 0;
  const isExpired = hasExpiredPro() || (count > limit);

  switch (feature) {
    case 'farm':
    case 'farms':
      return isExpired ? t('pro.expired_farm_msg', { count: count || 1 }) : t('pro.quota_farm_msg');
    case 'herdGroups':
    case 'group':
      return isExpired ? t('pro.expired_group_msg', { count: count || 3 }) : t('pro.quota_group_msg');
    case 'animalProfiles':
    case 'animal_profile':
    case 'profile':
      return isExpired ? t('pro.expired_profile_msg', { count: count || 3 }) : t('pro.quota_profile_msg');
    case 'rations':
    case 'ration':
      return isExpired ? t('pro.expired_ration_msg', { count: count || 3 }) : t('pro.quota_ration_msg');
    case 'userFeeds':
    case 'feed':
      return isExpired ? t('pro.expired_feed_msg', { count: count || 3 }) : t('pro.quota_feed_msg');
    case 'fieldObservations':
    case 'observation':
      return isExpired ? t('pro.expired_obs_msg', { count: count || 1 }) : t('pro.quota_obs_msg');
    case 'solver':
    case 'optimization':
      return isExpired ? t('pro.expired_solver_msg') : t('pro.quota_solver_msg');
    case 'ai':
      return isExpired ? t('pro.expired_ai_msg') : t('pro.quota_ai_msg');
    case 'reports':
    case 'pdf':
    case 'excel':
      return isExpired ? t('pro.expired_reports_msg') : (feature === 'excel' ? t('pro.excel_msg') : t('pro.pdf_msg'));
    default:
      return t('pro.quota_desc');
  }
}

/**
 * Özelliğe göre kota başlığını döndürür.
 * @param {string} feature
 * @returns {string}
 */
export function getQuotaTitle(feature) {
  switch (feature) {
    case 'farm':
    case 'farms':
      return t('pro.quota_farm_title');
    case 'herdGroups':
    case 'group':
      return t('pro.quota_group_title');
    case 'animalProfiles':
    case 'animal_profile':
    case 'profile':
      return t('pro.quota_profile_title');
    case 'rations':
    case 'ration':
      return t('pro.quota_ration_title');
    case 'userFeeds':
    case 'feed':
      return t('pro.quota_feed_title');
    case 'fieldObservations':
    case 'observation':
      return t('pro.quota_obs_title');
    case 'solver':
    case 'optimization':
      return t('pro.quota_solver_title');
    case 'ai':
      return t('pro.quota_ai_title');
    case 'reports':
    case 'pdf':
    case 'excel':
      return t('pro.reports_title');
    default:
      return t('pro.quota_title');
  }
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
