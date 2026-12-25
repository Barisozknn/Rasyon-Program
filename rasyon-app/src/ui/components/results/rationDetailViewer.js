/**
 * Geçmiş Rasyon Detay & Tam Sonuç Görünümü (FAZ 26 — Aşama 2 & İyileştirmeler)
 *
 * Geçmişten seçilen bir rasyonun BÜTÜN sonuçlar sayfasını (özet kartlar,
 * rasyon bileşenleri, grafikler, besin profili, DCAD, rumen sağlığı,
 * amino asit, yağ asidi, vitamin/mineral, ekonomi vb.) canlı ve eksiksiz render eder.
 */

import { renderHistoryCharts } from '../../charts.js';
import {
  renderRationItemsTable, renderDiagnostics, renderCompositionTable, renderMissingSources,
} from './tables.js';
import { renderDCADPanel } from './dcadPanel.js';
import { renderRumenDynamicsPanel, renderRumenHealthPanel } from './rumenPanel.js';
import { renderAAPanel } from './aminoAcidPanel.js';
import { renderFAPanel } from './fattyAcidPanel.js';
import { renderVitaminTraceMineralPanel } from './vitaminMineralPanel.js';
import { renderEnvironmentalImpactPanel } from './environmentalImpactPanel.js';
import { renderStarchDigestionPanel } from './starchDigestionPanel.js';
import { renderFeedQualityPanel } from './feedQualityPanel.js';
import { renderINRAPanel } from './inraPanel.js';
import { renderCNCPSFractionsPanel } from './cncpsFractionsPanel.js';
import { renderSensitivityPanel } from './sensitivityPanel.js';
import { renderHeatStressPanel } from './heatStressPanel.js';
import { renderEconomicsPanel, attachEconomicsHandlers } from './economicsPanel.js';
import { renderAnimalSummaryCard } from '../animalSummary.js';
import { exportHistoryRationPDF, exportHistoryRationExcel } from './historyExport.js';
import { calcAllRequirements } from '../../../core/animalRequirements.js';
import { getAllFeeds } from '../../../data/feedService.js';
import { rationPut } from '../../../data/db.js';
import { simulateRumenPH24h } from '../../../core/rumenDynamics.js';
import { estimateRationFA, estimateMilkFA, assessFAProfile } from '../../../core/fattyAcids.js';
import { computeAminoAcids } from '../../../solver/rationOptimizer.js';
import {
  methaneMoraes2014, methaneNiu2018, methaneIntensity, methaneCO2eq,
  CH4_ENERGY_MCAL_PER_KG, interpretMethane,
} from '../../../core/methane.js';
import { milkFeverRisk } from '../../../core/dcad.js';
import { t } from '../../i18n.js';
import { escHtml } from '../../utils.js';
import { isUserPro } from '../../../core/licenseManager.js';

let _cachedFeeds = [];
getAllFeeds().then(f => { if (Array.isArray(f) && f.length) _cachedFeeds = f; }).catch(() => {});

export function setDetailViewerFeeds(f) {
  if (Array.isArray(f) && f.length) _cachedFeeds = f;
}

function renderTmrMoisturePanel(comp) {
  const T = comp?.tmr_target_moisture;
  if (!Number.isFinite(T)) return '';
  const rm = comp.tmr_ration_moisture_pct ?? 0;
  const wm = comp.tmr_water_moisture_pct ?? 0;
  const waterKg = comp.tmr_water_add_kg ?? 0;
  const finalMoist = comp.tmr_final_moisture_pct ?? rm;
  const finalMass = comp.tmr_final_mass_kg ?? 0;
  const overTarget = finalMoist > T + 0.5;
  const total = (rm + wm) || 1;
  const rmW = Math.round(rm / total * 100);
  const wmW = 100 - rmW;
  return `
    <div class="card" style="grid-column: 1 / -1">
      <div class="card-title">${t('results.tmr_water_title')}</div>
      <div class="summary-bar">
        <div class="summary-card"><div class="val">${T}%</div><div class="lbl">${t('results.tmr_target')}</div></div>
        <div class="summary-card"><div class="val">${rm}%</div><div class="lbl">${t('results.tmr_from_ration')}</div></div>
        <div class="summary-card"><div class="val">${wm}%</div><div class="lbl">${t('results.tmr_from_water')}</div></div>
        <div class="summary-card"><div class="val">${waterKg}</div><div class="lbl">${t('results.tmr_water_add')}</div></div>
      </div>
      <div class="tmr-moist-bar" title="${t('results.tmr_target')} ${T}%">
        <div class="tmr-seg tmr-seg-ration" style="width:${rmW}%">${rmW >= 14 ? `${t('results.tmr_seg_ration')} ${rm}%` : ''}</div>
        ${wm > 0 ? `<div class="tmr-seg tmr-seg-water" style="width:${wmW}%">${wmW >= 14 ? `${t('results.tmr_seg_water')} ${wm}%` : ''}</div>` : ''}
      </div>
      <div class="text-small text-muted mt-1">${overTarget
        ? t('results.tmr_already_wet', { m: finalMoist })
        : t('results.tmr_water_note', { kg: waterKg, mass: finalMass, t: T })}</div>
    </div>`;
}

