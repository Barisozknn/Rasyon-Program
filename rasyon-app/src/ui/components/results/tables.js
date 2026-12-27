/**
 * Sonuç tabloları (FAZ 15.8 — resultsPanel'den ayrıldı)
 * Rasyon bileşenleri, kısıt diagnostiği, besin profili tablosu.
 */

import { escHtml, fmt } from '../../utils.js';
import { t, feedDisplayName, getLanguage } from '../../i18n.js';

/** Core diagnostics Türkçe etiketlerini İngilizce modda okunaklı İngilizceye çevirir. */
function translateDiagName(name) {
  if (getLanguage() !== 'en' || !name) return name;
  return String(name)
    .replace(/^Nişasta\b/, 'Starch')
    .replace(/^Şeker\b/, 'Sugar')
    .replace(/^Yağ\b/, 'Fat')
    .replace(/^Kaba yem\b/, 'Forage')
    .replace(/^Ca\/P Oranı\b/, 'Ca/P Ratio')
    .replace(/^ω6:ω3 oranı\b/, 'ω6:ω3 ratio')
    .replace(/^TMR Rasyondan Nem Payı \(% final TMR\)/, 'TMR Ration Moisture Share (% final TMR)')
    .replace(/^TMR Nem\b/, 'TMR Moisture')
    .replace(/^UFL \(enerji\)/, 'UFL (energy)')
    .replace(/^PDI \(protein g\/gün\)/, 'PDI (protein g/day)')
    .replace(/^UEL \(doluluk\)/, 'UEL (fill)')
    .replace(/\/gün\b/g, '/day')
    .replace(/%KM/g, '%DM')
    .replace(/100g KM/g, '100g DM');
}

export function renderRationItemsTable(items, dmi) {
  if (!items || items.length === 0) {
    return `<div class="empty-state"><p>${t('results.ration_empty')}</p></div>`;
  }

  const totalDm  = items.reduce((s, i) => s + i.dmKg, 0);
  const totalAsFed = items.reduce((s, i) => s + i.asFedKg, 0);
  const totalCost  = items.reduce((s, i) => s + i.costPerDay, 0);

  return `
    <div class="table-scroll-wrap">
      <table class="ration-items-table">
        <thead>
          <tr>
            <th>${t('results.ti_feed')}</th>
            <th class="num">${t('results.ti_dm_kg')}</th>
            <th class="num">${t('results.ti_asfed_kg')}</th>
            <th class="num">${t('results.ti_pct_dm')}</th>
            <th class="num">${t('results.ti_cost_day')}</th>
          </tr>
        </thead>
        <tbody>
          ${items.map(it => `
            <tr>
              <td>${escHtml(feedDisplayName(it))}</td>
              <td class="num">${it.dmKg.toFixed(2)}</td>
              <td class="num">${it.asFedKg.toFixed(2)}</td>
              <td class="num">${it.pctDm.toFixed(1)}</td>
              <td class="num">${it.costPerDay > 0 ? it.costPerDay.toFixed(2) : '—'}</td>
            </tr>`).join('')}
        </tbody>
        <tfoot>
          <tr>
            <td><b>${t('results.total')}</b></td>
            <td class="num"><b>${totalDm.toFixed(2)}</b></td>
            <td class="num"><b>${totalAsFed.toFixed(2)}</b></td>
            <td class="num"><b>100</b></td>
            <td class="num"><b>${totalCost.toFixed(2)}</b></td>
          </tr>
          <tr>
            <td colspan="5" class="text-muted" style="font-size:0.75rem; font-weight:400">
              ${t('results.target_dmi', { val: dmi.target_kg.toFixed(2), method: dmi.method })}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>`;
}

/** Diagnostik satırı için mini hedef çubuğu (zümrüt / turuncu / kırmızı) üretir. */
function renderDiagGauge(d) {
  const val = Number(d.value);
  const hasMin = Number.isFinite(d.min);
  const hasMax = Number.isFinite(d.max);
  if (!Number.isFinite(val) || (!hasMin && !hasMax)) return '';

  const clamp = (x) => Math.max(4, Math.min(96, x));
  let zoneLeft = 0;
  let zoneWidth = 100;
  let markerPct = 50;

  if (hasMin && hasMax && d.max > d.min) {
    const span = d.max - d.min;
    const lo = d.min - span * 0.45;
    const hi = d.max + span * 0.45;
    const total = hi - lo || 1;
    zoneLeft = ((d.min - lo) / total) * 100;
    zoneWidth = ((d.max - d.min) / total) * 100;
    markerPct = clamp(((val - lo) / total) * 100);
  } else if (hasMin) {
    const ref = Math.max(Math.abs(d.min), 1);
    const lo = d.min >= 0 ? 0 : d.min - ref * 0.5;
    const hi = d.min + ref * 0.45;
    const total = hi - lo || 1;
    zoneLeft = clamp(((d.min - lo) / total) * 100);
    zoneWidth = 100 - zoneLeft;
    markerPct = clamp(((val - lo) / total) * 100);
  } else if (hasMax) {
    const ref = Math.max(Math.abs(d.max), 1);
    const lo = d.max >= 0 ? 0 : d.max - ref * 0.5;
    const hi = d.max + ref * 0.35;
    const total = hi - lo || 1;
    zoneLeft = 0;
    zoneWidth = clamp(((d.max - lo) / total) * 100);
    markerPct = clamp(((val - lo) / total) * 100);
  }

  const st = d.status === 'below' ? 'below' : (d.status === 'above' ? 'above' : 'ok');
  return `
    <span class="diag-gauge diag-gauge-${st}" aria-hidden="true">
      <span class="diag-gauge-zone" style="left:${zoneLeft.toFixed(1)}%; width:${zoneWidth.toFixed(1)}%"></span>
      <span class="diag-gauge-fill" style="width:${markerPct.toFixed(1)}%"></span>
      <span class="diag-gauge-dot" style="left:${markerPct.toFixed(1)}%"></span>
    </span>`;
}

