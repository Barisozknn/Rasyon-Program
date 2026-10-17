/**
 * RasyoMetri — Backend Köprüsü (backendBridge.js)
 * 
 * Frontend ile Supabase Edge Functions (solve-ration, ask-ai) ve 
 * PostgreSQL kota tetikleyicileri (Triggers) arasındaki iletişimi yönetir.
 * 
 * Kota aşıldığında veya yetki hatasında ProModal'ı devreye sokar.
 * Test ve çevrimdışı ortamlarda yerel motorlara güvenli fallback sağlar.
 */

import { getSupabaseClient } from '../data/sync/supabaseClient.js';
import { getSyncState } from '../data/sync/syncManager.js';
import { triggerProModal, fetchLicenseStatus } from './licenseManager.js';
import { t } from '../ui/i18n.js';

let _forceLocalSolver = false;
let _lastSolverIncrementTime = 0;

/**
 * Test veya çevrimdışı senaryolarda yerel çözücüyü zorlamak için kullanılır.
 */
export function setForceLocalSolver(force) {
  _forceLocalSolver = Boolean(force);
}

/**
 * Sunucu taraflı Edge Function çözücünün kullanılıp kullanılamayacağını kontrol eder.
 */
export function shouldUseBackendSolver() {
  if (typeof process !== 'undefined' && Boolean(process.versions?.node)) return false; // Node.js test ortamı
  return true;
}

/**
 * LP Problemini Supabase Edge Function ('solve-ration') üzerinden sunucuda çözer.
 * Seçenek 2 (Full Cloud): Tarayıcıda yerel çözücü fallback'i kapatılmıştır.
 * Çözüm için internet bağlantısı ve bulut zorunludur.
 * 
 * @param {object} lp - buildRationLP çıktısı
 * @param {object} [opts] - msglev, presol, tmlim
 * @param {function} [localFallbackFn] - Yerel çözücü fonksiyonu (sadece Node testleri için)
 * @returns {Promise<object>}
 */
