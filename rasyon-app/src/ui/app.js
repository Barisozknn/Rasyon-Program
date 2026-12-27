/**
 * Ana Uygulama — Durum yönetimi, tab routing, başlatma
 */

// FAZ 21 (Veri Terminali arayüzü) — self-host fontlar + Tabler ikon webfontu.
// Offline PWA olduğundan CDN yerine bundle edilir (Vite woff2'leri precache eder).
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@tabler/icons-webfont/dist/tabler-icons.min.css';

import { seedFeedLibrary, feedDelete, getFeedById, updateFeed, getAllFeeds } from '../data/feedService.js';
import { optimizeViaWorker } from '../solver/glpkWorker.js';
import { renderDashboardPanel } from './components/dashboardPanel.js';
import { renderAnimalForm } from './components/animalForm.js';
import { renderFeedDatabase } from './components/feedDatabase.js';
import { renderRationBuilder } from './components/rationBuilder.js';
import { renderResultsPanel } from './components/resultsPanel.js';
import { setChartTheme, resizeAllCharts } from './charts.js';
import { renderHerdBatchPanel } from './components/herdBatchPanel.js';
import { renderPriceManager } from './components/priceManager.js';
import { renderObservationsPanel } from './components/observationsPanel.js';
import { renderAiAssistantPanel } from './components/aiAssistantPanel.js';
import { renderRecommendationsPanel } from './components/recommendationsPanel.js';
import { renderSettingsPanel } from './components/settingsPanel.js';
import { shouldShowOnboarding, showOnboarding } from './components/onboarding.js';
import { getSettings, saveSettings, migrateDmiMethodToAuto } from '../data/settings.js';
import { ensureDefaultFarm, farmGetById, farmPut, getActiveFarm, setActiveFarmId, backfillFarmId, feedBulkPut, dbStats } from '../data/db.js';
import { openAuthModal, isGuestModeDismissed, clearGuestModeDismissed } from './components/authPanel.js';
import { initFarmSwitcher, refreshFarmButton } from './components/farmSwitcher.js';
import { initWeatherThiBar, updateWeatherThiBar } from './components/weatherThiBar.js';
import { startSync, stopSync, onSyncStatus, syncNow, getSyncState } from '../data/sync/syncManager.js';
import { onAuthChange, isCloudConfigured, getSession } from '../data/auth.js';
import { showToast, showLoading } from './utils.js';
import { validateForm, summarizeErrors } from './validation.js';
import { initI18n, t } from './i18n.js';
import { registerSW } from 'virtual:pwa-register';
import { resolveTabAlias } from '../core/toolHandler.js';
import {
  isAndroidWebBrowser,
  isNativeApp,
  registerNativeBackButtonHandler,
  syncNativeStatusBar,
} from '../utils/nativePlatform.js';
import {
  cleanupNativeServiceWorkerCache,
  getAndroidApkDownloadUrl,
} from '../services/nativeOtaUpdater.js';
import { initNativeUpdatePrompt } from './components/nativeUpdatePrompt.js';

// FAZ 15.9 — Optimize öncesi state.animal'da kontrol edilecek alanlar (FIELD_RULES anahtarları)
const ANIMAL_VALIDATE_FIELDS = [
  'bw', 'milkYield', 'milkFat', 'milkProtein', 'milkLactose', 'targetADG',
  'dim', 'bcs', 'ambientTemp', 'humidity', 'urinePH', 'pregnancyMonth', 'parity',
];

// ─── Global Uygulama Durumu ──────────────────────────────────────────────────

export const state = {
  animal: {
    lactationStage: 'early',
    bw: 650,
    milkYield: 35,
    milkFat: 3.5,
    milkProtein: 3.1,
    parity: 2,
    dim: 90,
    pregnant: false,
    pregnancyMonth: 0,
    bcs: 3.0,
    milkLactose: null,
    thi: null,
    ambientTemp: null,
    humidity: null,
    urinePH: null,
    gestDays: 0,
    breed: 'Holstein',
  },
  economics: {
    milkPrice_tl: 18,     // ₺/litre (Türkiye 2026 ortalama)
    herdSize: 1,
  },
  selectedFeeds: [],   // { id, name, category, minKg, maxKg }
  rationResult: null,
  lastOptimizedAt: null,
  lastOptimizedAnimal: null,   // FAZ 15.1: Dashboard "Son Rasyon" kartı için snapshot
};

// ─── Tab Routing ─────────────────────────────────────────────────────────────

const TABS = ['dashboard', 'animal', 'feeds', 'ration', 'results', 'herd', 'prices', 'observations', 'ai', 'recommendations', 'settings'];
// FAZ 15.4: mobil alt barda doğrudan gösterilen çekirdek sekmeler (kalanlar "Daha Fazla"da)
const BOTTOM_NAV_TABS = ['dashboard', 'animal', 'ration', 'results'];
let activeTab = 'dashboard';

async function switchTab(tab, navParams = null) {
  if (!TABS.includes(tab)) return;
  activeTab = tab;

  if (navParams) {
    if (navParams.profileId) {
      state.activeObservationProfileId = navParams.profileId;
    }
    state.observationNavHighlight = {
      profileId: navParams.profileId || null,
      obsId: navParams.obsId || null,
      metric: navParams.metric || null,
    };
  }

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  // FAZ 15.4: mobil alt navigasyon senkronizasyonu — sekme alt barda yoksa
  // "Daha Fazla" düğmesi aktif görünür
  document.querySelectorAll('.bottom-nav-btn').forEach(btn => {
    if (btn.id === 'bn-more') btn.classList.toggle('active', !BOTTOM_NAV_TABS.includes(tab));
    else btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === `tab-${tab}`);
  });

  // CSS hook: body class ile aktif sekmeyi işaretle (body:has() alternatifi)
  document.body.setAttribute('data-active-tab', tab);
  document.body.classList.remove('keyboard-open');

  // Sekme değişince kaydırma konumunu sıfırla
  const mainEl = document.querySelector('.tab-content');
  if (mainEl) mainEl.scrollTop = 0;

  updatePageTitle(tab);   // FAZ 21: üst-bar sayfa başlığı
  updateWeatherThiBar(state);
  await new Promise(resolve => setTimeout(resolve, 15));
  await renderTab(tab, navParams);

  // Sonuçlar/Grafikler sekmesine geçince Chart.js'yi yeniden boyutlandır
  if (tab === 'results') {
    // RAF + küçük gecikme: renderTab DOM'u güncelledikten sonra grafikleri yeniden çiz
    requestAnimationFrame(() => setTimeout(() => {
      resizeAllCharts();
      window.dispatchEvent(new Event('resize'));
    }, 80));
  }
}