function safeRender(fn, fallback = '') {
  try {
    return fn();
  } catch (err) {
    console.warn('[rationDetailViewer] Alt panel render hatası:', err);
    return fallback;
  }
}

/**
 * Bir geçmiş rasyonun tam sonuçlar sayfası HTML'ini üretir.
 * @param {object} ration — DB'den gelen rasyon kaydı (animal, result, input, name, savedAt)
 * @param {object} [opts]
 * @param {boolean} [opts.showActions=true] — Üst eylem butonlarını (PDF/Excel) göster
 * @param {string} [opts.prefix='hist-'] — Canvas id öneki
 * @returns {string} HTML
 */
export function renderRationDetailHTML(ration, { showActions = true, prefix = 'hist-', feeds = null } = {}) {
  if (!ration || !ration.result) {
    return `<div class="empty-state"><p>${t('history.no_detail') || 'Bu kayıtta detay bulunamadı.'}</p></div>`;
  }

  const result = ration.result;
  const comp = result.composition || {};
  const animal = ration.animal || {};
  const dmi = result.dmi || { achieved_kg: comp.dmi_kg || 0, target_kg: 0 };
  const items = result.items || [];
  const diagnostics = result.diagnostics || [];
  const missingSources = result.missingSources || [];
  const totalCost = Number.isFinite(result.totalCost) ? result.totalCost : 0;
  const formattedDate = ration.savedAt ? new Date(ration.savedAt).toLocaleString() : '—';
  const allFeeds = (Array.isArray(feeds) && feeds.length > 0) ? feeds : _cachedFeeds;

  // Eksik gereksinimleri (minerals, vitamins, compositionTargets vb.) hayvan profilinden otomatik tamamla
  let computedReq = null;
  try {
    if (animal && (animal.lactationStage || animal.milkYield || animal.bodyWeight)) {
      computedReq = calcAllRequirements(animal);
    }
  } catch (err) {
    console.warn('[rationDetailViewer] calcAllRequirements hatası:', err);
  }

  const requirements = {
    ...(computedReq || {}),
    ...(result.requirements || {}),
    nel: result.requirements?.nel || computedReq?.nel || {},
    mp: result.requirements?.mp || computedReq?.mp || {},
    minerals: result.requirements?.minerals || computedReq?.minerals || {},
    traceMinerals: result.requirements?.traceMinerals || computedReq?.traceMinerals || {},
    vitamins: result.requirements?.vitamins || computedReq?.vitamins || {},
    compositionTargets: result.requirements?.compositionTargets || computedReq?.compTargets || {},
  };

  // Sonuç nesnesine de aktar (grafikler ve alt modüller için)
  ration.result.requirements = requirements;

  // 1. Rumen pH dinamik simülasyonu eksikse rasyon kompozisyonundan otomatik türet
  if (!result.rumenDynamics || !Number.isFinite(result.rumenDynamics.minPH)) {
    try {
      result.rumenDynamics = simulateRumenPH24h({
        nfcPct: comp.nfc_pct || 0,
        peNDFPct: comp.peNDF_pct || 0,
        starchPct: comp.starch_pct || 0,
        sugarPct: comp.sugar_pct || 0,
        forageRatio: comp.forage_pct || 0,
        fatPct: comp.fat_pct || 0,
      });
    } catch (err) {
      console.warn('[rationDetailViewer] simulateRumenPH24h hatası:', err);
    }
  }

  // 2. Yağ Asidi analizi eksikse yemler ve rasyon bileşenlerinden otomatik türet
  if ((!result.fattyAcids || !result.fattyAcids.diet || !result.fattyAcids.milk) && items.length > 0 && allFeeds.length > 0) {
    try {
      const dietFA = estimateRationFA(items, allFeeds);
      const milkFA = estimateMilkFA(dietFA, {
        peNDFPct: comp.peNDF_pct || 0,
        nfcPct: comp.nfc_pct || 0,
        dmi_kg: dmi.achieved_kg || comp.dmi_kg || 1,
        milkYield_kg: animal?.milkYield || 30,
        targetMilkFatPct: animal?.milkFat,
        breed: animal?.breed,
      });
      const faAssessment = assessFAProfile(dietFA, milkFA);
      result.fattyAcids = { diet: dietFA, milk: milkFA, assessment: faAssessment };
    } catch (err) {
      console.warn('[rationDetailViewer] estimateFA hatası:', err);
    }
  }

  // 3. Amino Asit analizi eksikse rasyon bileşenleri ve yemlerden otomatik türet
  if ((!result.aminoAcids || !result.aminoAcids.supply || !result.aminoAcids.assessment) && items.length > 0 && allFeeds.length > 0) {
    try {
      const aaRes = computeAminoAcids(
        items,
        allFeeds,
        requirements.mp,
        comp,
        animal,
        requirements.system || 'NASEM2021',
        dmi.intakeMultiple || 1
      );
      if (aaRes) {
        result.aminoAcids = aaRes;
      }
    } catch (err) {
      console.warn('[rationDetailViewer] computeAminoAcids hatası:', err);
    }
  }

  // 4. Enterik metan emisyonu eksikse otomatik türet
  if (!result.methane) {
    try {
      const achievedDmi = dmi.achieved_kg || comp.dmi_kg || 20;
      const my = Number(animal.milkYield) || 0;
      const ch4Moraes = methaneMoraes2014(achievedDmi, comp.ndf_pct || 35, comp.cp_pct || 16);
      const ch4Niu = methaneNiu2018(achievedDmi, comp.fat_pct || 3, comp.forage_pct || 45);
      const ch4Intensity = methaneIntensity(ch4Moraes, my);
      result.methane = {
        production_g: ch4Moraes,
        moraes_g: ch4Moraes,
        niu_g: ch4Niu,
        yield_g_per_kg_dmi: achievedDmi > 0 ? Math.round(ch4Moraes / achievedDmi * 10) / 10 : 0,
        intensity_g_per_kg_milk: ch4Intensity,
        co2eq_kg_day: methaneCO2eq(ch4Moraes),
        energyLossMcal: Math.round((ch4Moraes / 1000) * CH4_ENERGY_MCAL_PER_KG * 100) / 100,
        interpretation: interpretMethane(ch4Intensity),
      };
    } catch (err) {
      console.warn('[rationDetailViewer] methane hatası:', err);
    }
  }

  // 5. Süt humması (hipokalsemi) riskini tamamla
  if (!result.milkFever) {
    try {
      const caPctDM = dmi.achieved_kg > 0 ? (comp.ca_g || 0) / dmi.achieved_kg / 10 : 0;
      result.milkFever = milkFeverRisk(comp.dcad_meq ?? 0, caPctDM, animal.parity || 2);
    } catch (err) {
      console.warn('[rationDetailViewer] milkFever hatası:', err);
    }
  }

  const rawMilkPrice =
    ration.economics?.milkPrice_tl ??
    ration.input?.economics?.milkPrice_tl ??
    ration.animal?.milkPrice_tl ??
    ration.result?.economics?.milkPrice_tl;
  const economics = {
    milkPrice_tl: (rawMilkPrice !== undefined && rawMilkPrice !== null && rawMilkPrice !== '' && Number.isFinite(Number(rawMilkPrice)) && Number(rawMilkPrice) >= 0)
      ? Number(rawMilkPrice) : 18,
    herdSize: Math.max(
      1,
      Number(
        ration.economics?.herdSize ??
        ration.input?.economics?.herdSize ??
        ration.animal?.animalCount ??
        ration.animal?.groupSize ??
        ration.animal?.herdSize ??
        ration.result?.economics?.herdSize
      ) || 1
    ),
  };

  // Hayvan profili kısa etiketi
  const stageLabels = {
    early: t('stages.early') || t('profile.stage_early') || 'Erken Laktasyon',
    mid: t('stages.mid') || t('profile.stage_mid') || 'Orta Laktasyon',
    late: t('stages.late') || t('profile.stage_late') || 'Geç Laktasyon',
    far_off: t('stages.far_off') || t('profile.stage_far_off') || 'Kuru (Far-off)',
    close_up: t('stages.close_up') || t('profile.stage_close_up') || 'Yakın Kuru (Close-up)',
  };
  const stageName = stageLabels[animal.lactationStage] || animal.lactationStage || '';
  const animalSub = [
    stageName,
    animal.milkYield ? `${animal.milkYield} kg ${t('profile.milk')}` : '',
    animal.bodyWeight ? `${animal.bodyWeight} kg ${t('profile.bw')}` : '',
  ].filter(Boolean).join(' • ');

  // Süt Yağı / FE ek özet bilgisi
  const milkFatPct = result.fattyAcids?.milk?.estimatedMilkFatPct;

  return `
    <div class="ration-viewer-root" style="display:flex; flex-direction:column; gap:1.25rem;">
      <!-- Üst Başlık & Aksiyon Barı -->
      <div class="card" style="margin:0; padding:1rem 1.25rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;">
        <div>
          <div style="font-size:1.15rem; font-weight:700; color:var(--text-main); display:flex; align-items:center; gap:0.5rem;">
            <i class="ti ti-history" style="color:var(--primary)"></i>
            ${escHtml(ration.name || 'Rasyon')}
          </div>
          <div class="text-small text-muted" style="margin-top:0.2rem;">
            <span><i class="ti ti-calendar"></i> ${formattedDate}</span>
            ${animalSub ? `<span style="margin-left:0.75rem;"><i class="ti ti-dna"></i> ${escHtml(animalSub)}</span>` : ''}
          </div>
        </div>

        ${showActions ? `
          <div class="flex gap-1" style="flex-wrap:wrap; align-items:center;">
            <button class="btn btn-primary btn-sm btn-viewer-load" title="${t('history.btn_load_title')}">
              <i class="ti ti-rotate-clockwise"></i> ${t('history.btn_load')}
            </button>
            <button class="btn btn-secondary btn-sm btn-viewer-pdf" title="${t('history.btn_pdf')}">
              <i class="ti ti-file-type-pdf"></i> ${t('history.btn_pdf')}${!isUserPro() ? ' <span style="background:linear-gradient(135deg,#f59e0b,#d97706); color:#fff; font-size:0.6rem; padding:1px 4px; border-radius:4px; font-weight:700; margin-left:2px; vertical-align:middle">PRO</span>' : ''}
            </button>
            <button class="btn btn-secondary btn-sm btn-viewer-excel" title="${t('history.btn_excel')}">
              <i class="ti ti-file-spreadsheet"></i> ${t('history.btn_excel')}${!isUserPro() ? ' <span style="background:linear-gradient(135deg,#f59e0b,#d97706); color:#fff; font-size:0.6rem; padding:1px 4px; border-radius:4px; font-weight:700; margin-left:2px; vertical-align:middle">PRO</span>' : ''}
            </button>
            <button class="btn btn-secondary btn-sm btn-viewer-delete text-danger" title="${t('common.delete') || 'Sil'}">
              <i class="ti ti-trash"></i> ${t('common.delete') || 'Sil'}
            </button>
          </div>
        ` : ''}
      </div>

      <!-- Bilgilendirme Kutuları (KMT doluluk veya enerji iskontosu) -->
      ${dmi.fillAdjusted && Number.isFinite(dmi.baseDmi) ? `
        <div class="info-box box-warn" style="margin:0 0 0.5rem 0">
          ${t('results.dmi_fill_note', { base: dmi.baseDmi.toFixed(1), adj: (dmi.target_kg || dmi.achieved_kg).toFixed(1), ndf: (comp.ndf_pct || 0).toFixed(0) })}
        </div>
      ` : ''}

      ${dmi.energyDiscountPct > 0 ? `
        <div class="info-box box-info" style="margin:0 0 0.5rem 0">
          ${t('results.energy_discount_note', { pct: dmi.energyDiscountPct })}
        </div>
      ` : ''}

      <!-- Hayvan Profili Özeti -->
      ${renderAnimalSummaryCard(animal, { className: 'card', style: 'margin:0;' })}

      <!-- Özet Başlık Kartları (9 temel kart + varsa süt yağı) -->
      <div class="summary-bar" style="margin:0;">
        <div class="summary-card"${dmi.fillAdjusted ? ` title="${t('results.dmi_fill_card_title', { base: dmi.baseDmi?.toFixed(1) })}"` : ''}>
          <div class="val">${(dmi.achieved_kg || 0).toFixed(1)}${dmi.fillAdjusted ? ' <span style="font-size:0.6em; color:var(--warning)">▼</span>' : ''}</div>
          <div class="lbl">${t('results.sum_dmi')}</div>
        </div>
        <div class="summary-card" title="${t('results.sum_asfed_title')}">
          <div class="val">${(comp.asFed_kg || 0).toFixed(1)}</div>
          <div class="lbl">${t('results.sum_asfed')}</div>
        </div>
        <div class="summary-card" title="${t('results.sum_moisture_title')}">
          <div class="val">${(comp.moisture_pct ?? (100 - (comp.dm_pct ?? 0))).toFixed(0)}%</div>
          <div class="lbl">${comp.tmr_target_moisture != null ? t('results.sum_moisture_raw') : t('results.sum_moisture')}</div>
          ${(comp.tmr_target_moisture != null && comp.tmr_ration_moisture_pct != null)
            ? `<div class="text-muted" style="font-size:0.68rem; margin-top:2px">${t('results.sum_moisture_share', { pct: comp.tmr_ration_moisture_pct.toFixed(1), target: comp.tmr_target_moisture })}</div>`
            : ''}
        </div>
        <div class="summary-card">
          <div class="val">${(comp.nel_mcal || 0).toFixed(1)}</div>
          <div class="lbl">${t('results.sum_nel')}</div>
        </div>
        <div class="summary-card" title="${t('results.nel_density_title')}">
          <div class="val">${(comp.nel_mcal ? comp.nel_mcal / (dmi.achieved_kg || 1) : 0).toFixed(2)}</div>
          <div class="lbl">${t('results.sum_nel_density')}</div>
        </div>
        <div class="summary-card" title="${t('results.mp_title')}">
          <div class="val">${(comp.mp_g || 0).toFixed(0)}</div>
          <div class="lbl">${t('results.sum_mp')}</div>
        </div>
        <div class="summary-card" title="${t('results.cp_title')}">
          <div class="val">${(comp.cp_pct || 0).toFixed(1)}%</div>
          <div class="lbl">${t('results.sum_cp')}</div>
        </div>
        <div class="summary-card">
          <div class="val">${(comp.ndf_pct || 0).toFixed(1)}%</div>
          <div class="lbl">${t('results.sum_ndf')}</div>
        </div>
        <div class="summary-card">
          <div class="val">${totalCost.toFixed(2)}</div>
          <div class="lbl">${t('results.sum_cost')}</div>
        </div>
      </div>

      <!-- Bütün Sonuçlar Tablolar & Grafikler Izgarası (resultsPanel ile birebir aynı düzen) -->
      <div class="results-grid" style="margin:0;">
        <!-- 1. Rasyon Bileşenleri Tablosu -->
        <div class="card">
          <div class="card-title">${t('results.card_items')}</div>
          ${safeRender(() => renderRationItemsTable(items, dmi))}
        </div>

        <!-- 2. Diagnostik & Kısıtlar -->
        <div class="card">
          <div class="card-title">${t('results.card_diagnostics')}</div>
          ${safeRender(() => renderMissingSources(missingSources) + renderDiagnostics(diagnostics, requirements))}
        </div>

        <!-- 3. Enerji & Protein Dengesi Grafiği -->
        <div class="card">
          <div class="card-title">${t('results.card_nutrient_balance')}</div>
          <div class="chart-wrap">
            <div class="chart-inner">
              <canvas id="${prefix}chart-nutrients"></canvas>
            </div>
          </div>
        </div>

        <!-- 4. Mineral Dengesi Grafiği -->
        <div class="card">
          <div class="card-title">${t('results.card_mineral_balance')}</div>
          <div class="chart-wrap">
            <div class="chart-inner">
              <canvas id="${prefix}chart-minerals"></canvas>
            </div>
          </div>
        </div>

        <!-- 5. Rasyon Dağılım Pastası -->
        <div class="card">
          <div class="card-title">${t('results.card_distribution')}</div>
          <div class="chart-wrap chart-wrap-pie" style="height: ${Math.max(340, 240 + (items.length || 0) * 16)}px">
            <div class="chart-inner chart-inner-pie">
              <canvas id="${prefix}chart-pie"></canvas>
            </div>
          </div>
        </div>

        <!-- 6. Besin Profili Tablosu -->
        <div class="card">
          <div class="card-title">${t('results.card_composition')}</div>
          ${safeRender(() => renderCompositionTable(comp))}
        </div>

        <!-- 7. INRA 2018 (varsa) -->
        ${result.inra ? safeRender(() => renderINRAPanel(result)) : ''}

        <!-- 8. TMR Nem Dengesi & Eklenecek Su (varsa) -->
        ${safeRender(() => renderTmrMoisturePanel(comp))}

        <!-- 9. DCAD & İdrar pH -->
        <div class="card" style="grid-column: 1 / -1">
          <div class="card-title">${t('results.card_dcad')}</div>
          ${safeRender(() => renderDCADPanel(comp, animal, result.milkFever, dmi.achieved_kg))}
        </div>

        <!-- 10. Rumen Sağlığı Skoru -->
        <div class="card" style="grid-column: 1 / -1">
          <div class="card-title">${t('results.card_rumen_health')}</div>
          ${safeRender(() => renderRumenHealthPanel(comp, animal))}
        </div>

        <!-- 11. Rumen pH Dinamikleri (varsa) -->
        ${result.rumenDynamics ? safeRender(() => `
          <div class="card" style="grid-column: 1 / -1">
            <div class="card-title">${t('results.card_rumen_ph')}</div>
            ${renderRumenDynamicsPanel(result.rumenDynamics, { canvasId: `${prefix}chart-rumen-ph` })}
          </div>
        `) : ''}

        <!-- 12. Hassasiyet / Gölge Fiyat Analizi (varsa) -->
        ${result.sensitivity?.applicable ? safeRender(() => `
          <div class="card" style="grid-column: 1 / -1">
            <div class="card-title">${t('sens.title')}</div>
            ${renderSensitivityPanel(result.sensitivity)}
          </div>
        `) : ''}

        <!-- 13. CNCPS v6.5 Alt Fraksiyonlar (varsa) -->
        ${result.cncpsSubFractions ? safeRender(() => `
          <div class="card" style="grid-column: 1 / -1">
            <div class="card-title">${t('results.card_cncps')}<span class="badge badge-display">${t('results.display_badge')}</span></div>
            ${renderCNCPSFractionsPanel(result)}
          </div>
        `) : ''}

        <!-- 14. Nişasta Sindirim Profili (varsa) -->
        ${result.starchDigestion && result.starchDigestion.starch_g > 0 ? safeRender(() => `
          <div class="card" style="grid-column: 1 / -1">
            <div class="card-title">${t('results.card_starch')}</div>
            ${renderStarchDigestionPanel(result)}
          </div>
        `) : ''}

        <!-- 15. Yem Kalitesi / Silaj & Mikotoksin (varsa) -->
        ${result.mycotoxinRisk || result.silageQuality ? safeRender(() => `
          <div class="card" style="grid-column: 1 / -1">
            <div class="card-title">${t('results.card_feed_quality')}</div>
            ${renderFeedQualityPanel(result)}
          </div>
        `) : ''}

        <!-- 16. Yağ Asitleri & Süt Yağı (varsa) -->
        ${result.fattyAcids ? safeRender(() => `
          <div class="card" style="grid-column: 1 / -1">
            <div class="card-title">${t('results.card_fatty_acid')}</div>
            ${renderFAPanel(result.fattyAcids, animal)}
          </div>
        `) : ''}

        <!-- 17. Vitamin & İz Mineral Profili -->
        <div class="card" style="grid-column: 1 / -1">
          <div class="card-title">${t('results.card_vitamin_mineral')}</div>
          ${safeRender(() => renderVitaminTraceMineralPanel(comp, requirements, dmi))}
        </div>

        <!-- 18. Isı Stresi Yönetimi (varsa) -->
        ${Number.isFinite(animal.thi) ? safeRender(() => `
          <div class="card" style="grid-column: 1 / -1">
            <div class="card-title">${t('results.card_heat_stress')}</div>
            ${renderHeatStressPanel(animal, result)}
          </div>
        `) : ''}

        <!-- 19. Amino Asit Dengesi -->
        <div class="card" style="grid-column: 1 / -1">
          <div class="card-title">${t('results.card_amino_acid')}</div>
          ${safeRender(() => renderAAPanel(result.aminoAcids))}
        </div>

        <!-- 20. Ekonomik Analiz -->
        <div class="card" data-card="econ" style="grid-column: 1 / -1">
          <div class="card-title">${t('results.card_economics')}</div>
          ${safeRender(() => renderEconomicsPanel(result, { animal, economics }))}
        </div>

        <!-- 21. Çevresel Etki — Enterik Metan (varsa) -->
        ${result.methane ? safeRender(() => `
          <div class="card" data-card="env" style="grid-column: 1 / -1">
            <div class="card-title">${t('results.card_environmental')}<span class="badge badge-display">${t('results.display_badge')}</span></div>
            ${renderEnvironmentalImpactPanel(result, { animal, economics })}
          </div>
        `) : ''}
      </div>
    </div>
  `;
}

