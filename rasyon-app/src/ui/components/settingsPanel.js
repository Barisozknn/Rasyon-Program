/**
 * Ayarlar Paneli (FAZ 15.2 — Aşama 1)
 *
 * Bölümler:
 *   1. Bilim Sistemi   — NRC 2001 / NASEM 2021 + KMT yöntemi (gerçek pipeline etkisi)
 *   2. Çiftlik Profili — ad / adres / danışman (PDF rapor başlığı, Aşama 2)
 *   3. Varsayılan Değerler — yeni profil/rasyon ön-değerleri
 *   4. Genel — onboarding'i tekrar göster, varsayılana döndür
 *
 * (Aşama 2: Yedek/Geri Yükleme, Birim Sistemi, Dil, Veri Temizleme)
 */

import { getSettings, saveSettings, resetSettings } from '../../data/settings.js';
import { exportAllData, importAllData, clearAllData, getActiveFarm, farmPut } from '../../data/db.js';
import { refreshFarmButton } from './farmSwitcher.js';
import { resetOnboarding, showOnboarding } from './onboarding.js';
import { openAuthModal } from './authPanel.js';
import { getSyncState, onSyncStatus, syncNow } from '../../data/sync/syncManager.js';
import { resetSyncState } from '../../data/sync/syncEngine.js';
import { reverseGeocode } from '../../core/weatherApi.js';   // denetim #19: koordinat → yer adı
import { isCloudConfigured } from '../../data/auth.js';
import { checkAiActivationStatus } from '../../core/aiService.js';
import { showToast, escHtml } from '../utils.js';
import { t, setLanguage } from '../i18n.js';
import { updateAiTabUI } from '../app.js';

const CLOUD_STATUS_ICON = { idle: 'ti-cloud', syncing: 'ti-refresh', synced: 'ti-cloud-check', pending: 'ti-clock', offline: 'ti-cloud-off', error: 'ti-alert-triangle' };

const getSystemInfo = () => ({
  NASEM2021: {
    label: t('settings.sys_nasem_label'),
    desc: t('settings.sys_nasem_desc'),
  },
  NRC2001: {
    label: t('settings.sys_nrc_label'),
    desc: t('settings.sys_nrc_desc'),
  },
  INRA2018: {
    label: t('settings.sys_inra_label'),
    desc: t('settings.sys_inra_desc'),
  },
});