async function renderTab(tab, navParams = null) {
  const panel = document.getElementById(`tab-${tab}`);
  switch (tab) {
    case 'dashboard': await renderDashboardPanel(panel, state, { onNavigate: switchTab }); break;
    case 'animal': renderAnimalForm(panel, state); break;
    case 'feeds': await renderFeedDatabase(panel, state); break;
    case 'ration': await renderRationBuilder(panel, state, { onOptimize: handleOptimize }); break;
    case 'results': renderResultsPanel(panel, state); break;
    case 'herd': await renderHerdBatchPanel(panel, state); break;
    case 'prices': await renderPriceManager(panel, state); break;
    case 'observations': await renderObservationsPanel(panel, state, navParams); break;
    case 'ai': renderAiAssistantPanel(panel); break;
    case 'recommendations': await renderRecommendationsPanel(panel, state, { onNavigate: switchTab }); break;
    case 'settings': await renderSettingsPanel(panel, state, { onSettingsChange: handleSettingsChange }); break;
  }
}

/** i18n etiketinden baştaki olası emoji+boşluğu ayıklar (FAZ 21: ikonlar artık statik SVG). */
function stripLeadingIcon(s) {
  return String(s).replace(/^\s*[\p{Extended_Pictographic}☀-➿️‍]+\s*/u, '').trim() || String(s);
}

/** Üst-bardaki aktif sayfa başlığını günceller (kenar menü sekme adından). */
function updatePageTitle(tab = activeTab) {
  const el = document.querySelector('.page-title');
  if (!el) return;
  const key = `tabs.${tab}`;
  if (t(key) !== key) el.textContent = stripLeadingIcon(t(key));
}

/**
 * Mobil ve Android APK'da sanal klavye açıldığında alt navigasyon çubuğunun (.bottom-nav)
 * klavyenin üstüne binmesini engeller (tüm sekmelerde çalışır).
 */
function initMobileKeyboardHandler() {
  const NON_TEXT_TYPES = new Set([
    'checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'hidden', 'image',
  ]);

  const isEditableField = (el) => {
    if (!el || el === document.body || el === document.documentElement) return false;
    if (el.disabled || el.readOnly) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') {
      const type = String(el.type || 'text').toLowerCase();
      return !NON_TEXT_TYPES.has(type);
    }
    return Boolean(el.isContentEditable);
  };

  const isMobileViewport = () => window.innerWidth <= 768;
  const getCurrentHeight = () =>
    Math.min(window.innerHeight, window.visualViewport?.height || window.innerHeight);

  let baselineHeight = Math.max(window.innerHeight, window.visualViewport?.height || 0);
  let hadShrunkOnce = false;
  let blurTimer = null;

  const setKeyboardOpen = (open) => {
    document.body.classList.toggle('keyboard-open', Boolean(open && isMobileViewport()));
  };

  const onViewportResize = () => {
    if (!isMobileViewport()) {
      hadShrunkOnce = false;
      setKeyboardOpen(false);
      return;
    }
    const h = getCurrentHeight();
    if (baselineHeight - h > 130) {
      hadShrunkOnce = true;
      setKeyboardOpen(true);
    } else if (hadShrunkOnce && baselineHeight - h < 80) {
      // Kullanıcı Android geri / klavye-kapat tuşuyla klavyeyi kapattı
      hadShrunkOnce = false;
      setKeyboardOpen(false);
    } else if (!isEditableField(document.activeElement)) {
      baselineHeight = Math.max(baselineHeight, h);
      setKeyboardOpen(false);
    }
  };

  document.addEventListener('focusin', (e) => {
    if (!isMobileViewport()) return;
    if (isEditableField(e.target)) {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      hadShrunkOnce = false;
      if (!document.body.classList.contains('keyboard-open')) {
        baselineHeight = Math.max(baselineHeight, getCurrentHeight());
      }
      setKeyboardOpen(true);
    }
  });

  document.addEventListener('focusout', () => {
    if (blurTimer) clearTimeout(blurTimer);
    blurTimer = setTimeout(() => {
      blurTimer = null;
      if (!isEditableField(document.activeElement)) {
        const h = getCurrentHeight();
        if (baselineHeight - h < 130) {
          hadShrunkOnce = false;
          setKeyboardOpen(false);
        }
      }
    }, 120);
  });

  window.addEventListener('orientationchange', () => {
    hadShrunkOnce = false;
    setTimeout(() => {
      baselineHeight = getCurrentHeight();
      onViewportResize();
    }, 300);
  });

  window.addEventListener('resize', onViewportResize);
  window.visualViewport?.addEventListener('resize', onViewportResize);
}

/** Masaüstü daraltılabilir kenar menüyü (Mini Sidebar) başlatır ve tercihini saklar. */
function initCollapsibleSidebar() {
  const appEl = document.getElementById('app');
  const btn = document.getElementById('sidebar-collapse-btn');
  if (!appEl || !btn) return;
  const KEY = 'rasyon_sidebar_collapsed';

  const apply = (collapsed) => {
    appEl.classList.toggle('sidebar-collapsed', collapsed);
    const icon = btn.querySelector('i.ti');
    if (icon) {
      icon.className = collapsed
        ? 'ti ti-layout-sidebar-left-expand'
        : 'ti ti-layout-sidebar-left-collapse';
    }
    btn.setAttribute('aria-pressed', collapsed ? 'true' : 'false');
  };

  let initial = false;
  try { initial = localStorage.getItem(KEY) === '1'; } catch { /* ignore */ }
  apply(initial);

  btn.addEventListener('click', () => {
    const next = !appEl.classList.contains('sidebar-collapsed');
    apply(next);
    try { localStorage.setItem(KEY, next ? '1' : '0'); } catch { /* ignore */ }
    requestAnimationFrame(() => {
      resizeAllCharts();
    });
  });
}