export async function solveRationBackend(lp, opts = {}, localFallbackFn = null) {
  // Test ortamı (Node.js Vitest): yerel çözücü fonksiyonunu kullan
  if (typeof process !== 'undefined' && Boolean(process.versions?.node)) {
    if (localFallbackFn) {
      return await localFallbackFn(lp, opts);
    }
    throw new Error('Çözücü motoru hazır değil.');
  }

  // Tarayıcı ortamı (Seçenek 2: Full Cloud Enforced)
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Optimizasyon motoruna bağlanılamadı. Lütfen internet bağlantınızı kontrol ediniz.');
  }

  // Giriş yapmış kullanıcıyı al
  let userId = getSyncState()?.user?.id;
  if (!userId) {
    const { data: sessionData } = await supabase.auth.getSession();
    userId = sessionData?.session?.user?.id;
  }

  // Hesap bağlamayan kullanıcı optimizasyon çalıştıramaz (zorunlu hesap girişi)
  if (!userId) {
    const { openAuthModal } = await import('../ui/components/authPanel.js');
    const { showToast } = await import('../ui/utils.js');
    showToast('Rasyon optimizasyonu için lütfen hesabınıza giriş yapınız.', 'warn');
    openAuthModal({
      mandatory: true,
      message: 'Rasyon optimizasyonu çalıştırmak ve günlük 3 ücretsiz çözüm hakkınızı kullanabilmek için lütfen hesabınıza giriş yapın.'
    });
    throw new Error('Rasyon optimizasyonu için hesap girişi zorunludur.');
  }

  const now = Date.now();
  // Tek bir kullanıcı tıklaması içindeki tekrarlı alt-çözümler (warm-start, undef retry, soft-relax, KMT fill-correction, CNCPS)
  // aynı formülasyon oturumu sayılır. Zaten izin alınmış oturumun alt adımları yerel çözücüde anında çözülür.
  const isSubSolve = (now - _lastSolverIncrementTime) < 3500;
  if (isSubSolve) {
    let solverFn = localFallbackFn;
    if (!solverFn) {
      const { solveLPLocal } = await import('../solver/glpkSolver.js');
      solverFn = solveLPLocal;
    }
    return await solverFn(lp, opts);
  }
  _lastSolverIncrementTime = now;

  try {
    // 1. Yeni formülasyon için Supabase Edge Function ('solve-ration') üzerinden yetki ve kota doğrulaması yap
    const { data: edgeResult, error: edgeError } = await supabase.functions.invoke('solve-ration', {
      body: { lp, opts }
    });

    if (edgeError) {
      let errBody = null;
      try {
        if (edgeError.context && typeof edgeError.context.json === 'function') {
          errBody = await edgeError.context.json();
        }
      } catch (_) {}

      const errCode = errBody?.code || '';
      const errMsg = errBody?.error || edgeError.message || 'Optimizasyon sırasında sunucu hatası oluştu.';

      if (errCode === 'SOLVER_LIMIT_REACHED' || errMsg.includes('Bugünkü optimizasyon hakkınız doldu')) {
        triggerProModal({
          feature: 'solver',
          title: t('pro.quota_solver_title'),
          message: t('pro.quota_solver_msg'),
        });
        throw new Error(t('pro.quota_solver_msg'));
      }

      if (errCode === 'SCIENCE_MODEL_PRO_REQUIRED' || errMsg.includes('PRO lisans') || errMsg.includes('CNCPS')) {
        triggerProModal({
          feature: 'science',
          title: t('pro.science_title'),
          message: t('pro.science_msg'),
        });
        throw new Error(t('pro.science_msg'));
      }

      if (errCode === 'AUTH_REQUIRED' || errMsg.includes('hesabınıza giriş')) {
        const { openAuthModal } = await import('../ui/components/authPanel.js');
        const { showToast } = await import('../ui/utils.js');
        showToast('Rasyon optimizasyonu için lütfen hesabınıza giriş yapınız.', 'warn');
        openAuthModal({
          mandatory: true,
          message: 'Rasyon optimizasyonu çalıştırmak için lütfen hesabınıza giriş yapın.'
        });
        throw new Error('Rasyon optimizasyonu için hesap girişi zorunludur.');
      }

      throw new Error(errMsg);
    }

    if (edgeResult && (edgeResult.success || edgeResult.status !== undefined)) {
      fetchLicenseStatus().catch(() => {});

      // 1. Sunucu doğrudan tam çözüm nesnesi döndüyse
      if (edgeResult.status !== undefined && edgeResult.vars !== undefined) {
        return edgeResult;
      }

      // 2. Sunucu yetkilendirme yaptıysa (Edge Function Gatekeeper), çözümü yerel GLPK motorunda anında hesapla
      let solverFn = localFallbackFn;
      if (!solverFn) {
        const { solveLPLocal } = await import('../solver/glpkSolver.js');
        solverFn = solveLPLocal;
      }

      const solution = await solverFn(lp, opts);
      if (solution) {
        solution.quota = edgeResult.quota;
        return solution;
      }

      throw new Error('Yerel optimizasyon motoru çözüm üretemedi.');
    }

    throw new Error('Sunucudan geçersiz optimizasyon yanıtı alındı.');
  } catch (err) {
    if (err.message && (
      err.message.includes('Bugünkü optimizasyon hakkınız doldu') ||
      err.message.includes('CNCPS') ||
      err.message.includes('PRO lisans') ||
      err.message.includes('hesabınıza giriş') ||
      err.message.includes('hesap girişi') ||
      err.message.includes('İleri bilimsel modeller')
    )) {
      throw err;
    }

    // Ağ veya Edge Function geçici hatasında doğrudan Supabase RPC ile güvenli doğrulama fallback'i
    try {
      const { data: isProRpc } = await supabase.rpc('is_user_pro', { p_uid: userId });
      const isPro = Boolean(isProRpc);

      const isCncps = Boolean(opts?.isCncps || lp?._meta?.isCncps || lp?.isCncps);
      const scienceModel = String(opts?.scienceModel || lp?._meta?.scienceModel || lp?.scienceModel || '');
      const isAdvancedModel = isCncps || scienceModel === 'NASEM2021' || scienceModel === 'INRA2018';

      if (isAdvancedModel && !isPro) {
        triggerProModal({
          feature: 'science',
          title: t('pro.science_title'),
          message: t('pro.science_msg'),
        });
        throw new Error(t('pro.science_msg') || 'İleri bilimsel modeller PRO lisans gerektirir.');
      }

      if (!isPro) {
        const { data: usageData } = await supabase.rpc('get_daily_usage', { p_user_id: userId });
        const dailyCount = usageData?.daily_solver_count ?? 0;
        if (dailyCount >= 3) {
          triggerProModal({
            feature: 'solver',
            title: t('pro.quota_solver_title'),
            message: t('pro.quota_solver_msg'),
          });
          throw new Error(t('pro.quota_solver_msg') || 'Bugünkü optimizasyon hakkınız doldu (3/3).');
        }
      }

      // Sayaç artır (yalnızca yeni bir formülasyon oturumu ise)
      if (!isSubSolve) {
        await supabase.rpc('increment_daily_usage', { p_user_id: userId, p_type: 'solver' });
      }
      fetchLicenseStatus().catch(() => {});

      let solverFn = localFallbackFn;
      if (!solverFn) {
        const { solveLPLocal } = await import('../solver/glpkSolver.js');
        solverFn = solveLPLocal;
      }
      return await solverFn(lp, opts);
    } catch (fallbackErr) {
      if (fallbackErr.message && (
        fallbackErr.message.includes('Bugünkü optimizasyon hakkınız doldu') ||
        fallbackErr.message.includes('CNCPS') ||
        fallbackErr.message.includes('PRO lisans') ||
        fallbackErr.message.includes('İleri bilimsel modeller')
      )) {
        throw fallbackErr;
      }
      throw new Error('Optimizasyon sırasında bir hata oluştu: ' + err.message);
    }
  }
}