export function renderDiagnostics(diagnostics, requirements) {
  if (!diagnostics || diagnostics.length === 0) return `<p class="text-muted">${t('results.no_data')}</p>`;

  const statusLabel = { ok: t('results.st_ok'), below: t('results.st_below'), above: t('results.st_above') };

  return `
    <div class="table-scroll-wrap">
      <table class="diag-table">
        <thead>
          <tr>
            <th>${t('results.diag_constraint')}</th>
            <th class="num">${t('results.diag_value')}</th>
            <th class="num">${t('results.diag_min')}</th>
            <th class="num">${t('results.diag_max')}</th>
            <th>${t('results.diag_status')}</th>
          </tr>
        </thead>
        <tbody>
          ${diagnostics.map(d => `
            <tr class="status-row-${d.status}">
              <td>${escHtml(translateDiagName(d.name))}</td>
              <td class="num">${fmt(d.value)}</td>
              <td class="num">${d.min !== undefined ? fmt(d.min) : '—'}</td>
              <td class="num">${d.max !== undefined ? fmt(d.max) : '—'}</td>
              <td>
                <div class="diag-status-cell">
                  ${renderDiagGauge(d)}
                  <span class="status-${d.status}">${statusLabel[d.status] ?? d.status}</span>
                </div>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

/**
 * Kaynaksız besin uyarısı (denetim bulgusu): yem setinde hiç kaynağı olmayan
 * iz mineral/vitamin kısıtları LP'den çıkarılır; kullanıcı sessizce yanılmasın diye
 * "premiks/katkı gerekli" uyarısı olarak gösterilir.
 * @param {Array<{key,label,type}>} missing
 * @returns {string} HTML (boşsa '')
 */
export function renderMissingSources(missing) {
  if (!Array.isArray(missing) || missing.length === 0) return '';
  const labels = missing.map(m => escHtml(m.label)).join(', ');
  return `
    <div class="missing-sources-warn" style="padding:0.6rem 0.8rem; margin-bottom:0.75rem; background:rgba(232,146,12,0.12); border-left:3px solid #e8920c; border-radius:4px; font-size:0.88rem">
      <i class="ti ti-alert-triangle"></i> ${t('results.missing_sources')}: <strong>${labels}</strong>
    </div>`;
}

export function renderCompositionTable(c) {
  const dm = t('results.unit_dm');           // %KM / %DM
  const gd = t('results.unit_g_day');         // g/gün / g/day
  const md = t('results.unit_mcal_day');      // Mcal/gün / Mcal/day
  const cp = t('results.comp_cp');            // HP / CP
  const rows = [
    [`NEL (${md})`,                  c.nel_mcal,   2],
    [`${cp} (${gd})`,                c.cp_g,       1],
    [`${cp} (${dm})`,                c.cp_pct,     2],
    [`MP (${gd})`,                   c.mp_g,       1],
    [`RUP (${gd})`,                  c.rup_g,      1],
    [`RDP (${gd})`,                  c.rdp_g,      1],
    [`NDF (${dm})`,                  c.ndf_pct,    2],
    [`ADF (${dm})`,                  c.adf_pct,    2],
    [`aNDF (${dm})`,                 c.aNDF_pct,   2],
    [`NFC (${dm})`,                  c.nfc_pct,    2],
    [`${t('results.comp_starch')} (${dm})`, c.starch_pct, 2],
    [`${t('results.comp_sugar')} (${dm})`,  c.sugar_pct,  2],
    [`${t('results.comp_fat')} (${dm})`,    c.fat_pct,    2],
    [`${t('results.comp_ash')} (${dm})`,    c.ash_pct,    2],
    [`peNDF (${dm})`,                c.peNDF_pct,  2],
    [`${t('results.comp_forage')} (${dm})`, c.forage_pct, 1],
    ['DCAD (mEq/100g)',              c.dcad_meq,   1],
    [`Ca (${gd})`,                   c.ca_g,       2],
    [`P (${gd})`,                    c.p_g,        2],
    [`Mg (${gd})`,                   c.mg_g,       2],
    [`K (${gd})`,                    c.k_g,        2],
    [`Na (${gd})`,                   c.na_g,       2],
    [`S (${gd})`,                    c.s_g,        2],
    [`Cl (${gd})`,                   c.cl_g,       2],
  ];

  return `
    <div style="overflow-x: auto;">
      <table class="diag-table">
        <thead><tr><th>${t('results.comp_nutrient')}</th><th class="num">${t('results.comp_value')}</th></tr></thead>
        <tbody>
          ${rows.map(([label, val, dec]) => `
            <tr><td>${label}</td><td class="num">${fmt(val, dec)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}
