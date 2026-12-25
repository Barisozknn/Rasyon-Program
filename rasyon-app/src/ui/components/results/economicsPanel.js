/**
 * Ekonomik Analiz paneli (FAZ 15.8 — resultsPanel'den ayrıldı)
 * IOFC, yem verimliliği, yıllık/sürü projeksiyon.
 */

import { calcEconomics, interpretFeedEfficiency, interpretFeedCostPerLiter } from '../../../core/economics.js';
import { t } from '../../i18n.js';

function parseValidMilkPrice(raw, fallback = 18) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseValidHerdSize(raw, fallback = 1) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

function renderEconomicsBody(result, state) {
  const milkPrice = parseValidMilkPrice(state?.economics?.milkPrice_tl, 18);
  const herdSize = parseValidHerdSize(state?.economics?.herdSize, 1);
  const econ = { milkPrice_tl: milkPrice, herdSize };
  const animal = state?.animal || {};
  const dmiAchieved = result?.dmi?.achieved_kg ?? result?.composition?.dmi_kg ?? 0;
  const e = calcEconomics({
    milkYield_kg: animal.milkYield ?? 0,
    milkFat_pct: animal.milkFat,
    milkProtein_pct: animal.milkProtein,
    milkPrice_tl: milkPrice,
    feedCost_tl_day: result?.totalCost ?? 0,
    dmi_kg: dmiAchieved,
    herdSize,
  });

  const effInterp  = interpretFeedEfficiency(e?.daily?.feedEfficiency ?? 0);
  const costInterp = interpretFeedCostPerLiter(e?.daily?.feedCostPerLiter_tl ?? 0);
  // Core yorum etiket/mesajları level KODUNA göre çevrilir (core'a dokunmadan; FAZ i18n).
  const lbl = (prefix, level) => t(`econ.${prefix}_${level}_l`);
  const msg = (prefix, level) => { const k = `econ.${prefix}_${level}_m`; const v = t(k); return v === k ? '' : v; };
  const statusColor = {
    excellent: 'var(--primary)',
    good:      'var(--primary)',
    medium:    'var(--warning)',
    low:       'var(--danger)',
    loss:      'var(--danger)',
    high:      'var(--danger)',
    na:        'var(--text-muted)',
  };

  const isDry = animal.lactationStage === 'close_up' || animal.lactationStage === 'far_off';

  if (isDry) {
    return `
      <!-- Günlük Özet -->
      <div class="summary-bar" style="display:flex; justify-content:center; gap:1rem;">
        <div class="summary-card" style="border: 2px solid var(--primary); min-width: 250px;">
          <div class="val" style="color: var(--primary)">${e.daily.feedCost_tl.toFixed(2)} ₺</div>
          <div class="lbl">${t('econ.daily_feed_cost')}</div>
        </div>
      </div>

      <div class="info-box" style="background:var(--bg-light); border-color:var(--text-muted); margin-top: 1rem">
        ${t('econ.dry_info')}
      </div>

      <!-- Detay tablo -->
      <div class="table-scroll-wrap">
        <table class="diag-table" style="margin-top: 1rem">
        <thead>
          <tr><th>${t('econ.col_metric')}</th><th class="num">${t('econ.col_value')}</th><th>${t('econ.col_comment')}</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>${t('econ.row_feed_cost')}</td>
            <td class="num"><b>${e.daily.feedCost_tl.toFixed(2)} ₺</b></td>
            <td class="text-muted">${t('econ.row_feed_cost_note')}</td>
          </tr>
          ${econ.herdSize > 1 ? `
          <tr>
            <td><b>Grup Günlük Yem Maliyeti</b></td>
            <td class="num"><b>${(e.daily.feedCost_tl * econ.herdSize).toLocaleString()} ₺/gün</b></td>
            <td class="text-muted">${econ.herdSize} hayvan için toplam günlük maliyet</td>
          </tr>
          ` : ''}
        </tbody>
      </table>
      </div>
    `;
  }

  return `
    <!-- Günlük Özet -->
    <div class="summary-bar">
      <div class="summary-card">
        <div class="val">${e.daily.revenue_tl.toFixed(2)}</div>
        <div class="lbl">${t('econ.daily_revenue')}</div>
      </div>
      <div class="summary-card">
        <div class="val">${e.daily.feedCost_tl.toFixed(2)}</div>
        <div class="lbl">${t('econ.daily_feed_cost')}</div>
      </div>
      <div class="summary-card" style="background:${e.status.level === 'loss' ? 'var(--above-bg)' : 'var(--primary-light)'}">
        <div class="val" style="color:${statusColor[e.status.level]}">${e.daily.iofc_tl.toFixed(2)}</div>
        <div class="lbl">${t('econ.iofc_per_cow')}</div>
      </div>
      <div class="summary-card">
        <div class="val">${e.daily.feedCostPerLiter_tl.toFixed(2)}</div>
        <div class="lbl">${t('econ.feed_cost_liter')}</div>
      </div>
      <div class="summary-card">
        <div class="val">${e.daily.feedEfficiency.toFixed(2)}</div>
        <div class="lbl">${t('econ.feed_eff_short')} <span class="text-muted" style="font-size:0.7rem">${t('econ.raw_short')}: ${e.daily.rawFeedEfficiency.toFixed(2)}</span></div>
      </div>
    </div>

    <!-- Durum yorumları (status.label/message core'dan gelir) -->
    <div class="info-box" style="background:${e.status.level === 'loss' ? 'var(--above-bg)' : 'var(--ok-bg)'}; border-color:${e.status.level === 'loss' ? 'var(--above-text)' : 'var(--ok-text)'}">
      <b>${t('econ.iofc_assessment')} — ${lbl('iofc', e.status.level)}:</b> ${msg('iofc', e.status.level)}
    </div>

    <!-- Detay tablo -->
    <div class="table-scroll-wrap">
      <table class="diag-table">
      <thead>
        <tr><th>${t('econ.col_metric')}</th><th class="num">${t('econ.col_value')}</th><th>${t('econ.col_comment')}</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>${t('econ.row_revenue')}</td>
          <td class="num">${e.daily.revenue_tl.toFixed(2)} ₺</td>
          <td class="text-muted">${animal.milkYield ?? 0} kg × ${econ.milkPrice_tl} ₺</td>
        </tr>
        <tr>
          <td>${t('econ.row_feed_cost')}</td>
          <td class="num">${e.daily.feedCost_tl.toFixed(2)} ₺</td>
          <td class="text-muted">${t('econ.row_feed_cost_note')}</td>
        </tr>
        <tr class="status-row-${e.status.level === 'loss' ? 'above' : (e.status.level === 'low' ? 'below' : 'ok')}">
          <td><b>${t('econ.row_iofc')}</b></td>
          <td class="num"><b>${e.daily.iofc_tl.toFixed(2)} ₺/${t('ration.sum_days')}</b></td>
          <td><b>${lbl('iofc', e.status.level)}</b></td>
        </tr>
        <tr>
          <td>${t('econ.row_cost_liter')}</td>
          <td class="num">${e.daily.feedCostPerLiter_tl.toFixed(2)} ₺</td>
          <td><span class="status-${costInterp.level === 'excellent' || costInterp.level === 'good' ? 'ok' : (costInterp.level === 'medium' ? 'below' : 'above')}">${lbl('cost', costInterp.level)}</span> — ${msg('cost', costInterp.level)}</td>
        </tr>
        <tr>
          <td>${t('econ.row_feed_eff')}</td>
          <td class="num">${e.daily.feedEfficiency.toFixed(2)}</td>
          <td><span class="status-${effInterp.level === 'excellent' || effInterp.level === 'good' ? 'ok' : (effInterp.level === 'medium' ? 'below' : 'above')}">${lbl('eff', effInterp.level)}</span> — ${msg('eff', effInterp.level)} <span class="text-muted">(ECM: ${e.daily.ecm_kg} kg)</span></td>
        </tr>
        <tr>
          <td>${t('econ.row_raw_eff')}</td>
          <td class="num">${e.daily.rawFeedEfficiency.toFixed(2)}</td>
          <td class="text-muted">${t('econ.row_raw_eff_note')}</td>
        </tr>
        <tr>
          <td>${t('econ.row_annual_rev')}</td>
          <td class="num">${e.annual.milkRevenue_tl.toLocaleString()} ₺</td>
          <td class="text-muted">${t('econ.row_annual_rev_note')}</td>
        </tr>
        <tr>
          <td>${t('econ.row_annual_iofc')}</td>
          <td class="num"><b>${e.annual.iofc_tl.toLocaleString()} ₺</b></td>
          <td class="text-muted">${t('econ.row_annual_iofc_note')}</td>
        </tr>
        ${econ.herdSize > 1 ? `
        <tr class="status-row-ok">
          <td><b>${t('econ.row_herd_daily', { n: econ.herdSize })}</b></td>
          <td class="num"><b>${e.herd.dailyIOFC_tl.toLocaleString()} ₺/${t('ration.sum_days')}</b></td>
          <td class="text-muted">${t('econ.row_herd_daily_note', { monthly: e.herd.monthlyIOFC_tl.toLocaleString() })}</td>
        </tr>
        <tr class="status-row-ok">
          <td><b>${t('econ.row_herd_annual')}</b></td>
          <td class="num"><b>${e.herd.annualIOFC_tl.toLocaleString()} ₺</b></td>
          <td class="text-muted">${t('econ.row_herd_annual_note', { n: econ.herdSize })}</td>
        </tr>` : ''}
      </tbody>
    </table>
    </div>

    <div class="text-small text-muted mt-1">
      ${t('econ.iofc_note')}
    </div>
  `;
}