/**
 * Supabase senkronizasyonu sırasında tetikleyicilerden (Trigger) gelen kota hatalarını inceler.
 * @param {string} errorMessage
 * @param {string} [table]
 * @returns {boolean} Kota hatası yakalandıysa true
 */
export function handleDatabaseQuotaError(errorMessage, table = '') {
  if (!errorMessage || typeof errorMessage !== 'string') return false;

  if (errorMessage.includes('KOTA_ASILDI')) {
    let title = 'Kayıt Sınırı Aşıldı';
    let cleanMessage = errorMessage.replace(/.*exception:\s*/i, '').replace(/\(KOTA_ASILDI\).*/i, '').trim();

    if (table.includes('ration') || errorMessage.includes('rasyon')) {
      title = 'Rasyon Kotası (Max 3)';
    } else if (table.includes('profile') || table.includes('animal') || errorMessage.includes('hayvan profili')) {
      title = 'Hayvan Profili Kotası (Max 3)';
    } else if (table.includes('herd') || table.includes('group') || errorMessage.includes('sürü grubu')) {
      title = 'Sürü Grubu Kotası (Max 3)';
    } else if (table.includes('farm') || errorMessage.includes('çiftlik')) {
      title = 'Çiftlik Kotası (Max 1)';
    } else if (table.includes('feed') || errorMessage.includes('özel yem')) {
      title = 'Özel Yem Kotası (Max 3)';
    } else if (table.includes('observation') || errorMessage.includes('gözlem')) {
      title = 'Saha Gözlem Kotası (Max 1)';
    }

    triggerProModal({
      feature: table,
      title,
      message: cleanMessage,
    });
    return true;
  }

  return false;
}

/**
 * Kayıt ekleme öncesinde Supabase veritabanından doğrudan kullanıcı kimliği,
 * PRO abonelik durumu ve aktif kayıt kotasını doğrular.
 * 
 * @param {string} storeName - 'rations' | 'farms' | 'userFeeds' | 'fieldObservations' | 'animalProfiles' | 'herdGroups'
 * @param {object} [record]
 * @returns {Promise<boolean>}
 */