/**
 * Üretilen HTML içindeki grafik ve buton olaylarını bağlar.
 * @param {HTMLElement} container
 * @param {object} ration
 * @param {object} [opts]
 */
export function attachRationDetailHandlers(container, ration, { prefix = 'hist-', onLoadRation = null, onDeleteRation = null } = {}) {
  if (!container || !ration || !ration.result) return;

  const rawMilkPrice =
    ration.economics?.milkPrice_tl ??
    ration.input?.economics?.milkPrice_tl ??
    ration.animal?.milkPrice_tl ??
    ration.result?.economics?.milkPrice_tl;
  const economics = {
    milkPrice_tl: (rawMilkPrice !== undefined && rawMilkPrice !== null && rawMilkPrice !== '' && Number.isFinite(Number(rawMilkPrice)) && Number(rawMilkPrice) >= 0)
      ? Number(rawMilkPrice) : 18,
    herdSize: Math.max(
      1,
      Number(
        ration.economics?.herdSize ??
        ration.input?.economics?.herdSize ??
        ration.animal?.animalCount ??
        ration.animal?.groupSize ??
        ration.animal?.herdSize ??
        ration.result?.economics?.herdSize
      ) || 1
    ),
  };
  const viewerState = {
    animal: ration.animal || {},
    economics: { ...economics },
  };

  // Grafikleri render et
  requestAnimationFrame(() => {
    try {
      renderHistoryCharts(container, ration.result, prefix);
    } catch (err) {
      console.warn('[rationDetailViewer] Grafik çizim hatası:', err);
    }
  });

  // Ekonomi paneli interaktif handler'ları (süt fiyatı veya sürü boyutu değişince anlık güncellensin)
  try {
    attachEconomicsHandlers(container, ration.result, viewerState, async () => {
      ration.economics = { ...viewerState.economics };
      if (!ration.input) ration.input = {};
      ration.input.economics = { ...viewerState.economics };
      if (ration.result) ration.result.economics = { ...viewerState.economics };
      try {
        await rationPut(ration);
      } catch (err) {
        console.warn('[rationDetailViewer] rationPut hatası:', err);
      }
    });
  } catch (err) {
    console.warn('[rationDetailViewer] attachEconomicsHandlers hatası:', err);
  }

  // Bu rasyonu yükle / aktif yap butonu
  container.querySelector('.btn-viewer-load')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typeof onLoadRation === 'function') {
      onLoadRation(ration);
    }
  });

  // PDF indirme butonu
  container.querySelector('.btn-viewer-pdf')?.addEventListener('click', (e) => {
    e.stopPropagation();
    exportHistoryRationPDF(ration);
  });

  // Excel indirme butonu
  container.querySelector('.btn-viewer-excel')?.addEventListener('click', (e) => {
    e.stopPropagation();
    exportHistoryRationExcel(ration);
  });

  // Silme butonu (üst aksiyon barı)
  container.querySelector('.btn-viewer-delete')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typeof onDeleteRation === 'function') {
      onDeleteRation(ration);
    }
  });
}