function updateAppUIStrings() {
  // Update all data-i18n elements
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (!key) return;
    
    let translated = t(key);
    if (translated === key) return;

    if (el.tagName === 'INPUT' && (el.type === 'text' || el.type === 'search')) {
       el.placeholder = translated;
    } else {
       // FAZ 21: İkon bazlı sekmelerden emoji ayıklaması
       if (el.classList.contains('tab-label') || el.classList.contains('bn-label') || el.classList.contains('mi-label')) {
         translated = String(translated).replace(/^\s*[\p{Extended_Pictographic}☀-➿️‍]+\s*/u, '').trim();
       }
       el.textContent = translated;
    }
  });

  // Fallback for buttons where spans might be missing
  const TABS_KEYS = {
    dashboard: 'tabs.dashboard', animal: 'tabs.animal', feeds: 'tabs.feeds', ration: 'tabs.ration',
    results: 'tabs.results', herd: 'tabs.herd', prices: 'tabs.prices', observations: 'tabs.observations',
    ai: 'tabs.ai', recommendations: 'tabs.recommendations', settings: 'tabs.settings'
  };

  document.querySelectorAll('.tab-btn[data-tab], .bottom-nav-btn[data-tab], .more-item[data-tab]').forEach(btn => {
    const tab = btn.dataset.tab;
    if (TABS_KEYS[tab]) {
      const key = btn.classList.contains('bottom-nav-btn') ? `bottomNav.${tab}` : TABS_KEYS[tab];
      const translated = t(key);
      const text = String(translated).replace(/^\s*[\p{Extended_Pictographic}☀-➿️‍]+\s*/u, '').trim();

      const label = btn.querySelector('.tab-label, .bn-label, .mi-label');
      if (label) {
        label.textContent = text;
      } else {
        // Eğer span silinmişse veya yapısı bozulmuşsa, butonun içindeki son text node'unu ez
        Array.from(btn.childNodes).forEach(node => {
          if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim().length > 0) {
            node.nodeValue = text;
          }
        });
      }
      if (btn.classList.contains('tab-btn')) {
        btn.title = text;
      }
    }
  });

  const moreLabel = document.querySelector('#bn-more .bn-label');
  if (moreLabel && t('bottomNav.more') !== 'bottomNav.more') {
    moreLabel.textContent = String(t('bottomNav.more')).replace(/^\s*[\p{Extended_Pictographic}☀-➿️‍]+\s*/u, '').trim();
  }

  // PWA banner (index.html) translations
  const pwaMsg = document.querySelector('.pwa-message');
  if (pwaMsg) pwaMsg.innerHTML = `<i class="ti ti-download"></i> ${t('static.pwa_update') || 'Yeni bir sürüm hazır!'}`;
  const pwaRefresh = document.getElementById('pwa-refresh');
  if (pwaRefresh) pwaRefresh.textContent = t('static.refresh') || 'Yenile';
  const pwaClose = document.getElementById('pwa-close');
  if (pwaClose) pwaClose.textContent = t('common.close') || 'Kapat';

  updatePageTitle();
  updateWeatherThiBar(state);
}

window.addEventListener('language-changed', async () => {
  const mainEl = document.querySelector('.tab-content');
  const mainScrollTop = mainEl ? mainEl.scrollTop : 0;
  const scrollY = window.scrollY || document.documentElement.scrollTop;
  updateAppUIStrings();
  // Re-render active tab
  await renderTab(activeTab);
  requestAnimationFrame(() => {
    if (mainEl && mainScrollTop > 0) mainEl.scrollTop = mainScrollTop;
    if (scrollY > 0) window.scrollTo({ top: scrollY, behavior: 'instant' });
  });
});

// ─── Ayarlar Değişikliği ────────────────────────────────────────────────────────

/**
 * Ayarlar kaydedilince veya buluttan inince global state'i tazeler (FAZ 15.2).
 */
function handleSettingsChange(settings) {
  if (Number.isFinite(settings?.defaults?.milkPrice_tl)) {
    state.economics.milkPrice_tl = settings.defaults.milkPrice_tl;
  }
  // FAZ 15.10: Ayarlar panelinden tema değişince anında uygula
  if (settings?.theme) applyTheme(settings.theme);
  applySettingsToState();
  updateWeatherThiBar(state);
}

/** Açılışta ve ayar güncellendiğinde ayarların varsayılan değerlerini state'e uygular. */
function applySettingsToState() {
  const s = getSettings();
  const d = s.defaults || {};
  if (Number.isFinite(d.milkPrice_tl)) state.economics.milkPrice_tl = d.milkPrice_tl;
  // Henüz kaydedilmiş bir hayvan profili yüklenmemişse varsayılanları hayvana uygula
  if (!state.animal._profileId) {
    if (Number.isFinite(d.parity)) state.animal.parity = d.parity;
    if (Number.isFinite(d.bcs)) state.animal.bcs = d.bcs;
    if (Number.isFinite(d.ambientTemp)) state.animal.ambientTemp = d.ambientTemp;
    if (Number.isFinite(d.humidity)) state.animal.humidity = d.humidity;
  }
}

// Ayarlar yerelde veya buluttan güncellendiğinde dinle
window.addEventListener('rasyon:settings-changed', (e) => {
  const s = e.detail?.settings || getSettings();
  handleSettingsChange(s);
});

/**
 * FAZ 16.10/16.11 — Aktif çiftliği hazırlar. Ayarlardaki activeFarmId hâlâ
 * geçerliyse kullanır; değilse "Varsayılan Çiftlik" oluşturur ve kaydeder.
 * İlk kurulumda (veya v2→v3 göçü sonrası) çiftliksiz kayıtları aktif çiftliğe
 * bağlar (tek seferlik backfill — flag ile tekrar taranmaz).
 */