export async function renderSettingsPanel(container, state, options = {}) {
  const onSettingsChange = options.onSettingsChange || (() => {});
  const s = getSettings();
  const activeFarm = await getActiveFarm();
  const farmProfile = activeFarm || s.farm;
  let syncUser = getSyncState()?.user;
  if (!syncUser) {
    const { getSupabaseClient } = await import('../../data/sync/supabaseClient.js');
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: sessionData } = await supabase.auth.getSession();
      syncUser = sessionData?.session?.user || null;
    }
  }

  // FAZ 24: Lisans ve Kota Durumu
  const { fetchLicenseStatus, activateLicenseCode, triggerProModal } = await import('../../core/licenseManager.js');
  const licState = await fetchLicenseStatus();
  const isPro = Boolean(licState?.isPro);
  const remainingDays = licState?.remainingDays || 0;
  const daily = licState?.dailyUsage || {};
  const isAiActive = isPro || (syncUser ? await checkAiActivationStatus() : false);
  updateAiTabUI();

  container.innerHTML = `
    <!-- 📖 Sekme Yardımı -->
    <details class="tab-help-accordion" style="margin-bottom:0.75rem">
      <summary style="cursor:pointer; font-weight:600; color:var(--primary); display:flex; align-items:center; gap:0.4rem">
        <i class="ti ti-info-circle"></i> ${t('common.tab_help_title')} <span style="font-size:0.75rem; font-weight:400; color:var(--text-muted); margin-left:auto">▾</span>
      </summary>
      <div class="info-box" style="margin-top:0.5rem; font-size:0.85rem; line-height:1.7">
        ${t('tabHelp.settings')}
      </div>
    </details>

    <div class="settings-panel">
      <div class="card">
        <div class="card-title">${t('settings.title')}</div>
        <div class="info-box">
          ${t('settings.description')}
        </div>
      </div>

      <!-- 1. Bilim Sistemi -->
      <div class="card mt-2">
        <div class="card-title">${t('settings.science_system')}</div>
        <div class="form-grid">
          <div class="form-group">
            <label>${t('settings.requirement_system')}</label>
            <select id="set-system">
              <option value="NRC2001" ${s.science.system === 'NRC2001' || !isPro ? 'selected' : ''}>NRC 2001${isPro ? '' : ` (${t('pro.free_basic_engine')})`}</option>
              <option value="NASEM2021" ${s.science.system === 'NASEM2021' && isPro ? 'selected' : ''}>NASEM 2021${isPro ? '' : ' (⭐ PRO)'}</option>
              <option value="INRA2018" ${s.science.system === 'INRA2018' && isPro ? 'selected' : ''}>INRA 2018${isPro ? '' : ' (⭐ PRO)'}</option>
            </select>
            <span class="hint">${t('settings.requirement_hint')}</span>
          </div>
          <div class="form-group">
            <label>${t('settings.dmi_method')}</label>
            <select id="set-dmi-method">
              <option value="auto" ${s.science.dmiMethod === 'auto' ? 'selected' : ''}>${t('settings.dmi_auto')}</option>
              <option value="NRC2001" ${s.science.dmiMethod === 'NRC2001' ? 'selected' : ''}>NRC 2001</option>
              <option value="deSouza2019" ${s.science.dmiMethod === 'deSouza2019' ? 'selected' : ''}>de Souza 2019</option>
            </select>
            <span class="hint">${t('settings.dmi_hint')}</span>
          </div>
          <div class="form-group">
            <label>${t('settings.calc_mode')}</label>
            <select id="set-calc-mode">
              <option value="nrc" ${(s.science.calcMode || 'nrc') === 'nrc' || !isPro ? 'selected' : ''}>${t('settings.calc_mode_nrc')}${isPro ? '' : ` (${t('pro.free_badge')})`}</option>
              <option value="cncps" ${s.science.calcMode === 'cncps' && isPro ? 'selected' : ''}>${t('settings.calc_mode_cncps')}${isPro ? '' : ' (⭐ PRO)'}</option>
            </select>
            <span class="hint">${t('settings.calc_mode_hint')}</span>
          </div>
          <div class="form-group full-width">
            <div class="checkbox-group">
              <input type="checkbox" id="set-energy-discount" ${s.science.autoEnergyDiscount !== false ? 'checked' : ''} />
              <label for="set-energy-discount">${t('settings.energy_discount')}</label>
            </div>
            <div class="hint" style="margin-top:0.4rem">${t('settings.energy_discount_hint')}</div>
          </div>
          <div class="form-group full-width">
            <div class="checkbox-group">
              <input type="checkbox" id="set-fill-correction" ${s.science.enableFillCorrection !== false ? 'checked' : ''} />
              <label for="set-fill-correction">${t('settings.fill_correction')}</label>
            </div>
            <div class="hint" style="margin-top:0.4rem">${t('settings.fill_correction_hint')}</div>
          </div>
        </div>
        <div id="system-desc" class="system-desc-box"></div>
      </div>

      <!-- 2. Çiftlik Profili -->
      <div class="card mt-2">
        <div class="card-title">${t('settings.farm_profile')}</div>
        <div class="info-box">${t('settings.farm_profile_hint')}</div>
        <div class="form-grid">
          <div class="form-group">
            <label>${t('settings.farm_name')}</label>
            <input type="text" id="set-farm-name" maxlength="80"
              value="${escHtml(farmProfile.name || '')}" />
          </div>
          <div class="form-group">
            <label>${t('settings.farm_advisor')}</label>
            <input type="text" id="set-farm-advisor" maxlength="80"
              value="${escHtml(farmProfile.advisor || '')}" />
          </div>
          <div class="form-group full-width">
            <label>${t('settings.farm_address')}</label>
            <input type="text" id="set-farm-address" maxlength="160"
              value="${escHtml(farmProfile.address || '')}" />
          </div>
          <div class="form-group">
            <label>${t('settings.latitude')}</label>
            <input type="number" id="set-farm-lat" step="0.000001" value="${farmProfile.latitude !== null && farmProfile.latitude !== undefined ? farmProfile.latitude : ''}" placeholder="39.92077" />
          </div>
          <div class="form-group">
            <label>${t('settings.longitude')}</label>
            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
              <input type="number" id="set-farm-lon" step="0.000001" value="${farmProfile.longitude !== null && farmProfile.longitude !== undefined ? farmProfile.longitude : ''}" placeholder="32.85411" style="flex: 1; min-width: 130px;" />
              <button type="button" id="btn-locate-me" class="btn btn-sm btn-secondary" style="flex-shrink: 0;"><i class="ti ti-map-pin"></i> ${t('settings.locate_me')}</button>
            </div>
            <span class="hint">${t('settings.location_hint')}</span>
            <div id="farm-place-name" class="hint" style="margin-top:2px; font-weight:600; color:var(--primary)"></div>
          </div>
        </div>
      </div>

      <!-- 3. Varsayılan Değerler -->
      <div class="card mt-2">
        <div class="card-title">${t('settings.default_values')}</div>
        <div class="info-box">${t('settings.default_hint')}</div>
        <div class="form-grid">
          <div class="form-group">
            <label>${t('settings.ambient_temp')}</label>
            <input type="number" id="set-def-temp" min="-20" max="50" step="1" value="${num(s.defaults.ambientTemp)}" />
          </div>
          <div class="form-group">
            <label>${t('settings.humidity')}</label>
            <input type="number" id="set-def-humidity" min="0" max="100" step="1" value="${num(s.defaults.humidity)}" />
          </div>
          <div class="form-group">
            <label>${t('settings.default_parity')}</label>
            <select id="set-def-parity">
              ${[1, 2, 3, 4, 5].map(p => `<option value="${p}" ${s.defaults.parity === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>${t('settings.default_bcs')}</label>
            <input type="number" id="set-def-bcs" min="1" max="5" step="0.25" value="${num(s.defaults.bcs)}" />
          </div>
          <div class="form-group">
            <label>${t('settings.milk_price')}</label>
            <input type="number" id="set-def-milkprice" min="0" step="0.5" value="${num(s.defaults.milkPrice_tl)}" />
          </div>
        </div>
      </div>

      <!-- 4. Birim, Dil & Tema -->
      <div class="card mt-2">
        <div class="card-title">${t('settings.units_lang_theme')}</div>
        <div class="form-grid">
          <div class="form-group">
            <label>${t('settings.units')}</label>
            <select id="set-units">
              <option value="metric" ${s.units === 'metric' ? 'selected' : ''}>${t('settings.metric')}</option>
              <option value="imperial" ${s.units === 'imperial' ? 'selected' : ''}>${t('settings.imperial')}</option>
            </select>
            <span class="hint">${t('settings.units_hint')}</span>
          </div>
          <div class="form-group">
            <label>${t('settings.language')}</label>
            <select id="set-language">
              <option value="tr" ${s.language === 'tr' ? 'selected' : ''}>Türkçe</option>
              <option value="en" ${s.language === 'en' ? 'selected' : ''}>English</option>
            </select>
            <span class="hint">${t('settings.language_desc')}</span>
          </div>
          <div class="form-group">
            <label>${t('settings.theme')}</label>
            <select id="set-theme">
              <option value="light" ${s.theme === 'light' ? 'selected' : ''}>${t('settings.theme_light')}</option>
              <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>${t('settings.theme_dark')}</option>
            </select>
            <span class="hint">${t('settings.theme_hint')}</span>
          </div>
        </div>
      </div>

      <!-- Lisans ve Kota Yönetimi (FAZ 24 / Backend Dönüşümü) -->
      <div class="card mt-2" id="license-management-card">
        <div class="license-card-header">
          <div class="card-title m-0" style="font-weight: 800; display:flex; align-items:center; gap:0.5rem;">
            <i class="ti ti-crown" style="color: #f59e0b;"></i> ${t('pro.license_mgmt')}
          </div>
          <div class="license-pill ${isPro ? 'pro' : 'free'}">
            ${isPro 
              ? `<i class="ti ti-rosette-discount-check-filled"></i> ${t('pro.pro_active_days', { days: remainingDays })}` 
              : `<i class="ti ti-circle"></i> ${t('pro.free_plan_badge')}`}
          </div>
        </div>

        <div class="info-box">
          ${isPro ? t('pro.pro_active_desc') : t('pro.free_plan_desc')}
        </div>

        <!-- Günlük Kullanım Sayaçları -->
        <div class="quota-meters-grid">
          <div class="quota-meter-item">
            <div class="quota-meter-label">
              <span><i class="ti ti-calculator"></i> ${t('pro.solver_meter_title')}</span>
              <span>${isPro ? t('pro.unlimited') : `${daily.daily_solver_count || 0} / 3`}</span>
            </div>
            <div class="quota-meter-bar">
              <div class="quota-meter-fill ${!isPro && (daily.daily_solver_count >= 3) ? 'danger' : ''}" 
                   style="width: ${isPro ? '100%' : `${Math.min(100, ((daily.daily_solver_count || 0) / 3) * 100)}%`}"></div>
            </div>
            <div class="quota-meter-hint">
              ${isPro ? t('pro.unlimited_solver_hint') : t('pro.solves_left', { count: Math.max(0, 3 - (daily.daily_solver_count || 0)) })}
            </div>
          </div>

          <div class="quota-meter-item">
            <div class="quota-meter-label">
              <span><i class="ti ti-sparkles"></i> ${t('pro.ai_meter_title')}</span>
              <span>${isPro ? `${daily.daily_ai_count || 0} / 30` : `${daily.daily_ai_count || 0} / 2`}</span>
            </div>
            <div class="quota-meter-bar">
              <div class="quota-meter-fill ${((daily.daily_ai_count || 0) >= (isPro ? 30 : 2)) ? 'danger' : ''}" 
                   style="width: ${Math.min(100, ((daily.daily_ai_count || 0) / (isPro ? 30 : 2)) * 100)}%"></div>
            </div>
            <div class="quota-meter-hint">
              ${t('pro.questions_left', { count: Math.max(0, (isPro ? 30 : 2) - (daily.daily_ai_count || 0)) })}
            </div>
          </div>
        </div>

        <!-- Lisans Kodu Aktivasyon Formu -->
        <div class="form-grid mt-2">
          <div class="form-group full-width">
            <label style="font-weight: 600; font-size: 0.88rem; margin-bottom: 0.4rem; display:block;">
              <i class="ti ti-key"></i> ${t('pro.enter_code_title')}
            </label>
            <div style="display:flex; gap:0.5rem;">
              <input type="text" id="license-code-input" placeholder="${t('pro.code_ph')}" style="flex:1" ${!syncUser ? 'disabled' : ''} />
              <button class="btn btn-primary" id="btn-activate-license" ${!syncUser ? 'disabled' : ''}>
                <i class="ti ti-bolt"></i> ${t('pro.activate_btn')}
              </button>
            </div>
            <div class="text-small text-muted mt-1">
              ${!syncUser ? t('pro.login_req_license') : t('pro.stacking_hint')}
            </div>
          </div>
        </div>

        <!-- Paketler & İletişim Butonu -->
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; margin-top:1rem; padding-top:1rem; border-top:1px solid var(--border);">
          <div style="font-size:0.85rem; color:var(--text-muted);">
            ${t('pro.packages_summary')}
          </div>
          <button class="btn btn-outline-primary btn-sm" id="btn-open-pricing-modal">
            <i class="ti ti-shopping-cart"></i> ${t('pro.explore_packages_btn')}
          </button>
        </div>
      </div>

      <!-- Hesap & Bulut (FAZ 16.10) -->
      <div class="card mt-2" id="cloud-settings-card">
        <div class="card-title"><i class="ti ti-cloud"></i> ${t('cloud.settings_title')}</div>
        <div class="info-box" id="cloud-settings-hint">${t('cloud.settings_hint')}</div>
        <div id="cloud-settings-status" class="auth-status-row" style="margin:0.4rem 0"></div>
        <button class="btn btn-primary" id="cloud-open-account"><i class="ti ti-login"></i> ${t('cloud.open_account')}</button>
      </div>

      <!-- 5. Veri Yönetimi -->
      <div class="card mt-2">
        <div class="card-title">${t('settings.data_management')}</div>
        <div class="info-box">${t('settings.data_hint')}</div>
        <div class="btn-row">
          <button class="btn btn-secondary" id="set-backup-download"><i class="ti ti-download"></i> ${t('settings.backup')}</button>
          <button class="btn btn-secondary" id="set-backup-restore-btn"><i class="ti ti-upload"></i> ${t('settings.restore')}</button>
          <input type="file" id="set-backup-file" accept="application/json,.json" style="display:none" />
          <button class="btn btn-secondary" id="set-clear-cache" title="${t('settings.clear_cache_hint')}"><i class="ti ti-refresh"></i> ${t('settings.clear_cache')}</button>
          <button class="btn btn-danger" id="set-clear-data"><i class="ti ti-trash"></i> ${t('settings.clear_data')}</button>
        </div>
        <div class="text-small text-muted mt-1">${t('settings.data_warning')}</div>
      </div>

      <!-- Kaydet / Genel -->
      <div class="card mt-2">
        <div class="btn-row">
          <button class="btn btn-primary" id="set-save"><i class="ti ti-device-floppy"></i> ${t('settings.save')}</button>
          <button class="btn btn-secondary" id="set-show-onboarding"><i class="ti ti-help-circle"></i> ${t('settings.show_onboarding')}</button>
          <button class="btn btn-secondary" id="set-reset"><i class="ti ti-arrow-back-up"></i> ${t('settings.reset')}</button>
        </div>
        <div id="set-status" class="text-small text-muted mt-1">
          ${s.updatedAt ? `${t('settings.last_saved')}: ${new Date(s.updatedAt).toLocaleString()}` : t('settings.not_customized')}
        </div>
      </div>
    </div>
  `;

  const systemSelect = container.querySelector('#set-system');
  const descBox = container.querySelector('#system-desc');
  const calcModeSelect = container.querySelector('#set-calc-mode');

  function refreshDesc() {
    const infoMap = getSystemInfo();
    const info = infoMap[systemSelect.value] || infoMap.NRC2001;
    descBox.innerHTML = `<b>${escHtml(info.label)}:</b> ${info.desc}`;
  }
  refreshDesc();

  systemSelect.addEventListener('change', () => {
    if (!isPro && systemSelect.value !== 'NRC2001') {
      triggerProModal({
        feature: 'science',
        title: t('pro.science_title'),
        message: t('pro.science_msg'),
      });
      systemSelect.value = 'NRC2001';
    }
    refreshDesc();
  });

  if (calcModeSelect) {
    calcModeSelect.addEventListener('change', () => {
      if (!isPro && calcModeSelect.value === 'cncps') {
        triggerProModal({
          feature: 'science',
          title: t('pro.science_title'),
          message: t('pro.science_msg'),
        });
        calcModeSelect.value = 'nrc';
      }
    });
  }

  // ── Lisans Aktivasyonu & Paket Modal (FAZ 24) ──
  const btnActivateLicense = container.querySelector('#btn-activate-license');
  const inputLicenseCode = container.querySelector('#license-code-input');
  const btnOpenPricingModal = container.querySelector('#btn-open-pricing-modal');

  if (btnOpenPricingModal) {
    btnOpenPricingModal.addEventListener('click', () => {
      triggerProModal();
    });
  }

  if (btnActivateLicense) {
    btnActivateLicense.addEventListener('click', async () => {
      const code = inputLicenseCode.value.trim();
      if (!code) return;
      
      btnActivateLicense.disabled = true;
      btnActivateLicense.innerHTML = '<i class="ti ti-loader-2 ti-spin"></i>';
      
      try {
        const result = await activateLicenseCode(code);
        if (result.success) {
          showToast(result.message, 'success');
          // Paneli güncel bilgilerle yeniden render et
          renderSettingsPanel(container, state, options);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('rasyon:license-activated', { detail: result }));
          }
        } else {
          showToast(result.message || t('pro.invalid_code'), 'error');
          btnActivateLicense.disabled = false;
          btnActivateLicense.innerHTML = `<i class="ti ti-bolt"></i> ${t('pro.activate_btn')}`;
        }
      } catch (err) {
        console.error('License Activation error:', err);
        showToast(err.message || t('pro.activation_failed'), 'error');
        btnActivateLicense.disabled = false;
        btnActivateLicense.innerHTML = `<i class="ti ti-bolt"></i> ${t('pro.activate_btn')}`;
      }
    });
  }


  // ── Hesap & Bulut (FAZ 16.10) ──
  const cloudCard = container.querySelector('#cloud-settings-card');
  if (cloudCard) {
    const statusEl = cloudCard.querySelector('#cloud-settings-status');
    if (!isCloudConfigured()) {
      cloudCard.querySelector('#cloud-settings-hint').textContent = t('cloud.not_configured');
      cloudCard.querySelector('#cloud-open-account').style.display = 'none';
      statusEl.style.display = 'none';
    } else {
      const renderStatus = (st) => {
        if (!st.user) { statusEl.innerHTML = `<i class="ti ti-plug-connected-x"></i> ${escHtml(t('cloud.not_logged_in'))}`; return; }
        const icon = CLOUD_STATUS_ICON[st.status] || 'ti-cloud';
        const label = st.status === 'pending' && st.pending > 0
          ? `${t('cloud.status_pending')} (${st.pending})`
          : t(`cloud.status_${st.status}`);
        statusEl.innerHTML = `<i class="ti ${icon}"></i> <b>${escHtml(st.user.email)}</b> — ${escHtml(label)}`;
      };
      renderStatus(getSyncState());
      // Canlı güncelle; settings yeniden render edilince eski abonelik kendini iptal eder
      const unsub = onSyncStatus((st) => {
        if (!document.body.contains(statusEl)) { unsub(); return; }
        renderStatus(st);
      });
      cloudCard.querySelector('#cloud-open-account').addEventListener('click', () => openAuthModal());
    }
  }

  // ── Konum Bul (Geolocation) ──
  const btnLocate = container.querySelector('#btn-locate-me');
  if (btnLocate) {
    btnLocate.addEventListener('click', () => {
      if (!navigator.geolocation) {
        showToast('Tarayıcınız konum bulmayı desteklemiyor.', 'error');
        return;
      }
      btnLocate.innerHTML = '<i class="ti ti-loader-2 ti-spin"></i> Aranıyor...';
      btnLocate.disabled = true;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          container.querySelector('#set-farm-lat').value = pos.coords.latitude.toFixed(6);
          container.querySelector('#set-farm-lon').value = pos.coords.longitude.toFixed(6);
          showToast('Konum başarıyla bulundu.', 'success');
          btnLocate.innerHTML = '<i class="ti ti-map-pin"></i> Konumumu Bul';
          btnLocate.disabled = false;
          resolvePlaceName();   // #19: koordinatları yer adına çevir ve göster
        },
        (err) => {
          console.warn('Geolocation error:', err);
          showToast('Konum alınamadı: İzin verilmemiş olabilir.', 'error');
          btnLocate.innerHTML = '<i class="ti ti-map-pin"></i> Konumumu Bul';
          btnLocate.disabled = false;
        },
        { timeout: 10000 }
      );
    });
  }

  // #19: koordinatları yer adına çevirip göster (reverse geocoding; başarısızsa boş kalır)
  async function resolvePlaceName() {
    const out = container.querySelector('#farm-place-name');
    if (!out) return;
    const lat = parseFloat(container.querySelector('#set-farm-lat')?.value);
    const lon = parseFloat(container.querySelector('#set-farm-lon')?.value);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) { out.textContent = ''; return; }
    out.innerHTML = '<i class="ti ti-map-pin"></i> …';
    const place = await reverseGeocode(lat, lon);
    out.innerHTML = place ? `<i class="ti ti-map-pin"></i> ${escHtml(place.name)}` : '';
  }
  container.querySelector('#set-farm-lat')?.addEventListener('change', resolvePlaceName);
  container.querySelector('#set-farm-lon')?.addEventListener('change', resolvePlaceName);
  resolvePlaceName();   // ilk render: mevcut koordinatlar varsa yer adını çöz

  // ── Kaydet ──
  container.querySelector('#set-save').addEventListener('click', async () => {
    const btnSave = container.querySelector('#set-save');
    const origHtml = btnSave ? btnSave.innerHTML : '';
    if (btnSave) {
      btnSave.disabled = true;
      const savingText = t('common.saving') === 'common.saving' ? (t('settings.saving') || 'Kaydediliyor...') : t('common.saving');
      btnSave.innerHTML = `<i class="ti ti-loader-2 ti-spin"></i> ${savingText}`;
    }

    try {
      const payload = {
        science: {
          system: systemSelect.value,
          dmiMethod: container.querySelector('#set-dmi-method').value,
          autoEnergyDiscount: container.querySelector('#set-energy-discount').checked,  // FAZ 18.4
          enableFillCorrection: container.querySelector('#set-fill-correction').checked,
          calcMode: container.querySelector('#set-calc-mode').value,  // FAZ 19.1: nrc | cncps
        },
        farm: {
          name: container.querySelector('#set-farm-name').value.trim(),
          advisor: container.querySelector('#set-farm-advisor').value.trim(),
          address: container.querySelector('#set-farm-address').value.trim(),
          latitude: numOrNull(container.querySelector('#set-farm-lat').value),
          longitude: numOrNull(container.querySelector('#set-farm-lon').value),
        },
        defaults: {
          ambientTemp: numOr(container.querySelector('#set-def-temp').value, 20),
          humidity: numOr(container.querySelector('#set-def-humidity').value, 50),
          parity: numOr(container.querySelector('#set-def-parity').value, 2),
          bcs: numOr(container.querySelector('#set-def-bcs').value, 3.0),
          milkPrice_tl: numOr(container.querySelector('#set-def-milkprice').value, 18),
        },
        units: container.querySelector('#set-units').value,
        language: container.querySelector('#set-language').value,
        theme: container.querySelector('#set-theme').value,
      };
      const saved = saveSettings(payload);

      // Aktif çiftliği güncelle: ad/danışman/adres/konum VE bilim sistemini çiftliğe de işle
      const currentActiveFarm = await getActiveFarm();
      if (currentActiveFarm) {
         await farmPut({
           ...currentActiveFarm,
           name: payload.farm.name || currentActiveFarm.name || 'Varsayılan Çiftlik',
           advisor: payload.farm.advisor,
           address: payload.farm.address,
           latitude: payload.farm.latitude,
           longitude: payload.farm.longitude,
           science: payload.science.system, // Çiftlik bilim sistemini genel ayarla senkron tut
         });
         await refreshFarmButton();
      }

      setLanguage(payload.language);
      onSettingsChange(saved);

      const status = container.querySelector('#set-status');
      if (status) status.textContent = `${t('settings.last_saved')}: ${new Date(saved.updatedAt).toLocaleString()}`;

      // Bulut hesabı bağlıysa beklemeden anında senkronize et (3 sn gecikmeyi bekleme)
      const syncState = getSyncState();
      if (syncState?.user) {
        try {
          await syncNow();
          showToast(t('settings.saved_toast') + ' (Buluta senkronize edildi)', 'success');
        } catch (syncErr) {
          console.warn('[cloud] Anlık senkron hatası:', syncErr);
          showToast(t('settings.saved_toast'), 'success');
        }
      } else {
        showToast(t('settings.saved_toast'), 'success');
      }
    } finally {
      if (btnSave) {
        btnSave.disabled = false;
        btnSave.innerHTML = origHtml;
      }
    }
  });

  // ── Yedek İndir ──
  container.querySelector('#set-backup-download').addEventListener('click', async () => {
    try {
      const data = await exportAllData();
      data.settings = getSettings();   // ayarları da yedeğe dahil et
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `rasyon-yedek-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Yedek dosyası indirildi.', 'success');
    } catch (err) {
      console.error('Yedek hatası:', err);
      showToast('Yedek alınamadı: ' + err.message, 'error');
    }
  });

  // ── Yedekten Geri Yükle ──
  const fileInput = container.querySelector('#set-backup-file');
  container.querySelector('#set-backup-restore-btn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!confirm('Yedek geri yüklensin mi? Mevcut tüm veriler bu yedekle değiştirilecek.')) {
      fileInput.value = '';
      return;
    }
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const counts = await importAllData(data);   // geçersizse fırlatır
      if (data.settings) saveSettings(data.settings);
      const total = Object.values(counts).reduce((s, n) => s + n, 0);
      showToast(`Geri yükleme tamam (${total} kayıt). Sayfa yenileniyor...`, 'success');
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      console.error('Geri yükleme hatası:', err);
      showToast('Geri yükleme başarısız: ' + err.message, 'error');
    } finally {
      fileInput.value = '';
    }
  });

  // ── Tüm Verileri Temizle ──
  container.querySelector('#set-clear-data').addEventListener('click', async () => {
    if (!confirm('TÜM hayvan profilleri, rasyonlar, sürü grupları, gözlemler ve fiyat geçmişi silinecek. Bu işlem geri alınamaz. Devam edilsin mi?')) return;
    if (!confirm('Emin misiniz? Son uyarı — yedeğiniz yoksa veriler kalıcı olarak kaybolur.')) return;
    try {
      await clearAllData();
      resetSyncState(); // Senkron imleçlerini de sıfırla ki buluttan veriler tekrar inebilsin
      showToast('Tüm veriler temizlendi. Sayfa yenileniyor...', 'success');
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      console.error('Temizleme hatası:', err);
      showToast('Temizleme başarısız: ' + err.message, 'error');
    }
  });

  // ── Uygulamayı Güncelle / Önbellek Temizle (PWA — denetim düzeltmesi) ──
  // Service-Worker / Cache Storage'daki bayat asset'leri temizler + SW'yi günceller +
  // sayfayı yeniler. IndexedDB VERİSİ SİLİNMEZ (clear-data'dan farklı; offline korunur).
  const clearCacheBtn = container.querySelector('#set-clear-cache');
  if (clearCacheBtn) {
    clearCacheBtn.addEventListener('click', async () => {
      if (!confirm(t('settings.clear_cache_confirm'))) return;
      try {
        if (typeof caches !== 'undefined') {
          const names = await caches.keys();
          await Promise.all(names.map(n => caches.delete(n)));
        }
        if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.update().catch(() => {})));
        }
        showToast(t('settings.clear_cache_done'), 'success');
        setTimeout(() => window.location.reload(), 800);
      } catch (err) {
        console.error('Önbellek temizleme hatası:', err);
        showToast('Önbellek temizleme başarısız: ' + err.message, 'error');
      }
    });
  }

  // ── Onboarding tekrar göster ──
  container.querySelector('#set-show-onboarding').addEventListener('click', () => {
    resetOnboarding();
    showOnboarding();
  });

  // ── Varsayılana döndür ──
  container.querySelector('#set-reset').addEventListener('click', () => {
    if (!confirm('Tüm ayarlar varsayılana döndürülsün mü? (Hayvan profilleri ve rasyonlar etkilenmez.)')) return;
    const def = resetSettings();
    onSettingsChange(def);
    showToast('Ayarlar varsayılana döndürüldü.', 'success');
    renderSettingsPanel(container, state, options);  // formu tazele
  });

  // ── Uzaktan yeni ayarlar geldiyse paneli otomatik tazele ──
  const onRemoteSettingsChange = (e) => {
    if (e.detail?.remote && !document.activeElement?.closest?.('.settings-panel') && document.body.contains(container)) {
      renderSettingsPanel(container, state, options);
    }
  };
  window.addEventListener('rasyon:settings-changed', onRemoteSettingsChange, { once: true });
}

// ─── Yardımcılar ──────────────────────────────────────────────────────────────

function num(v) {
  return Number.isFinite(Number(v)) ? Number(v) : '';
}

function numOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function numOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