export function renderEconomicsPanel(result, state) {
  const milkPrice = parseValidMilkPrice(state?.economics?.milkPrice_tl, 18);
  const herdSize = parseValidHerdSize(state?.economics?.herdSize, 1);
  const animal = state?.animal || {};
  const isDry = animal.lactationStage === 'close_up' || animal.lactationStage === 'far_off';

  const inputsHtml = isDry
    ? `
      <!-- Girdi: sürü boyutu (kuru hayvan sayısı) -->
      <div class="form-grid" style="margin-bottom:1rem">
        <div class="form-group" style="display:none">
          <input type="number" id="econ-milk-price" inputmode="decimal" min="0" step="any" value="${milkPrice}" />
        </div>
        <div class="form-group">
          <label>${t('econ.herd_size')}</label>
          <input type="number" id="econ-herd-size" inputmode="numeric" min="1" step="1" value="${herdSize}" />
          <span class="hint">${t('econ.dry_herd_hint')}</span>
        </div>
      </div>`
    : `
      <!-- Girdi: süt fiyatı ve sürü boyutu -->
      <div class="form-grid" style="margin-bottom:1rem">
        <div class="form-group">
          <label>${t('econ.milk_price')}</label>
          <input type="number" id="econ-milk-price" inputmode="decimal" min="0" step="any" value="${milkPrice}" />
          <span class="hint">${t('econ.milk_price_hint')}</span>
        </div>
        <div class="form-group">
          <label>${t('econ.herd_size')}</label>
          <input type="number" id="econ-herd-size" inputmode="numeric" min="1" step="1" value="${herdSize}" />
          <span class="hint">${t('econ.herd_size_hint')}</span>
        </div>
      </div>`;

  return `${inputsHtml}<div class="econ-results-body">${renderEconomicsBody(result, state)}</div>`;
}