async function initActiveFarm() {
  try {
    const settings = getSettings();
    let farm = settings.activeFarmId ? await farmGetById(settings.activeFarmId) : null;
    if (!farm) {
      // FAZ 16.11/2.3: varsayılan çiftliği kullanıcının genel çiftlik adıyla tohumla
      farm = await ensureDefaultFarm(settings.farm?.name);
      saveSettings({ activeFarmId: farm.id }, { silent: true });
    }
    setActiveFarmId(farm.id);

    if (!settings.cloud?.farmBackfillDone) {
      await backfillFarmId(farm.id);
      saveSettings({ cloud: { farmBackfillDone: true } }, { silent: true });
    }

    // FAZ 16.11/2.3: eski genel çiftlik profilini (ad/adres/danışman) aktif çiftliğe bir kez taşı
    if (!settings.cloud?.farmProfileMigrated) {
      const gf = settings.farm || {};
      if (gf.address || gf.advisor || gf.name) {
        await farmPut({
          ...farm,
          name: (farm.name && farm.name !== 'Varsayılan Çiftlik') ? farm.name : (gf.name || farm.name),
          address: farm.address || gf.address || '',
          advisor: farm.advisor || gf.advisor || '',
        });
      }
      saveSettings({ cloud: { farmProfileMigrated: true } }, { silent: true });
    }
  } catch (err) {
    console.warn('Aktif çiftlik hazırlama hatası:', err);
  }
}

// ─── Bulut / Hesap (FAZ 16.10) ───────────────────────────────────────────────

const CLOUD_ICON = { idle: 'ti-cloud', syncing: 'ti-refresh', synced: 'ti-cloud-check', pending: 'ti-clock', offline: 'ti-cloud-off', error: 'ti-alert-triangle' };

/** Header bulut butonunu senkron durumuna göre günceller (FAZ 21: SVG ikon). */
function updateCloudButton(state) {
  const btn = document.getElementById('cloud-btn');
  if (!btn) return;
  btn.innerHTML = `<i class="ti ${CLOUD_ICON[state.status] || 'ti-cloud'}"></i>`;
  btn.classList.toggle('spin', state.status === 'syncing');
  btn.title = `${t('cloud.header_title')}${state.user?.email ? ' — ' + state.user.email : ''}`;
  btn.classList.toggle('cloud-active', !!state.user);

  // Senkron sonrası çiftlik adı değişmiş olabilir (pull/uzlaştırma) → header'ı tazele
  if (state.status === 'synced') refreshFarmButton();
}

/**
 * Bulut/hesap altyapısını başlatır. Bulut yapılandırılmamışsa (`.env` yok)
 * butonu gizler → program girişsiz tam yerel çalışır.
 */
async function initCloud() {
  const btn = document.getElementById('cloud-btn');
  if (!isCloudConfigured()) {
    if (btn) btn.style.display = 'none';
    return;
  }
  if (btn) btn.addEventListener('click', () => openAuthModal());
  onSyncStatus(updateCloudButton);
  // Oturum değişimi → senkronu başlat/durdur (INITIAL_SESSION ile açılışta da çalışır)
  await onAuthChange((event, session) => {
    if (session?.user) {
      clearGuestModeDismissed();
      refreshFarmButton();

      if (event === 'USER_UPDATED') {
        // Sadece metadata güncellendiğinde senkron başlatmaya ve sekmeyi sıfırdan render etmeye gerek yok
        return;
      }

      // KRİTİK (Deadlock Önleme): Supabase onAuthStateChange iç kilidi (GoTrue auth lock)
      // callback tamamlanana kadar bırakmaz. İçeride await startSync / client.from(...)
      // çağrılırsa sorgular kilit bekleyip zaman aşımına düşer. setTimeout(0) ile
      // callback anında döner, kilit çözülür ve senkronizasyon anında (<1s) tamamlanır.
      setTimeout(async () => {
        await startSync(session.user);
        refreshFarmButton();
        renderTab(activeTab);
        if (shouldShowOnboarding(session?.user?.id)) {
          showOnboarding();
        }
      }, 0);
    } else if (event === 'SIGNED_OUT') {
      stopSync();
      refreshFarmButton();
      renderTab(activeTab);
    }
  });

  // İlk ziyarette isteğe bağlı giriş / "Kaydolmadan Devam Et" karşılama penceresi
  const currentSession = await getSession().catch(() => null);
  if (!currentSession?.user && !isGuestModeDismissed()) {
    openAuthModal({
      mandatory: false,
      message: t('cloud.optional_welcome_msg'),
    });
  }
}

// ─── Optimize Handler ─────────────────────────────────────────────────────────

