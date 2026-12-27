/**
 * Üst Çubuk Canlı Hava Durumu & THI (Isı Stresi) Göstergesi
 *
 * Open-Meteo (weatherApi.js) ve Mader 2006 / NRC THI motoru (heatStress.js) ile
 * entegre çalışır. Manuel veya canlı sıcaklık/nem değerini tüm sekmelerde
 * üst ortada sabit merkezde gösterir; tıklandığında hızlı düzenleme ve canlı
 * hava çekme açılır kartını sunar.
 */

import { calcTHI, classifyTHI, heatStressRecommendations } from '../../core/heatStress.js';
import { fetchCurrentWeather, reverseGeocode } from '../../core/weatherApi.js';
import { getSettings, saveSettings } from '../../data/settings.js';
import { showToast } from '../utils.js';
import { getLanguage } from '../i18n.js';

const CACHE_KEY = 'rasyon_live_weather_cache_v1';
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 dakika

let _liveMeta = {
  isLive: false,
  placeName: '',
  updatedAt: null,
};
let _fetching = false;
let _boundState = null;

function isEn() {
  return getLanguage() === 'en';
}

function formatTemp(t) {
  const rounded = Math.round(t * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}°C` : `${rounded.toFixed(1)}°C`;
}

function getThiLabel(thiClass) {
  if (!isEn()) return thiClass.label;
  const map = {
    none: 'No Stress',
    mild: 'Mild Stress',
    moderate: 'Moderate',
    severe: 'Severe Stress',
    extreme: 'Extreme',
  };
  return map[thiClass.level] || thiClass.label;
}

function getWeatherIcon(temp, level) {
  if (level === 'severe' || level === 'extreme') return 'ti-flame';
  if (level === 'moderate') return 'ti-temperature-sun';
  if (level === 'mild') return 'ti-sun-high';
  if (temp <= 5) return 'ti-snowflake';
  if (temp < 16) return 'ti-cloud-sun';
  return 'ti-sun';
}

function getImpactSummary(thi, thiClass) {
  const en = isEn();
  if (thi <= 72) {
    return en
      ? 'Normal comfort zone — no DMI or energy penalty'
      : 'Konfor bölgesinde — KMT ve enerji kaybı yok';
  }
  const dmiDrop = (0.4 * (thi - 72)).toFixed(1);
  const nelExtra = Math.min(20, 0.5 * (thi - 72)).toFixed(1);
  return en
    ? `Est. DMI −${dmiDrop} kg/d · Maint. NEL +${nelExtra}%`
    : `Tahmini KMT −${dmiDrop} kg/gün · İdame NEL +%${nelExtra}`;
}

function getTopTip(thiClass) {
  if (thiClass.level === 'none') return '';
  if (isEn()) {
    const enTips = {
      mild: 'Check barn cooling fans and encourage cool-hour feeding.',
      moderate: 'Run fans & sprinklers; consider buffers and bypass fat.',
      severe: 'Apply intensive cooling, raise diet energy density & SARA buffers.',
      extreme: 'Emergency heat protocol: prioritize cow welfare, shade & cool water.',
    };
    return enTips[thiClass.level] || '';
  }
  const tips = heatStressRecommendations(thiClass);
  return tips[0] || '';
}

function readWeatherCache(lat, lon) {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Number.isFinite(data.temperature) || !Number.isFinite(data.humidity)) return null;
    if (Date.now() - (data.updatedAt || 0) > CACHE_TTL_MS) return null;
    if (lat != null && lon != null) {
      const sameLat = Math.abs((data.lat ?? 999) - lat) < 0.02;
      const sameLon = Math.abs((data.lon ?? 999) - lon) < 0.02;
      if (!sameLat || !sameLon) return null;
    }
    return data;
  } catch {
    return null;
  }
}

function writeWeatherCache(entry) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch { /* ignore */ }
}

/** Hayvan Profili formu şu an açıksa sıcaklık/nem alanlarını canlı senkronize eder. */
function syncAnimalFormWeatherInputs(temp, hum) {
  const form = document.getElementById('animal-form');
  if (!form) return;
  const tEl = form.querySelector('[name="ambientTemp"]');
  const hEl = form.querySelector('[name="humidity"]');
  if (tEl && document.activeElement !== tEl && temp != null) {
    tEl.value = (Math.round(temp * 10) / 10).toString();
  }
  if (hEl && document.activeElement !== hEl && hum != null) {
    hEl.value = Math.round(hum).toString();
  }
  if (tEl) tEl.dispatchEvent(new Event('input', { bubbles: true }));
}

function getEffectiveTempHum(state) {
  const a = state?.animal || {};
  const d = getSettings()?.defaults || {};
  const temp = Number.isFinite(+a.ambientTemp) && a.ambientTemp !== null && a.ambientTemp !== ''
    ? +a.ambientTemp
    : (Number.isFinite(+d.ambientTemp) ? +d.ambientTemp : 20);
  const hum = Number.isFinite(+a.humidity) && a.humidity !== null && a.humidity !== ''
    ? +a.humidity
    : (Number.isFinite(+d.humidity) ? +d.humidity : 50);
  return { temp, hum };
}

/** Üst çubuktaki Canlı Hava Durumu & THI bileşenini güncel verilerle yeniler. */
export function updateWeatherThiBar(state = _boundState) {
  const root = document.getElementById('topbar-weather-thi');
  if (!root || !state) return;

  const { temp, hum } = getEffectiveTempHum(state);
  const thi = calcTHI(temp, hum);
  const thiClass = classifyTHI(thi);
  const level = thiClass.level || 'none';
  const label = getThiLabel(thiClass);
  const en = isEn();

  root.dataset.thiLevel = level;
  root.classList.toggle('is-live', _liveMeta.isLive);

  const iconEl = document.getElementById('tw-weather-icon');
  if (iconEl) iconEl.className = `ti ${getWeatherIcon(temp, level)}`;

  const metricsEl = document.getElementById('tw-temp-hum');
  if (metricsEl) {
    const humStr = en ? `${Math.round(hum)}%` : `%${Math.round(hum)}`;
    metricsEl.textContent = `${formatTemp(temp)} · ${humStr}`;
  }

  const badgeEl = document.getElementById('tw-thi-badge');
  if (badgeEl) {
    badgeEl.textContent = `THI ${thi.toFixed(1)} · ${label}`;
  }

  const infoBtn = document.getElementById('tw-info-btn');
  if (infoBtn) {
    infoBtn.title = en
      ? `Live Weather & THI: ${formatTemp(temp)}, ${Math.round(hum)}% RH — ${label}`
      : `Canlı Hava & THI: ${formatTemp(temp)}, %${Math.round(hum)} Nem — ${label}`;
  }

  const refreshBtn = document.getElementById('tw-refresh-btn');
  if (refreshBtn) {
    refreshBtn.title = en ? 'Fetch live weather' : 'Canlı hava durumunu güncelle';
    refreshBtn.setAttribute('aria-label', refreshBtn.title);
  }

  // Popover metinleri
  const headingEl = document.getElementById('tw-pop-heading');
  if (headingEl) headingEl.textContent = en ? 'Live Weather & THI' : 'Hava Durumu & THI';

  const sourceEl = document.getElementById('tw-pop-source');
  if (sourceEl) {
    if (_liveMeta.isLive) {
      const place = _liveMeta.placeName || (getSettings()?.farm?.address || '').split(',')[0].trim();
      sourceEl.textContent = place
        ? `${place} · ${en ? 'Live' : 'Canlı'}`
        : (en ? 'Live' : 'Canlı');
      sourceEl.dataset.source = 'live';
    } else {
      sourceEl.textContent = en ? 'Manual' : 'Manuel';
      sourceEl.dataset.source = 'manual';
    }
  }

  const thiNumEl = document.getElementById('tw-pop-thi-num');
  if (thiNumEl) thiNumEl.textContent = thi.toFixed(1);

  const thiLabelEl = document.getElementById('tw-pop-thi-label');
  if (thiLabelEl) thiLabelEl.textContent = label;

  const impactEl = document.getElementById('tw-pop-impact');
  if (impactEl) impactEl.textContent = getImpactSummary(thi, thiClass);

  const tipEl = document.getElementById('tw-pop-tip');
  if (tipEl) {
    const tip = getTopTip(thiClass);
    if (tip) {
      tipEl.innerHTML = `<i class="ti ti-alert-triangle"></i><span>${tip}</span>`;
      tipEl.classList.remove('hidden');
    } else {
      tipEl.classList.add('hidden');
      tipEl.innerHTML = '';
    }
  }

  const lblTemp = document.getElementById('tw-lbl-temp');
  if (lblTemp) lblTemp.textContent = en ? 'Temperature' : 'Sıcaklık';
  const lblHum = document.getElementById('tw-lbl-hum');
  if (lblHum) lblHum.textContent = en ? 'Humidity' : 'Bağıl Nem';
  const fetchLbl = document.getElementById('tw-pop-fetch-lbl');
  if (fetchLbl) fetchLbl.textContent = en ? 'Fetch Live Weather' : 'Canlı Hava Çek';
  const setLbl = document.getElementById('tw-pop-settings-lbl');
  if (setLbl) setLbl.textContent = en ? 'Location' : 'Konum';

  const popTemp = document.getElementById('tw-pop-temp');
  if (popTemp && document.activeElement !== popTemp) {
    popTemp.value = (Math.round(temp * 10) / 10).toString();
  }
  const popHum = document.getElementById('tw-pop-hum');
  if (popHum && document.activeElement !== popHum) {
    popHum.value = Math.round(hum).toString();
  }
}

function getBrowserCoords() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('NO_GEO'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(err),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  });
}

function setLoadingState(loading) {
  _fetching = loading;
  const refreshBtn = document.getElementById('tw-refresh-btn');
  const popFetchBtn = document.getElementById('tw-pop-fetch');
  if (refreshBtn) {
    refreshBtn.disabled = loading;
    const icon = refreshBtn.querySelector('i.ti');
    if (icon) icon.className = loading ? 'ti ti-loader-2 ti-spin' : 'ti ti-refresh';
  }
  if (popFetchBtn) {
    popFetchBtn.disabled = loading;
    const icon = popFetchBtn.querySelector('i.ti');
    if (icon) icon.className = loading ? 'ti ti-loader-2 ti-spin' : 'ti ti-cloud-download';
  }
}

/**
 * Canlı hava durumunu çeker ve state.animal + üst çubuğu günceller.
 * @param {object} state - Global uygulama state'i
 * @param {{ silent?: boolean, openOnFail?: () => void }} opts
 */
async function pullLiveWeather(state, { silent = false, openOnFail } = {}) {
  if (_fetching) return;
  const s = getSettings();
  let lat = s.farm?.latitude;
  let lon = s.farm?.longitude;
  let coordsFromBrowser = false;

  if (lat == null || lon == null) {
    if (silent) return; // Açılışta konum izni isteme — sadece kullanıcı tıklayınca
    setLoadingState(true);
    try {
      const pos = await getBrowserCoords();
      lat = Number(pos.lat.toFixed(6));
      lon = Number(pos.lon.toFixed(6));
      coordsFromBrowser = true;
    } catch {
      setLoadingState(false);
      showToast(
        isEn()
          ? 'Location unavailable — set farm coordinates in Settings or adjust values manually.'
          : 'Konum alınamadı — Ayarlar\'dan konum girebilir veya değerleri buradan düzenleyebilirsiniz.',
        'warn'
      );
      if (typeof openOnFail === 'function') openOnFail();
      return;
    }
  } else {
    // Sessiz açılışta taze önbellek varsa doğrudan kullan
    if (silent) {
      const cached = readWeatherCache(lat, lon);
      if (cached) {
        if (!state.animal._profileId) {
          state.animal.ambientTemp = Math.round(cached.temperature * 10) / 10;
          state.animal.humidity = Math.round(cached.humidity);
        }
        _liveMeta = {
          isLive: true,
          placeName: cached.placeName || '',
          updatedAt: cached.updatedAt,
        };
        updateWeatherThiBar(state);
        return;
      }
    }
    setLoadingState(true);
  }

  try {
    const [w, place] = await Promise.all([
      fetchCurrentWeather(lat, lon),
      reverseGeocode(lat, lon).catch(() => null),
    ]);

    const temp = Math.round(w.temperature * 10) / 10;
    const hum = Math.round(w.humidity);
    const placeName = place?.city || place?.region || (s.farm?.address || '').split(',')[0].trim() || '';

    // İlk kez tarayıcıdan konum alındıysa ayarlara da kaydet (sonraki yenilemelerde anında çalışsın)
    if (coordsFromBrowser) {
      try {
        saveSettings({
          ...s,
          farm: {
            ...(s.farm || {}),
            latitude: lat,
            longitude: lon,
            address: s.farm?.address || place?.name || '',
          },
        });
      } catch { /* ignore */ }
    }

    if (!silent || !state.animal._profileId) {
      state.animal.ambientTemp = temp;
      state.animal.humidity = hum;
      syncAnimalFormWeatherInputs(temp, hum);
    }

    _liveMeta = { isLive: true, placeName, updatedAt: Date.now() };
    writeWeatherCache({ lat, lon, temperature: temp, humidity: hum, placeName, updatedAt: _liveMeta.updatedAt });
    updateWeatherThiBar(state);

    if (!silent) {
      const thi = calcTHI(temp, hum);
      const locPrefix = placeName ? `${placeName} · ` : '';
      showToast(
        isEn()
          ? `Live weather updated: ${locPrefix}${formatTemp(temp)}, ${hum}% (THI ${thi.toFixed(1)})`
          : `Canlı hava güncellendi: ${locPrefix}${formatTemp(temp)}, %${hum} (THI ${thi.toFixed(1)})`,
        'success'
      );
    }
  } catch (err) {
    if (!silent) {
      showToast(err?.message || (isEn() ? 'Could not fetch live weather.' : 'Hava durumu alınamadı.'), 'error');
    }
  } finally {
    setLoadingState(false);
  }
}

/** Üst çubuk Canlı Hava Durumu & THI bileşenini başlatır. */
export function initWeatherThiBar(state, { onNavigate } = {}) {
  _boundState = state;
  const root = document.getElementById('topbar-weather-thi');
  const infoBtn = document.getElementById('tw-info-btn');
  const refreshBtn = document.getElementById('tw-refresh-btn');
  const popover = document.getElementById('tw-popover');
  const popTemp = document.getElementById('tw-pop-temp');
  const popHum = document.getElementById('tw-pop-hum');
  const popFetch = document.getElementById('tw-pop-fetch');
  const popSettings = document.getElementById('tw-pop-settings');

  if (!root || !infoBtn || !popover) return;

  const setOpen = (open) => {
    popover.classList.toggle('hidden', !open);
    infoBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    root.classList.toggle('popover-open', open);
    if (open) updateWeatherThiBar(state);
  };

  infoBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(popover.classList.contains('hidden'));
  });

  document.addEventListener('click', (e) => {
    if (!popover.classList.contains('hidden') && !root.contains(e.target)) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popover.classList.contains('hidden')) {
      setOpen(false);
    }
  });

  const handleManualInput = () => {
    const tVal = popTemp && popTemp.value !== '' ? +popTemp.value : null;
    const hVal = popHum && popHum.value !== '' ? +popHum.value : null;
    if (tVal !== null && Number.isFinite(tVal)) {
      state.animal.ambientTemp = Math.max(-30, Math.min(55, tVal));
    }
    if (hVal !== null && Number.isFinite(hVal)) {
      state.animal.humidity = Math.max(0, Math.min(100, hVal));
    }
    _liveMeta.isLive = false;
    updateWeatherThiBar(state);
    syncAnimalFormWeatherInputs(state.animal.ambientTemp, state.animal.humidity);
  };

  popTemp?.addEventListener('input', handleManualInput);
  popHum?.addEventListener('input', handleManualInput);

  refreshBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    pullLiveWeather(state, { silent: false, openOnFail: () => setOpen(true) });
  });

  popFetch?.addEventListener('click', () => {
    pullLiveWeather(state, { silent: false });
  });

  popSettings?.addEventListener('click', () => {
    setOpen(false);
    if (typeof onNavigate === 'function') onNavigate('settings');
  });

  window.addEventListener('rasyon:animal-updated', (e) => {
    if (e?.detail?.weatherLive) {
      _liveMeta.isLive = true;
      _liveMeta.updatedAt = Date.now();
    } else if (e?.detail?.weatherManual) {
      _liveMeta.isLive = false;
    }
    updateWeatherThiBar(state);
  });

  updateWeatherThiBar(state);

  // Çiftlik koordinatı Ayarlar'da zaten kayıtlıysa arka planda sessizce canlı hava çek
  const s = getSettings();
  if (s.farm?.latitude != null && s.farm?.longitude != null) {
    pullLiveWeather(state, { silent: true });
  }
}