/**
 * Ekonomi paneli input handler'ları — süt fiyatı / sürü boyutu değişince YALNIZ
 * çıktı bölümünü (.econ-results-body) günceller; <input> elemanları yeniden
 * yaratılmaz, böylece masaüstünde ve mobilde odak/klavye/ara-giriş korunur.
 *
 * @param {HTMLElement} container - sonuç paneli kök elementi
 * @param {object} result - rationResult
 * @param {object} state - app state (state.economics okunur/yazılır)
 * @param {Function} [onChange] - ekonomi geçerli değerle değişince çağrılır
 */
export function attachEconomicsHandlers(container, result, state, onChange) {
  const econCard = container.querySelector('.card[data-card="econ"]') || container;
  const priceInput = econCard.querySelector('#econ-milk-price');
  const herdInput  = econCard.querySelector('#econ-herd-size');
  const bodyEl     = econCard.querySelector('.econ-results-body');
  if (!priceInput || !herdInput) return;

  const updateBody = (previewEcon) => {
    if (bodyEl) {
      bodyEl.innerHTML = renderEconomicsBody(result, { ...state, economics: previewEcon });
    }
  };

  const handleInput = () => {
    state.economics ??= { milkPrice_tl: 18, herdSize: 1 };
    const rawP = priceInput.value.trim();
    const rawH = herdInput.value.trim();

    let changedValid = false;
    let previewPrice = parseValidMilkPrice(state.economics.milkPrice_tl, 18);
    let previewHerd  = parseValidHerdSize(state.economics.herdSize, 1);

    if (rawP === '') {
      // Kullanıcı eski değeri sildi — input'u zorla 18'e döndürme; önizlemede 0 göster
      previewPrice = 0;
    } else {
      const pNum = Number(rawP);
      if (Number.isFinite(pNum) && pNum >= 0) {
        previewPrice = pNum;
        if (state.economics.milkPrice_tl !== pNum) {
          state.economics.milkPrice_tl = pNum;
          changedValid = true;
        }
      }
    }

    if (rawH === '') {
      // Kullanıcı eski değeri sildi — input'u zorla 1'e döndürme; önizlemede 1 hayvan göster
      previewHerd = 1;
    } else {
      const hNum = Number(rawH);
      if (Number.isFinite(hNum) && hNum >= 1) {
        const floored = Math.floor(hNum);
        previewHerd = floored;
        if (state.economics.herdSize !== floored) {
          state.economics.herdSize = floored;
          changedValid = true;
        }
      }
    }

    updateBody({ milkPrice_tl: previewPrice, herdSize: previewHerd });
    if (changedValid && typeof onChange === 'function') onChange();
  };

  const handleBlur = () => {
    state.economics ??= { milkPrice_tl: 18, herdSize: 1 };
    const rawP = priceInput.value.trim();
    const rawH = herdInput.value.trim();

    let normPrice;
    if (rawP === '') {
      normPrice = parseValidMilkPrice(state.economics.milkPrice_tl, 18);
    } else {
      const pNum = Number(rawP);
      normPrice = Number.isFinite(pNum) ? Math.max(0, pNum) : parseValidMilkPrice(state.economics.milkPrice_tl, 18);
    }

    let normHerd;
    if (rawH === '') {
      normHerd = parseValidHerdSize(state.economics.herdSize, 1);
    } else {
      const hNum = Number(rawH);
      normHerd = Number.isFinite(hNum) ? Math.max(1, Math.floor(hNum)) : parseValidHerdSize(state.economics.herdSize, 1);
    }

    const changed = state.economics.milkPrice_tl !== normPrice || state.economics.herdSize !== normHerd;
    state.economics.milkPrice_tl = normPrice;
    state.economics.herdSize     = normHerd;

    if (priceInput.value !== String(normPrice)) priceInput.value = String(normPrice);
    if (herdInput.value !== String(normHerd)) herdInput.value = String(normHerd);

    updateBody({ milkPrice_tl: normPrice, herdSize: normHerd });
    if (changed && typeof onChange === 'function') onChange();
  };

  priceInput.addEventListener('input', handleInput);
  herdInput.addEventListener('input', handleInput);
  priceInput.addEventListener('blur', handleBlur);
  herdInput.addEventListener('blur', handleBlur);
}