async function handleOptimize(optimizeInput) {
  // FAZ 15.9: Optimize öncesi hayvan profili validasyonu —
  // form'da hatalı veri varsa kullanıcıyı uyar ve animal sekmesine yönlendir.
  // #11 düzeltmesi: kuru dönemde (far_off/close_up) süt alanları kilitli/0 olduğundan
  // süt yağ/protein/laktoz validasyonu atlanır (aksi halde "geçersiz süt yağı: 0" ile
  // kuru inek optimizasyonu yanlışlıkla bloklanıyordu).
  const isDry = ['far_off', 'close_up'].includes(optimizeInput.animal?.lactationStage);
  const validateFields = isDry
    ? ANIMAL_VALIDATE_FIELDS.filter(f => !['milkFat', 'milkProtein', 'milkLactose'].includes(f))
    : ANIMAL_VALIDATE_FIELDS;
  const v = validateForm(optimizeInput.animal || {}, validateFields);
  if (!v.ok) {
    showToast(summarizeErrors(v.errors), 'warn');
    await switchTab('animal');
    return;
  }
  // FAZ 15.5: tek rasyon — belirsiz spinner + mesaj (LP atomik, yüzde yok);
  // mesaj/progress reset ederek sürü modundan kalan ilerleme çubuğunu temizler
  showLoading(true, { message: 'Rasyon optimize ediliyor...' });
  try {
    // FAZ 15.2: Bilim sistemi (NRC2001/NASEM2021) Ayarlar'dan gelir; rasyon kurucu
    // açıkça geçmediyse kullanıcının seçtiği varsayılan sistem uygulanır
    // (rationOptimizer system'i requirements pipeline'ına aktarır → NEL/MP/mineral farkı).
    // FAZ 16.11/2.3: bilim sistemi önceliği — açık seçim > aktif çiftlik override > genel ayar
    if (!optimizeInput.system) {
      const farm = await getActiveFarm();
      optimizeInput.system = farm?.science || getSettings().science.system;
    }
    // FAZ 18.4: tüketim-düzeyi enerji iskontosu (Ayarlar; varsayılan açık) — solver'da opt-in.
    if (optimizeInput.autoEnergyDiscount === undefined) {
      optimizeInput.autoEnergyDiscount = getSettings().science.autoEnergyDiscount !== false;
    }
    // FAZ 18.2: NDF doluluk düzeltmesi (Ayarlar; varsayılan açık) — solver'da opt-in.
    if (optimizeInput.enableFillCorrection === undefined) {
      optimizeInput.enableFillCorrection = getSettings().science.enableFillCorrection !== false;
    }
    // FAZ 19.1: hesap modu (Ayarlar; varsayılan 'nrc' tek-geçiş) — 'cncps' iteratif motor.
    if (optimizeInput.calcMode === undefined) {
      optimizeInput.calcMode = getSettings().science.calcMode || 'nrc';
    }

    // FAZ 20.3: çözülmüş input'u sakla → Sonuçlar'da senaryo karşılaştırma temel alır.
    state.lastOptimizeInput = optimizeInput;
    // FAZ 14.1: Web Worker üzerinden optimize et (Worker yoksa main thread fallback).
    const result = await optimizeViaWorker(optimizeInput);
    state.rationResult = result;
    state.lastOptimizedAt = new Date();
    // FAZ 15.1: Dashboard'ın "Son Rasyon" kartı optimize anındaki hayvan
    // bilgisini (breed/BW/dönem/süt) sonuçla tutarlı göstersin diye snapshot al
    // (form sonradan değişse bile sonuç bu profil için hesaplanmıştı).
    const animalSnapshot = { ...optimizeInput.animal };
    // animalForm profil ID'sini _profileId olarak saklar; .id ile de erişilebilir yap
    if (!animalSnapshot.id && animalSnapshot._profileId) {
      animalSnapshot.id = animalSnapshot._profileId;
    }
    state.lastOptimizedAnimal = animalSnapshot;

    const badge = document.getElementById('results-badge');
    if (badge) badge.style.display = result.feasible ? 'inline-flex' : 'none';

    showToast(
      result.feasible
        ? 'Rasyon başarıyla optimize edildi!'
        : `Optimizasyon tamamlandı (${result.statusName})`,
      result.feasible ? 'success' : 'error'
    );

    await switchTab('results');
  } catch (err) {
    console.error('Optimizasyon hatası:', err);
    showToast('Hata: ' + err.message, 'error');
  } finally {
    showLoading(false);
  }
}

// ─── Tema (FAZ 15.10) ───────────────────────────────────────────────────────

/** Temayı <html data-theme> üzerine uygular ve toggle ikonunu günceller. */
function applyTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.innerHTML = dark ? '<i class="ti ti-sun"></i>' : '<i class="ti ti-moon"></i>';
    btn.title = dark ? 'Açık temaya geç (Alt+T)' : 'Koyu temaya geç (Alt+T)';
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0a1322' : '#0f2747');
  setChartTheme(dark ? 'dark' : 'light');   // Chart.js global metin/ızgara rengi
  void syncNativeStatusBar(dark);
}

/** Açık/koyu tema arasında geçiş yapar ve ayarı kalıcı kaydeder. */
function toggleTheme() {
  const next = (getSettings().theme === 'dark') ? 'light' : 'dark';
  applyTheme(next);
  saveSettings({ theme: next });
}

// Modül yüklenir yüklenmez temayı uygula (deferred module → documentElement hazır;
// ilk boyamadan önce çalışır, açık-tema parlaması olmaz).
applyTheme(getSettings().theme);

// Buluttan yeni veri indiğinde aktif ekranı sessizce tazele
window.addEventListener('rasyon:cloud-synced', () => {
  if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
  renderTab(activeTab);
  showToast('Bulut verileri başarıyla indirildi ve ekrana yansıtıldı.', 'success');
});

// ─── Dokunmatik bilgi tooltip'leri (denetim #23) ─────────────────────────────
// Mobilde `title` tooltip'i hover olmadığından açılmaz; ℹ️ simgesine tıklayınca/
// dokununca metni toast olarak gösterir (masaüstünde de çalışır; delegated →
// dinamik render edilen içerikte de geçerli).
function initInfoTooltips() {
  document.addEventListener('click', (e) => {
    const icon = e.target.closest('.info-icon');
    if (!icon) return;
    const msg = icon.getAttribute('title') || icon.dataset.tip;
    if (msg) showToast(msg, 'info', 6000);
  });
}

// ─── Klavye Kısayolları (FAZ 15.10) ──────────────────────────────────────────

function initKeyboardShortcuts() {
  // Not: tüm kısayollar modifier'lı (Alt/Ctrl/Cmd) → input içinde yazarken de
  // güvenli (bilinçli global davranış; tek tuş kısayolu yok).
  document.addEventListener('keydown', (e) => {
    // Alt+T → tema değiştir
    if (e.altKey && (e.key === 't' || e.key === 'T')) {
      e.preventDefault();
      toggleTheme();
      return;
    }
    // Alt+1..9 → sekme geçişi (TABS sırası)
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      if (idx < TABS.length) {
        e.preventDefault();
        switchTab(TABS[idx]);
      }
      return;
    }
    // Ctrl/Cmd+Enter → rasyonu optimize et (her sekmeden çalışır → önce ration'a geç)
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      triggerOptimizeShortcut();
      return;
    }
    // Ctrl/Cmd+S → hayvan profilini kaydet; tarayıcının "sayfayı kaydet" dialogunu
    // her sekmede engelle (uygulamada anlamsız), kaydetme yalnız animal sekmesinde
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      if (activeTab === 'animal') document.getElementById('profile-save')?.click();
      return;
    }
  });
}