export async function assertBackendQuota(storeName, record = {}) {
  // 1. Node.js test ortamında atla (testler yerel çalışır)
  if (typeof process !== 'undefined' && Boolean(process.versions?.node)) {
    return true;
  }

  // 2. Ağ / Çevrimdışı kontrolü
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const { showToast } = await import('../ui/utils.js');
    showToast('Bulut lisans doğrulaması için internet bağlantısı gereklidir.', 'warn');
    throw new Error('Bulut lisans doğrulaması için internet bağlantısı gereklidir.');
  }

  const supabase = await getSupabaseClient();
  if (!supabase) return true;

  // 3. Aktif kullanıcıyı doğrula
  let userId = getSyncState()?.user?.id;
  if (!userId) {
    const { data: sessionData } = await supabase.auth.getSession();
    userId = sessionData?.session?.user?.id;
  }

  // Bulut zorunlu: Giriş yapmamış kullanıcı kayıt oluşturamaz
  if (!userId) {
    const { openAuthModal } = await import('../ui/components/authPanel.js');
    const { showToast } = await import('../ui/utils.js');
    showToast('Kayıt oluşturabilmek için lütfen hesabınıza giriş yapınız.', 'warn');
    openAuthModal({
      mandatory: true,
      message: 'Rasyon ve sürü verilerinizi bulutta güvenle saklayabilmek için lütfen hesabınıza giriş yapın veya ücretsiz kayıt olun.'
    });
    throw new Error('Veri kaydetmek için hesap girişi zorunludur.');
  }

  // 4. PRO Lisans Doğrulaması (RPC)
  const { data: isProRpc, error: rpcErr } = await supabase.rpc('is_user_pro', { p_uid: userId });
  if (rpcErr) {
    console.warn('is_user_pro RPC çağrısı başarısız oldu:', rpcErr);
  }
  if (isProRpc) {
    return true; // PRO kullanıcılar için kayıtlar sınırsızdır
  }

  // 5. Ücretsiz Plan Sınırları Doğrulaması (Doğrudan Supabase Veritabanı Sorgusu)
  const tableMap = {
    rations: 'rations',
    farms: 'farms',
    userFeeds: 'user_feeds',
    fieldObservations: 'field_observations',
    animalProfiles: 'animal_profiles',
    herdGroups: 'herd_groups'
  };
  const limits = {
    rations: 3,
    farms: 1,
    userFeeds: 3,
    fieldObservations: 1,
    animalProfiles: 3,
    herdGroups: 3
  };

  const table = tableMap[storeName];
  const limit = limits[storeName];

  if (table && limit !== undefined) {
    let query = supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', userId)
      .is('deleted_at', null);

    if (record?.id) {
      query = query.neq('id', record.id);
    }

    const { count, error } = await query;

    if (error) {
      console.warn('Backend kota sorgusu hatası:', error);
    } else if (count !== null && count >= limit) {
      const titles = {
        rations: t('pro.quota_ration_title'),
        farms: t('pro.quota_farm_title'),
        userFeeds: t('pro.quota_feed_title'),
        fieldObservations: t('pro.quota_obs_title'),
        animalProfiles: t('pro.quota_profile_title'),
        herdGroups: t('pro.quota_group_title')
      };
      const messages = {
        rations: t('pro.quota_ration_msg'),
        farms: t('pro.quota_farm_msg'),
        userFeeds: t('pro.quota_feed_msg'),
        fieldObservations: t('pro.quota_obs_msg'),
        animalProfiles: t('pro.quota_profile_msg'),
        herdGroups: t('pro.quota_group_msg')
      };

      triggerProModal({
        feature: storeName,
        title: titles[storeName] || t('pro.quota_title'),
        message: messages[storeName] || t('pro.quota_desc')
      });

      throw new Error(`KOTA_ASILDI: ${messages[storeName]}`);
    }
  }

  return true;
}