/** Ctrl+Enter: ration sekmesindeyse optimize butonuna tıklar, değilse sekmeye geçer. */
async function triggerOptimizeShortcut() {
  if (activeTab !== 'ration') {
    await switchTab('ration');
    // render sonrası buton hazır olunca tıkla
    requestAnimationFrame(() => document.getElementById('optimize-btn')?.click());
    return;
  }
  document.getElementById('optimize-btn')?.click();
}

// ─── Başlatma ─────────────────────────────────────────────────────────────────

async function init() {
  // Initialize i18n
  await initI18n();
  updateAppUIStrings();

  // FAZ 17.3: Tek seferlik KMT göçü — eski 'NRC2001' default → 'auto' (bilim
  // sistemiyle tutarlı). Sessiz değil: değişiklik olduysa kullanıcı bilgilendirilir.
  try {
    const { migrated } = migrateDmiMethodToAuto();
    if (migrated) showToast(t('settings.dmi_migrated_toast'), 'info', 8000);
  } catch { /* göç best-effort; başarısızsa sessiz geç */ }
  // Android APK indirme bağlantıları: YALNIZCA Android mobil tarayıcılarda görünür
  // (bilgisayar, iOS ve kurulu native APK içinde gizli kalır).
  const showAndroidApkLinks = isAndroidWebBrowser();
  const apkUrl = getAndroidApkDownloadUrl();
  ['sidebar-apk-download-link', 'more-apk-download-link'].forEach((id) => {
    const link = document.getElementById(id);
    if (!link) return;
    link.setAttribute('href', apkUrl);
    link.classList.toggle('hidden', !showAndroidApkLinks);
  });

  // Native APK içinde PWA Service Worker KESİNLİKLE kaydedilmez (Workbox OTA çakışmasını önler);
  // eski Workbox precache varsa temizlenir ve Vercel tabanlı native OTA denetimi başlar.
  if (isNativeApp()) {
    void cleanupNativeServiceWorkerCache();
    initNativeUpdatePrompt();
  } else {
    // PWA Güncelleme Kontrolü (Bildirimli + Proaktif Kontrol) — yalnızca Web / PWA
    let updatePromptShown = false;
    let offlineReadyToastShown = false;
    let activeRegistration = null;

    const showPwaUpdatePrompt = (reg) => {
      if (updatePromptShown) return;
      updatePromptShown = true;

      const pwaToast = document.getElementById('pwa-toast');
      if (pwaToast) {
        const msgSpan = pwaToast.querySelector('[data-i18n="pwa.new_version"]');
        const refreshBtn = document.getElementById('pwa-refresh');
        const closeBtn = document.getElementById('pwa-close');
        if (msgSpan) msgSpan.textContent = t('pwa.new_version') || 'Yeni bir sürüm hazır!';
        if (refreshBtn) refreshBtn.textContent = t('pwa.refresh') || 'Yenile';
        if (closeBtn) closeBtn.textContent = t('pwa.close') || 'Kapat';

        pwaToast.classList.remove('hidden');
        requestAnimationFrame(() => pwaToast.classList.add('show'));

        refreshBtn?.addEventListener('click', () => {
          const targetReg = reg || activeRegistration;
          if (targetReg && targetReg.waiting) {
            targetReg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } else if (updateSW) {
            updateSW(true);
          } else {
            window.location.reload();
          }
        });

        closeBtn?.addEventListener('click', () => {
          pwaToast.classList.remove('show');
          setTimeout(() => pwaToast.classList.add('hidden'), 300);
        });
      }
      showToast(t('pwa.new_version') || 'Yeni bir sürüm hazır!', 'info', 10000);
    };

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        navigator.serviceWorker.getRegistration().then(reg => {
          showPwaUpdatePrompt(reg || activeRegistration);
        });
      },
      onOfflineReady() {
        if (!offlineReadyToastShown) {
          showToast(t('pwa.offline_ready') || 'Uygulama çevrimdışı kullanım için hazır.', 'success');
          offlineReadyToastShown = true;
        }
      },
      onRegistered(registration) {
        if (!registration) return;
        activeRegistration = registration;

        // 1. Zaten indirilmiş bekleyen yeni sürüm varsa hemen göster
        if (registration.waiting && navigator.serviceWorker.controller) {
          showPwaUpdatePrompt(registration);
        }

        // 2. Yeni service worker indirilirken durumu izle
        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (!installingWorker) return;
          installingWorker.addEventListener('statechange', () => {
            if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
              showPwaUpdatePrompt(registration);
            }
          });
        });

        // 3. İlk açılışta güncelleme denetle
        registration.update().catch(() => {});

        // 4. Kullanıcı sekmeye döndüğünde kontrol et
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            registration.update().catch(() => {});
          }
        });

        // 5. Pencere odağı geldiğinde kontrol et
        window.addEventListener('focus', () => {
          registration.update().catch(() => {});
        });

        // 6. Periyodik kontrol (her 60 saniyede bir)
        setInterval(() => {
          registration.update().catch(() => {});
        }, 60 * 1000);
      }
    });

    // Yeni service worker aktifleşince sayfayı bir kere temizce tazele
    let refreshing = false;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    }
  }

  // FAZ 15.2: Kullanıcı varsayılanlarını (parite/BCS/sıcaklık/nem/süt fiyatı) uygula
  applySettingsToState();

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Daraltılabilir kenar menü, üst bar Canlı Hava/THI ve mobil klavye koruması
  initCollapsibleSidebar();
  initWeatherThiBar(state, { onNavigate: switchTab });
  initMobileKeyboardHandler();

  // FAZ 15.4: mobil alt navigasyon + "Daha Fazla" alt sayfası
  const moreSheet = document.getElementById('more-sheet');
  const openMore = () => {
    // Açık sekmeyi sheet'te vurgula (kullanıcı nerede olduğunu görsün)
    moreSheet?.querySelectorAll('.more-item').forEach(it =>
      it.classList.toggle('active', it.dataset.tab === activeTab));
    moreSheet?.classList.remove('hidden');
    document.body.style.overflow = 'hidden';   // arka plan scroll-lock
  };
  const closeMore = () => {
    if (!moreSheet || moreSheet.classList.contains('hidden')) return;
    const panel = moreSheet.querySelector('.more-sheet-panel');
    if (panel) {
      panel.style.transition = 'transform 0.22s ease-in';
      panel.style.transform = 'translateY(100%)';
    }
    // Animasyon süresi kadar bekleyip sonra tamamen gizle
    setTimeout(() => {
      moreSheet.classList.add('hidden');
      document.body.style.overflow = '';
      if (panel) panel.style.transform = ''; // resetle
    }, 220);
  };
  document.querySelectorAll('.bottom-nav-btn[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.getElementById('bn-more')?.addEventListener('click', openMore);
  document.getElementById('more-sheet-backdrop')?.addEventListener('click', closeMore);
  document.querySelectorAll('.more-item').forEach(btn => {
    btn.addEventListener('click', () => { switchTab(btn.dataset.tab); closeMore(); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && moreSheet && !moreSheet.classList.contains('hidden')) closeMore();
  });

  // Android donanım / kaydırma Geri tuşu: önce açık modalları / menüyü kapat, sonra Ana Sayfa sekmesine dön
  registerNativeBackButtonHandler(() => {
    const legalModal = document.getElementById('legal-modal-overlay');
    if (legalModal) {
      legalModal.querySelector('#btn-close-legal-modal')?.click();
      return true;
    }
    const onboardingModal = document.getElementById('onboarding-modal');
    if (onboardingModal) {
      onboardingModal.querySelector('#ob-skip')?.click();
      return true;
    }
    const authModal = document.getElementById('auth-modal-overlay');
    if (authModal) {
      const closeBtn = authModal.querySelector('.modal-close-btn');
      if (closeBtn) {
        closeBtn.click();
        return true;
      }
    }
    const historyModal = document.getElementById('history-modal');
    if (historyModal && historyModal.style.display !== 'none' && getComputedStyle(historyModal).display !== 'none') {
      document.getElementById('btn-close-history')?.click();
      return true;
    }
    const genericModal = document.querySelector('.feed-modal-overlay');
    if (genericModal) {
      const closeBtn = genericModal.querySelector('.modal-close-btn, [data-close-modal]');
      if (closeBtn) {
        closeBtn.click();
      } else {
        genericModal.remove();
      }
      return true;
    }
    if (moreSheet && !moreSheet.classList.contains('hidden')) {
      closeMore();
      return true;
    }
    if (activeTab !== 'dashboard') {
      void switchTab('dashboard');
      return true;
    }
    return false;
  });

  // FAZ 15.4 Ek: Swipe-down (aşağı kaydırma) ile menüyü kapatma
  const moreSheetPanel = moreSheet?.querySelector('.more-sheet-panel');
  if (moreSheetPanel) {
    let startY = 0;
    let currentY = 0;

    moreSheetPanel.addEventListener('touchstart', (e) => {
      // Eğer kullanıcının tıkladığı yer içeriklerin scroll edildiği bir div ise 
      // (örneğin listenin ortası) ve liste en üstte değilse kaydırma iptal edilebilir.
      // Ancak basit kullanım için panel tutamacına (handle) veya tüm panele genel bir algılayıcı ekliyoruz:
      if (moreSheetPanel.scrollTop === 0) {
        startY = e.touches[0].clientY;
      } else {
        startY = 0; // Scroll içindeyken kapatmayı devre dışı bırak
      }
    }, { passive: true });

    moreSheetPanel.addEventListener('touchmove', (e) => {
      if (!startY) return;
      currentY = e.touches[0].clientY;
      const deltaY = currentY - startY;

      // Aşağı çekiliyorsa (ve scroll en üstteyse)
      if (deltaY > 0 && moreSheetPanel.scrollTop <= 0) {
        if (e.cancelable) e.preventDefault(); // Native scroll/overscroll u engelle
        moreSheetPanel.style.transform = `translateY(${deltaY}px)`;
        moreSheetPanel.style.transition = 'none';
      }
    }, { passive: false }); // PreventDefault kullanabilmek için false

    moreSheetPanel.addEventListener('touchend', () => {
      if (!startY) return;
      const deltaY = currentY - startY;

      if (deltaY > 60) {
        // Yeterince aşağı çekildiyse kapat (closeMore zaten transition ile kaydırır)
        closeMore();
      } else {
        // Yeterli değilse eski konumuna geri dön
        moreSheetPanel.style.transition = 'transform 0.22s ease-out';
        moreSheetPanel.style.transform = 'translateY(0)';
      }

      startY = 0;
      currentY = 0;
    });
  }

  // FAZ 15.10: Tema toggle butonu + global klavye kısayolları
  applyTheme(getSettings().theme);   // ikon/başlığı kesin senkronla (buton render edildi)
  document.addEventListener('click', (e) => { if (e.target.closest('#theme-toggle')) toggleTheme(); });
  initKeyboardShortcuts();
  initInfoTooltips();   // denetim #23: dokunmatik tooltip


  try {
    // 8 adet feedLibrary*.json (~519 KB) ana açılış paketinden ayrılır:
    // yalnızca ilk kurulumda, sürüm değiştiğinde veya IndexedDB boşsa tembel yüklenir.
    const EXPECTED_SEED_VERSION = '1.x-merged-501';
    const LIBRARY_PATCH_KEY = 'feedLibrary_fazC_nutrients_v1';
    let needsLoadLibrary = true;
    try {
      const curSeedVer = localStorage.getItem('feedLibrary_seedVersion');
      const patchDone = !!localStorage.getItem(LIBRARY_PATCH_KEY);
      if (curSeedVer === EXPECTED_SEED_VERSION && patchDone) {
        const stats = await dbStats().catch(() => ({ feeds: 0 }));
        if ((stats?.feeds || 0) > 0) needsLoadLibrary = false;
      }
    } catch { /* localStorage kapalıysa güvenli yoldan yükle */ }

    if (needsLoadLibrary) {
      const libs = await Promise.all([
        import('../data/feedLibrary.json').then(m => m.default || m),
        import('../data/feedLibraryExt.json').then(m => m.default || m),
        import('../data/feedLibraryExt2.json').then(m => m.default || m),
        import('../data/feedLibraryExt3.json').then(m => m.default || m),
        import('../data/feedLibraryExt4.json').then(m => m.default || m),
        import('../data/feedLibraryExt5.json').then(m => m.default || m),
        import('../data/feedLibraryExt6.json').then(m => m.default || m),
        import('../data/feedLibraryExt7.json').then(m => m.default || m),
      ]);
      const allFeeds = libs.flatMap(lib => lib.feeds || []);
      const merged = {
        version: `1.x-merged-${allFeeds.length}`,
        source: libs.map(lib => lib.source).filter(Boolean).join(' + '),
        updatedAt: libs[libs.length - 1]?.updatedAt,
        feeds: allFeeds,
      };
      await seedFeedLibrary(merged);

      // Mevcut kullanıcıların IndexedDB kopyasını kullanıcı fiyatlarına ve özel yemlerine
      // dokunmadan tek seferlik güncelle.
      if (!localStorage.getItem(LIBRARY_PATCH_KEY)) {
        const existingFeeds = await getAllFeeds().catch(() => []);
        const existingById = new Map(existingFeeds.map(f => [f.id, f]));
        const toUpdate = [];
        for (const fresh of allFeeds) {
          const cur = existingById.get(fresh.id);
          if (!cur || cur.source === 'user' || cur.source === 'custom') continue;
          toUpdate.push({
            ...fresh,
            ...(cur.pricePerTon !== undefined ? { pricePerTon: cur.pricePerTon } : {}),
            ...(cur.createdAt !== undefined ? { createdAt: cur.createdAt } : {}),
          });
        }
        if (toUpdate.length > 0) {
          await feedBulkPut(toUpdate).catch(() => {});
        }
        localStorage.setItem(LIBRARY_PATCH_KEY, '1');
      }
    }

    // Mevcut kullanıcıların IndexedDB kopyasında hatalı Vit A / β-karoten girilmiş 3 yem kaydını
    // kullanıcı fiyatlarına dokunmadan güvenle güncelle
    const VIT_A_FEED_PATCHES = [
      { id: 'tr_grass_silage',    field: 'bcarotene', oldVal: 250,     newVal: 45 },
      { id: 'min_premix_dry_cow', field: 'vitA',      oldVal: 6000000, newVal: 1200000 },
      { id: 'min_premix_heifer',  field: 'vitA',      oldVal: 5000000, newVal: 800000 },
    ];
    for (const p of VIT_A_FEED_PATCHES) {
      const existing = await getFeedById(p.id).catch(() => null);
      if (existing && existing[p.field] === p.oldVal) {
        await updateFeed(p.id, { [p.field]: p.newVal }).catch(() => {});
      }
    }

    // Programdan kaldırılan yemleri (INRA / CVB / Feedipedia - feedLibraryExt8) IndexedDB'den temizle
    const REMOVED_FEED_IDS = [
      'inra_lucerne_hay_early',
      'inra_maize_silage_30dm',
      'cvb_soybean_meal_44',
      'inra_wheat_grain',
      'feedipedia_cassava_leaf',
    ];
    for (const id of REMOVED_FEED_IDS) {
      await feedDelete(id).catch(() => {});
    }
  } catch (err) {
    console.warn('Feed seed hatası:', err);
  }

  // FAZ 16.10/16.11: Aktif çiftliği hazırla (yoksa "Varsayılan Çiftlik" oluştur)
  // + mevcut/göç edilmiş kayıtları bir kereye mahsus çiftliğe bağla (backfill).
  await initActiveFarm();

  // FAZ 16.11: Çiftlik seçici (header) — geçişte aktif sekmeyi tazeler
  initFarmSwitcher(() => renderTab(activeTab));

  // Eski lisans / deneme önbellek anahtarlarını tarayıcıdan temizle
  try {
    if (typeof localStorage !== 'undefined') {
      const staleKeys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (
          k === 'rasyon_license_cache' ||
          k === 'ai_activated' ||
          k.startsWith('rasyometri_trial_')
        )) {
          staleKeys.push(k);
        }
      }
      staleKeys.forEach(k => localStorage.removeItem(k));
    }
  } catch { /* ignore */ }

  // FAZ 16.10: Bulut/hesap (tembel — supabase yalnız yapılandırılmışsa yüklenir).
  // Fire-and-forget: UI'ı bloklamaz; oturum varsa arka planda senkron başlar.
  initCloud();

  await renderTab(activeTab);

  // Analitik / reklam çerezi kullanılmadığından (yalnızca zorunlu yerel depolama)
  // açılışta çerez rıza pop-up'ı gösterilmez; bilgilendirme KVKK & Çerez Aydınlatma Metni'ndedir.

  // Tanıtım turu: Oturumu olanlar veya misafir modunu seçmiş kullanıcılar için açılışta başlat.
  const initialSession = await getSession().catch(() => null);
  if (initialSession?.user && shouldShowOnboarding(initialSession.user.id)) {
    showOnboarding();
  } else if (!initialSession?.user && isGuestModeDismissed() && shouldShowOnboarding()) {
    showOnboarding();
  }
}

if (typeof window !== 'undefined') {
  // Yapay zeka asistanından gelen sekme yönlendirmelerini dinle
  window.addEventListener('ai:navigate', (e) => {
    const rawTab = e.detail?.tab;
    const tab = resolveTabAlias(rawTab);
    if (tab && TABS.includes(tab)) {
      switchTab(tab);
    } else {
      console.warn(`[ai:navigate] Geçersiz sekme adı: "${rawTab}" -> "${tab}"`);
    }
  });
}

if (typeof window !== 'undefined' && window.__RASYOMETRI_INITIALIZED__) {
  console.warn('[app.js] Already initialized, ignoring duplicate module init');
} else {
  if (typeof window !== 'undefined') window.__RASYOMETRI_INITIALIZED__ = true;
  init();
}

// iOS Safari Pinch-Zoom Disable
document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });
document.addEventListener('gesturechange', function (e) { e.preventDefault(); }, { passive: false });
document.addEventListener('gestureend', function (e) { e.preventDefault(); }, { passive: false });


setTimeout(() => { document.querySelectorAll('*').forEach(el => { if (el.offsetWidth > window.innerWidth) console.log('OVERFLOW:', el); }); }, 2000);



