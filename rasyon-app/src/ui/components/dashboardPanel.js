
        
        /**
 * Dashboard Paneli (FAZ 15.1)
 *
 * Programa giriş ekranı — son rasyon özeti, sürü durumu, IOFC tahmini,
 * son gözlem trendi, hatırlatıcılar/uyarılar ve hızlı işlem butonları.
 */

import {
  animalProfileGetAll,
  herdGroupGetAll,
  observationGetAll,
  rationGetAll,
  getActiveFarmId,
  farmGetById,
  compareObservationsDesc,
  compareObservationsAsc
} from '../../data/db.js';
import { getAllFeeds } from '../../data/feedService.js';
import { calcEconomics, recalcLiveRationCost } from '../../core/economics.js';
import { calcLinearTrend } from '../../core/observationAnalysis.js';
import { interpretDCAD } from '../../core/dcad.js';
import { getSettings } from '../../data/settings.js';
import { weightToDisplay, weightUnit, formatWeight } from '../unitFormat.js';
import { escHtml, fmt } from '../utils.js';
import { t, feedDisplayName, getLanguage } from '../i18n.js';
import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);

let trendChartInstance = null;

/** Laktasyon dönemi etiketi (dil-duyarlı; bilinmeyen → '—'). */
function stageLabel(key) {
  const v = t(`stages.${key}`);
  return v === `stages.${key}` ? '—' : v;
}

/**
 * Dashboard'u verilen container'a render eder.
 *
 * @param {HTMLElement} container
 * @param {object} state — global uygulama durumu
 * @param {object} options
 *   @param {(tab: string) => void} options.onNavigate — tab değiştirme callback'i
 */
export async function renderDashboardPanel(container, state, options = {}) {
  const onNavigate = options.onNavigate || (() => {});

  // Veri toplamak için paralel sorgular (IndexedDB yoksa boş diziye düş)
  const [profiles, groups, observationsRaw, rations, feeds] = await Promise.all([
    animalProfileGetAll().catch(() => []),
    herdGroupGetAll().catch(() => []),
    observationGetAll().catch(() => []),
    rationGetAll().catch(() => []),
    getAllFeeds().catch(() => [])
  ]);

  // observationGetAll() IndexedDB primary-key (ekleme) sırasında döner —
  // tarih ve kayıt zamanı (saat, dakika, saniye) sıralı olarak en yeni ilk azalan sırala.
  const observations = [...observationsRaw].sort(compareObservationsDesc);

  const lastResult = state.rationResult || null;
  const lastAt = state.lastOptimizedAt ? new Date(state.lastOptimizedAt) : null;
  // Optimize anındaki hayvan snapshot'ı (yoksa güncel forma düş — geriye uyumlu)
  const lastAnimal = state.lastOptimizedAnimal || state.animal || {};
  const milkPrice = state.economics?.milkPrice_tl ?? 18;
  const units = getSettings().units;   // FAZ 15.2: ağırlık göstergeleri için birim tercihi

  const totalAnimals = groups.reduce((s, g) => s + (g.animalCount || 0), 0);

  // Sürü-ölçek IOFC tahmini — Çiftlik Panelindeki profillere atalı rasyonları topla
  let iofcEstimate = null;
  let productionEstimate = null;
  let feedIntakeEstimate = null;
  let totalAssignedDailyIOFC = 0;
  let totalAssignedCows = 0;
  let totalAssignedMilkYield = 0;
  let totalAssignedECM = 0;
  let totalAssignedDMI = 0;
  let lactatingECM = 0;
  let lactatingDMI = 0;
  let lactatingAssignedCows = 0;
  let totalAssignedRevenue = 0;
  let feedCostMap = {};
  let forageCost = 0;
  let concentrateCost = 0;
  let otherCost = 0;

  let totalAssignedAsFedKg = 0;
  let totalForageDmKg = 0;
  let totalConcentrateDmKg = 0;
  let totalOtherDmKg = 0;
  let totalForageAsFedKg = 0;
  let totalConcentrateAsFedKg = 0;
  let totalOtherAsFedKg = 0;

  let includeDryInIofc = localStorage.getItem('dashIncludeDryInIofc') !== 'false';

  // Sürü sağmal ve kuru inek mevcudunu profiller/gruplar üzerinden hesapla
  let dryAnimalCount = 0;
  let lactatingAnimalCount = 0;
  if (profiles && profiles.length > 0) {
    profiles.forEach(p => {
      const groupSize = groups.find(g => g.id === p.groupId)?.animalCount ?? 0;
      const pStage = p.lactationStage || p.animal?.lactationStage;
      const isDry = pStage === 'far_off' || pStage === 'close_up';
      if (isDry) dryAnimalCount += groupSize;
      else lactatingAnimalCount += groupSize;
    });
  }
  if (lactatingAnimalCount === 0 && totalAnimals > 0) {
    lactatingAnimalCount = Math.max(0, totalAnimals - dryAnimalCount);
  }

  if (profiles && profiles.length > 0) {
    profiles.forEach(p => {
      const groupSize = groups.find(g => g.id === p.groupId)?.animalCount ?? 0;
      if (groupSize === 0) return;

      const pStage = p.lactationStage || p.animal?.lactationStage; const isDry = pStage === 'far_off' || pStage === 'close_up';
      if (!includeDryInIofc && isDry) return;

      if (p.targetRationId) {
        const ration = rations.find(r => r.id === p.targetRationId);
        if (ration && ration.result?.feasible) {
          // Güncel yem fiyatlarıyla canlı maliyet (Çiftlik Paneli ile birebir aynı hesap)
          const liveCostInfo = recalcLiveRationCost(ration.result, feeds);
          const liveTotalCost = liveCostInfo.totalCost;
          const econ = calcEconomics({
            milkYield_kg: p.milkYield ?? 0,
            milkPrice_tl: milkPrice,
            feedCost_tl_day: liveTotalCost,
            dmi_kg: ration.result.dmi?.achieved_kg ?? 0,
            milkFat_pct: p.milkFat,
            milkProtein_pct: p.milkProtein,
            herdSize: groupSize
          });
          totalAssignedDailyIOFC += econ.herd.dailyIOFC_tl;
          totalAssignedMilkYield += (p.milkYield ?? 0) * groupSize;
          totalAssignedECM += econ.daily.ecm_kg * groupSize;
          totalAssignedDMI += econ.daily.dmi_kg * groupSize;
          totalAssignedRevenue += econ.daily.revenue_tl * groupSize;
          totalAssignedCows += groupSize;

          const pStage2 = p.lactationStage || p.animal?.lactationStage;
          if (pStage2 !== 'far_off' && pStage2 !== 'close_up') {
            lactatingECM += econ.daily.ecm_kg * groupSize;
            lactatingDMI += econ.daily.dmi_kg * groupSize;
            lactatingAssignedCows += groupSize;
          }

          const itemsList = ration.result?.items || ration.ingredients;
          if (itemsList) {
            itemsList.forEach(item => {
              const fId = item.feedId || item.id;
              const feedDefObj = feeds.find(f => f.id === fId);
              const dmFrac = feedDefObj && Number(feedDefObj.dm) > 0 ? (Number(feedDefObj.dm) / 100) : 1;
              const unitCost = liveCostInfo.itemCosts.has(item)
                ? liveCostInfo.itemCosts.get(item)
                : (Number(item.costPerDay) || 0);
              const cost = (unitCost || 0) * groupSize;
              
              if (!feedCostMap[fId]) {
                const feedDef = feeds.find(f => f.id === fId);
                const category = feedDef?.category || 'other';
                feedCostMap[fId] = { name: feedDisplayName(feedDef || item) || item.name, cost: 0, category, dailyKg: 0 };
              }
              feedCostMap[fId].cost += cost;
              const asFedKg = item.asFedKg || (item.dmKg / dmFrac) || 0;
              const dmKg = item.dmKg || (asFedKg * dmFrac) || 0;
              feedCostMap[fId].dailyKg += asFedKg * groupSize;
              
              totalAssignedAsFedKg += asFedKg * groupSize;

              const cat = feedCostMap[fId].category;
              if (cat === 'roughage') {
                forageCost += cost;
                totalForageDmKg += dmKg * groupSize;
                totalForageAsFedKg += asFedKg * groupSize;
              } else if (cat === 'grain' || cat === 'protein' || cat === 'byproduct') {
                concentrateCost += cost;
                totalConcentrateDmKg += dmKg * groupSize;
                totalConcentrateAsFedKg += asFedKg * groupSize;
              } else {
                otherCost += cost;
                totalOtherDmKg += dmKg * groupSize;
                totalOtherAsFedKg += asFedKg * groupSize;
              }
            });
          }
        }
      }
    });
  }

  // Eğer çiftlik panelinde en az 1 hayvan için atalı rasyon varsa onu kullan
  if (totalAssignedCows > 0) {
    const avgPerCow = totalAssignedDailyIOFC / totalAssignedCows;
    const avgMilk = totalAssignedMilkYield / totalAssignedCows;
    const mockEcon = calcEconomics({
      milkYield_kg: avgMilk,
      milkPrice_tl: milkPrice,
      feedCost_tl_day: (avgMilk * milkPrice) - avgPerCow, // status hesaplaması için geriye dönük maliyet
      dmi_kg: 20, 
      herdSize: 1
    });

    iofcEstimate = {
      perCow: avgPerCow,
      herd: totalAssignedDailyIOFC,
      monthly: totalAssignedDailyIOFC * 30,
      annual: totalAssignedDailyIOFC * 365,
      status: mockEcon.status,
      assignedCows: totalAssignedCows
    };
    
    productionEstimate = {
      milk_kg: totalAssignedMilkYield,
      ecm_kg: totalAssignedECM,
      dmi_kg: totalAssignedDMI,
      revenue_tl: totalAssignedRevenue,
      fe: lactatingDMI > 0 ? lactatingECM / lactatingDMI : 0,
      assignedCows: lactatingAssignedCows
    };

    // Katkı ve mineraller kesif yem bloğuna dahil edilir; toplam rasyon kuru maddesi paydadır
    const totalDietDm = totalForageDmKg + totalConcentrateDmKg + totalOtherDmKg;
    const totalConcAndOtherDm = totalConcentrateDmKg + totalOtherDmKg;
    const totalConcAndOtherAsFed = totalConcentrateAsFedKg + totalOtherAsFedKg;

    const rawForagePct = totalDietDm > 0 ? (totalForageDmKg / totalDietDm) * 100 : 0;
    const rawConcPct = totalDietDm > 0 ? (totalConcAndOtherDm / totalDietDm) * 100 : 0;
    const avgDmiPerCow = totalAssignedCows > 0 ? (totalAssignedDMI / totalAssignedCows) : 0;

    feedIntakeEstimate = {
      totalAsFed_kg: totalAssignedAsFedKg,
      totalDmi_kg: totalAssignedDMI,
      avgDmiPerCow: avgDmiPerCow,
      foragePct: rawForagePct,
      concentratePct: rawConcPct,
      forageDm_kg: totalForageDmKg,
      concentrateDm_kg: totalConcentrateDmKg,
      otherDm_kg: totalOtherDmKg,
      forageAsFed_kg: totalForageAsFedKg,
      concentrateAsFed_kg: totalConcAndOtherAsFed,
      otherAsFed_kg: totalOtherAsFedKg,
      assignedCows: totalAssignedCows
    };

  } else if (lastResult?.feasible && totalAnimals > 0) {
    // Çiftlik panelinde hiç rasyon ataması yoksa eski mantık (tekil rasyon x toplam hayvan)
    const econ = calcEconomics({
      milkYield_kg: lastAnimal.milkYield ?? 0,
      milkPrice_tl: milkPrice,
      feedCost_tl_day: lastResult.totalCost ?? 0,
      dmi_kg: lastResult.dmi?.achieved_kg ?? 0,
      milkFat_pct: lastAnimal.milkFat,
      milkProtein_pct: lastAnimal.milkProtein,
      herdSize: totalAnimals,
    });
    iofcEstimate = {
      perCow: econ.daily.iofc_tl,
      herd: econ.herd.dailyIOFC_tl,
      monthly: econ.herd.monthlyIOFC_tl,
      annual: econ.herd.annualIOFC_tl,
      status: econ.status,
      assignedCows: totalAnimals
    };
    
    productionEstimate = {
      milk_kg: (lastAnimal.milkYield ?? 0) * totalAnimals,
      ecm_kg: econ.daily.ecm_kg * totalAnimals,
      dmi_kg: econ.daily.dmi_kg * totalAnimals,
      revenue_tl: econ.daily.revenue_tl * totalAnimals,
      fe: (lastAnimal.lactationStage !== 'far_off' && lastAnimal.lactationStage !== 'close_up') ? econ.daily.feedEfficiency : 0,
      assignedCows: totalAnimals
    };

    let fallbackAsFed = 0;
    let fallbackForageDm = 0;
    let fallbackConcDm = 0;
    let fallbackOtherDm = 0;
    let fallbackForageAsFed = 0;
    let fallbackConcAsFed = 0;
    let fallbackOtherAsFed = 0;

    (lastResult.items || []).forEach(it => {
      const fId = it.feedId || it.id;
      const feedDef = feeds.find(f => f.id === fId);
      const cat = feedDef?.category || it.category || 'other';
      const dmFrac = feedDef ? ((feedDef.dm || 100) / 100) : 1;
      const asFed = it.asFedKg || (it.dmKg / dmFrac) || 0;
      const dm = it.dmKg || (asFed * dmFrac) || 0;
      fallbackAsFed += asFed * totalAnimals;
      if (cat === 'roughage') {
        fallbackForageDm += dm * totalAnimals;
        fallbackForageAsFed += asFed * totalAnimals;
      } else if (cat === 'grain' || cat === 'protein' || cat === 'byproduct') {
        fallbackConcDm += dm * totalAnimals;
        fallbackConcAsFed += asFed * totalAnimals;
      } else {
        fallbackOtherDm += dm * totalAnimals;
        fallbackOtherAsFed += asFed * totalAnimals;
      }
    });

    const totalDietDm = fallbackForageDm + fallbackConcDm + fallbackOtherDm;
    const totalConcAndOtherDm = fallbackConcDm + fallbackOtherDm;
    const totalConcAndOtherAsFed = fallbackConcAsFed + fallbackOtherAsFed;

    const rawForagePct = totalDietDm > 0 ? (fallbackForageDm / totalDietDm) * 100 : 0;
    const rawConcPct = totalDietDm > 0 ? (totalConcAndOtherDm / totalDietDm) * 100 : 0;
    const achievedDmi = lastResult.dmi?.achieved_kg || (totalDietDm > 0 ? totalDietDm / totalAnimals : 0);

    feedIntakeEstimate = {
      totalAsFed_kg: fallbackAsFed,
      totalDmi_kg: achievedDmi * totalAnimals,
      avgDmiPerCow: achievedDmi,
      foragePct: rawForagePct,
      concentratePct: rawConcPct,
      forageDm_kg: fallbackForageDm,
      concentrateDm_kg: fallbackConcDm,
      otherDm_kg: fallbackOtherDm,
      forageAsFed_kg: fallbackForageAsFed,
      concentrateAsFed_kg: totalConcAndOtherAsFed,
      otherAsFed_kg: fallbackOtherAsFed,
      assignedCows: totalAnimals
    };
  }


  let iofcTrendPct = null;
  let prodTrendPct = null;

  if (iofcEstimate && rations && rations.length > 0) {
     const now = Date.now();
     const oldRations = rations.filter(r => {
        if (!r.savedAt) return false;
        const d = new Date(r.savedAt).getTime();
        const diffDays = (now - d) / (1000 * 60 * 60 * 24);
        return diffDays > 0.0001 && diffDays <= 30; // Çok kısa bir süre önceki kayıtlar da dahil edilsin
     });

     if (oldRations.length > 0) {
         let sumPrevIOFC = 0;
         let sumPrevMilk = 0;
         let validIofcCount = 0;
         let validMilkCount = 0;

         oldRations.forEach(r => {
            const milk = r.animal?.milkYield;
            const cost = r.totalCostTl || (r.result ? r.result.totalCost : null);
            if (milk && cost) {
               const prevIofc = (milk * milkPrice) - cost;
               if (prevIofc > 0) {
                   sumPrevIOFC += prevIofc;
                   validIofcCount++;
               }
               sumPrevMilk += milk;
               validMilkCount++;
            }
         });

         if (validIofcCount > 0) {
             const avgPrevIofc = sumPrevIOFC / validIofcCount;
             iofcTrendPct = ((iofcEstimate.perCow - avgPrevIofc) / avgPrevIofc) * 100;
         }
         
         if (validMilkCount > 0 && productionEstimate && productionEstimate.assignedCows > 0) {
             const avgPrevMilk = sumPrevMilk / validMilkCount;
             const currentAvgMilk = productionEstimate.milk_kg / productionEstimate.assignedCows;
             prodTrendPct = ((currentAvgMilk - avgPrevMilk) / avgPrevMilk) * 100;
         }
     }
  }

  // Son 7 gün gözlem trendi
  const sevenDayObs = filterLastDays(observations, 7);

  const activeFarmId = getActiveFarmId();
  const activeFarm = activeFarmId ? await farmGetById(activeFarmId).catch(() => null) : null;
  const stockTracking = activeFarm?.stockTracking || {};
  const settingsObj = getSettings();
  const farmName = activeFarm?.name || settingsObj?.farm?.name || (getLanguage() === 'en' ? 'Default Farm' : 'Varsayılan Çiftlik');
  const activeSysCode = activeFarm?.science || settingsObj?.science?.system || 'NASEM2021';
  const activeSysLabel = activeSysCode === 'INRA2018' ? 'INRA 2018' : (activeSysCode === 'NRC2001' ? 'NRC 2001' : 'NASEM 2021');
  const isEn = getLanguage() === 'en';

  // Hatırlatıcılar
  const reminders = buildReminders({ lastResult, observations, profiles, animal: lastAnimal, stockTracking, groups, rations, feedCostMap });

  container.innerHTML = `
    <div class="dashboard">
      <!-- 📖 Sekme Yardımı -->
      <details class="tab-help-accordion" style="margin-bottom:0.25rem; grid-column: 1/-1">
        <summary style="cursor:pointer; font-weight:600; color:var(--primary); display:flex; align-items:center; gap:0.4rem">
          <i class="ti ti-info-circle"></i> ${t('common.tab_help_title')} <span style="font-size:0.75rem; font-weight:400; color:var(--text-muted); margin-left:auto">▾</span>
        </summary>
        <div class="info-box" style="margin-top:0.5rem; font-size:0.85rem; line-height:1.7">
          ${t('tabHelp.dashboard')}
        </div>
      </details>

      <!-- Üst Çiftlik Özet Bandı (Compact Hero) -->
      <div class="dash-hero">
        <div class="dash-hero-left">
          <div class="dash-hero-badges">
            <span class="dash-hero-pill dash-hero-pill-sys" data-nav="settings" title="${isEn ? 'Change scientific system' : 'Bilim sistemini değiştir'}">
              <i class="ti ti-flask"></i> ${escHtml(activeSysLabel)}
            </span>
            <span class="dash-hero-pill dash-hero-pill-herd">
              <i class="ti ti-users"></i> ${totalAnimals.toLocaleString()} ${t('dashboard.head_unit')}
            </span>
            ${iofcEstimate ? `
              <span class="dash-hero-pill dash-hero-pill-iofc">
                <i class="ti ti-coins"></i> ${iofcEstimate.herd.toLocaleString(undefined, { maximumFractionDigits: 0 })} ₺/${isEn ? 'day' : 'gün'} IOFC
              </span>
            ` : ''}
          </div>
          <h2 class="dash-hero-title">
            <i class="ti ti-building-warehouse"></i> ${escHtml(farmName)}
          </h2>
          <p class="dash-hero-sub">
            ${profiles.length} ${t('dashboard.stat_profiles')} · ${groups.length} ${t('dashboard.stat_herd_groups')} · ${rations.length} ${t('dashboard.stat_saved_rations')}
          </p>
        </div>
        <div class="dash-hero-actions">
          <button type="button" class="btn btn-accent" data-nav="ration">
            <i class="ti ti-scale"></i> ${t('dashboard.new_ration')}
          </button>
          <button type="button" class="btn btn-primary" data-nav="animal">
            <i class="ti ti-clipboard-plus"></i> ${t('dashboard.new_profile')}
          </button>
        </div>
      </div>

      <!-- İkonlu Hızlı Aksiyon Kutuları -->
      <div class="card">
        <div class="card-title"><i class="ti ti-bolt"></i> ${t('dashboard.quick_actions')}</div>
        <div class="dash-action-tiles">
          <button type="button" class="dash-action-tile tile-emerald" data-nav="animal">
            <span class="dash-tile-icon"><i class="ti ti-clipboard-plus"></i></span>
            <span class="dash-tile-copy">
              <strong>${t('dashboard.new_profile')} / ${t('dashboard.edit_profile')}</strong>
              <small>${isEn ? 'Weight, yield, stage & BCS' : 'Canlı ağırlık, süt, dönem ve BCS'}</small>
            </span>
            <i class="ti ti-chevron-right dash-tile-arrow"></i>
          </button>
          <button type="button" class="dash-action-tile tile-amber" data-nav="ration">
            <span class="dash-tile-icon"><i class="ti ti-scale"></i></span>
            <span class="dash-tile-copy">
              <strong>${t('dashboard.new_ration')}</strong>
              <small>${isEn ? 'Pick feeds & solve least-cost TMR' : 'Yem seç ve en ekonomik rasyonu çöz'}</small>
            </span>
            <i class="ti ti-chevron-right dash-tile-arrow"></i>
          </button>
          <button type="button" class="dash-action-tile tile-emerald" data-nav="herd">
            <span class="dash-tile-icon"><i class="ti ti-users"></i></span>
            <span class="dash-tile-copy">
              <strong>${t('dashboard.herd_mode')}</strong>
              <small>${isEn ? 'Farm-wide TMR, IOFC & stock' : 'Tüm gruplar için TMR ve stok hesabı'}</small>
            </span>
            <i class="ti ti-chevron-right dash-tile-arrow"></i>
          </button>
          <button type="button" class="dash-action-tile tile-amber" data-nav="prices">
            <span class="dash-tile-icon"><i class="ti ti-coins"></i></span>
            <span class="dash-tile-copy">
              <strong>${t('dashboard.update_prices')}</strong>
              <small>${isEn ? 'Edit current feed ton prices' : 'Güncel yem ton fiyatlarını düzenle'}</small>
            </span>
            <i class="ti ti-chevron-right dash-tile-arrow"></i>
          </button>
          <button type="button" class="dash-action-tile tile-emerald" data-nav="observations">
            <span class="dash-tile-icon"><i class="ti ti-report-analytics"></i></span>
            <span class="dash-tile-copy">
              <strong>${t('dashboard.new_observation')}</strong>
              <small>${isEn ? 'Track milk, BCS & field trends' : 'Süt, BCS ve performans kaydı ekle'}</small>
            </span>
            <i class="ti ti-chevron-right dash-tile-arrow"></i>
          </button>
        </div>
      </div>

      <!-- Sürü Hesaplama Kapsamı Toolbar (Pills) -->
      ${renderScopeBar(includeDryInIofc, lactatingAnimalCount, totalAnimals)}

      <!-- 6 ana kart -->
      <div class="dashboard-grid">
        ${renderLastRationCard(lastResult, lastAt, lastAnimal, milkPrice, units)}
        ${renderHerdStatusCard(profiles, groups, totalAnimals)}
        ${renderIOFCCard(iofcEstimate, totalAnimals, iofcTrendPct)}
        ${renderProductionCard(productionEstimate, totalAnimals, prodTrendPct)}
        ${renderFeedIntakeCard(feedIntakeEstimate, totalAnimals)}
        ${renderFeedCostCard(feedCostMap, forageCost, concentrateCost, otherCost)}
      </div>

      <!-- Hatırlatıcılar & Uyarılar (Yatay kart) -->
      ${renderRemindersCard(reminders)}

      <!-- Trend grafiği -->
      <div class="card mt-2">
        <div class="card-title">
          <i class="ti ti-chart-line"></i> ${t('dashboard.recent_trends')}
          <span class="text-small text-muted" style="font-weight:400;margin-left:auto">
            ${sevenDayObs.length} ${t('dashboard.measurements')}
          </span>
        </div>
        ${sevenDayObs.length < 2
          ? `<div class="empty-state" style="padding:1.5rem">
              <p class="text-muted">
                ${sevenDayObs.length === 0
                  ? t('dashboard.no_obs_7d')
                  : t('dashboard.need_2_obs')}
              </p>
              <button class="btn btn-sm btn-secondary mt-1" data-nav="observations">${t('dashboard.add_obs')}</button>
            </div>`
          : `<div class="dash-trend-mini"><canvas id="dash-trend-chart"></canvas></div>
             <div class="text-small text-muted mt-1">
               ${t('dashboard.total_records', { n: observations.length, p: profiles.length })}
             </div>`
        }
      </div>

      <!-- Veritabanı özet (alt çubuk) -->
      <div class="dash-db-stats text-small text-muted mt-2">
        <span>${t('dashboard.db_stats')}: <i class="ti ti-clipboard-list"></i> ${profiles.length} ${t('dashboard.stat_profiles')}</span>
        <span>•</span>
        <span><i class="ti ti-users"></i> ${groups.length} ${t('dashboard.stat_herd_groups')} (${totalAnimals} ${t('dashboard.head_unit')})</span>
        <span>•</span>
        <span><i class="ti ti-report-analytics"></i> ${observations.length} ${t('dashboard.stat_obs')}</span>
        <span>•</span>
        <span><i class="ti ti-device-floppy"></i> ${rations.length} ${t('dashboard.stat_saved_rations')}</span>
      </div>
    </div>
  `;

  // Hızlı işlem ve uyarı navigasyon butonlarını bağla
  container.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onNavigate(btn.dataset.nav, {
        profileId: btn.dataset.profileId || null,
        obsId: btn.dataset.obsId || null,
        metric: btn.dataset.metric || null,
      });
    });
  });

  // Tıklanabilir hatırlatıcı kartlarına tıklandığında ok butonunu tetikle
  container.querySelectorAll('.dash-reminder[data-clickable="true"]').forEach(item => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('[data-nav]')) return;
      const btn = item.querySelector('[data-nav]');
      if (btn) btn.click();
    });
  });

  // Sürü hesaplama kapsamı segmentli butonları
  container.querySelectorAll('.dash-scope-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      const scope = btn.dataset.scope;
      const includeDry = scope === 'all';
      const currentIncludeDry = localStorage.getItem('dashIncludeDryInIofc') !== 'false';
      if (includeDry === currentIncludeDry) return;

      localStorage.setItem('dashIncludeDryInIofc', includeDry ? 'true' : 'false');

      // 1. Kayar animasyonu ve buton durumlarını anında tetikle
      const scopeBar = container.querySelector('.dash-scope-bar');
      if (scopeBar) {
        scopeBar.setAttribute('data-scope-state', includeDry ? 'all' : 'lactating');
      }
      const pillsContainer = container.querySelector('.dash-scope-pills');
      if (pillsContainer) {
        pillsContainer.setAttribute('data-active', includeDry ? 'all' : 'lactating');
        pillsContainer.querySelectorAll('.dash-scope-pill').forEach(p => {
          p.classList.toggle('active', p.dataset.scope === scope);
        });
      }

      // 2. Açıklama metnini yumuşak geçişle güncelle
      const descEl = container.querySelector('.dash-scope-desc');
      if (descEl) {
        descEl.style.opacity = '0';
        setTimeout(() => {
          descEl.textContent = includeDry
            ? (t('dashboard.scope_desc_all') || 'Tüm sürü ve kuru dönem grupları dahil')
            : (t('dashboard.scope_desc_lactating') || 'Yalnızca aktif süt veren laktasyon grupları');
          descEl.style.opacity = '1';
        }, 120);
      }

      // 3. Geçiş animasyonunun akıcı izlenmesi için paneli hafif bir gecikmeyle tazele
      setTimeout(() => {
        renderDashboardPanel(container, state, options);
      }, 240);
    });
  });

  // Mini trend grafiği
  if (sevenDayObs.length >= 2) {
    drawTrendChart(container.querySelector('#dash-trend-chart'), sevenDayObs);
  }
}

// ─── Kart Render'ları ────────────────────────────────────────────────────────

function renderScopeBar(includeDry, lactatingCount, totalCount) {
  return `
    <div class="dash-scope-bar" data-scope-state="${includeDry ? 'all' : 'lactating'}">
      <div class="dash-scope-info">
        <i class="ti ti-adjustments-horizontal"></i>
        <span class="dash-scope-title">${t('dashboard.herd_calc_scope') || 'Sürü Hesaplama Kapsamı:'}</span>
        <span class="dash-scope-desc text-muted">${includeDry ? (t('dashboard.scope_desc_all') || 'Tüm sürü ve kuru dönem grupları dahil') : (t('dashboard.scope_desc_lactating') || 'Yalnızca aktif süt veren laktasyon grupları')}</span>
      </div>
      <div class="dash-scope-pills" data-active="${includeDry ? 'all' : 'lactating'}" role="group" aria-label="${t('dashboard.herd_calc_scope') || 'Sürü Hesaplama Kapsamı'}">
        <div class="dash-scope-glider" aria-hidden="true"></div>
        <button type="button" class="dash-scope-pill ${!includeDry ? 'active' : ''}" data-scope="lactating" title="${t('dashboard.scope_lactating_tip') || 'Kuru dönemleri hesaplamadan çıkarır'}">
          <i class="ti ti-droplet"></i>
          <span>${t('dashboard.scope_lactating_only') || 'Sadece Sağmallar'}</span>
          <span class="dash-scope-badge">${lactatingCount.toLocaleString()} ${t('dashboard.head_unit') || 'Baş'}</span>
        </button>
        <button type="button" class="dash-scope-pill ${includeDry ? 'active' : ''}" data-scope="all" title="${t('dashboard.scope_all_tip') || 'Kuru dönem gruplarını hesaplamaya dahil eder'}">
          <i class="ti ti-leaf"></i>
          <span>${t('dashboard.scope_include_dry') || 'Kuru Dönemler Dahil'}</span>
          <span class="dash-scope-badge">${totalCount.toLocaleString()} ${t('dashboard.head_unit') || 'Baş'}</span>
        </button>
      </div>
    </div>`;
}

function renderLastRationCard(result, lastAt, animal, milkPrice, units = 'metric') {
  if (!result) {
    return `
      <div class="dash-card">
        <div class="dash-card-title"><i class="ti ti-clipboard-data"></i> ${t('dashboard.latest_ration')}</div>
        <div class="empty-state" style="padding:1rem">
          <p class="text-muted">${t('dashboard.no_ration')}</p>
          <button class="btn btn-primary btn-sm mt-1" data-nav="ration">${t('dashboard.go_optimize')}</button>
        </div>
      </div>`;
  }

  const dmi   = result.dmi?.achieved_kg ?? 0;
  const nel   = result.composition?.nel_mcal ?? 0;
  const cp    = result.composition?.cp_pct ?? 0;
  const cost  = result.totalCost ?? 0;
  const itemsN = result.items?.length ?? 0;
  const feasibleBadge = result.feasible
    ? `<span class="badge-ok status-badge">${t('dashboard.feasible')}</span>`
    : result.relaxation?.applied
      ? `<span class="badge-warn status-badge">${t('dashboard.relaxed')}</span>`
      : `<span class="badge-above status-badge">${t('dashboard.infeasible')}</span>`;

  const econ = result.feasible
    ? calcEconomics({
        milkYield_kg: animal?.milkYield ?? 0,
        milkPrice_tl: milkPrice,
        feedCost_tl_day: cost,
        dmi_kg: dmi,
        milkFat_pct: animal?.milkFat,
        milkProtein_pct: animal?.milkProtein,
      })
    : null;

  const stage = stageLabel(animal?.lactationStage);
  const breed = animal?.breed || 'Holstein';
  const bw    = formatWeight(animal?.bw, units);   // FAZ 15.2: kg/lb birim tercihi
  const my    = animal?.milkYield != null
    ? `${formatWeight(animal.milkYield, units)} ${t('dashboard.milk_per_day')}`   // aynı kartta birim tutarlılığı
    : '—';

  return `
    <div class="dash-card">
      <div class="dash-card-title">
        <i class="ti ti-clipboard-data"></i> ${t('dashboard.latest_ration')} ${feasibleBadge}
      </div>
      <div class="dash-card-sub">
        ${escHtml(breed)} &middot; ${escHtml(bw)} &middot; ${escHtml(stage)} &middot; ${escHtml(my)}
      </div>
      <div class="dash-stats-row">
        <div class="dash-stat">
          <div class="dash-stat-val">${fmt(weightToDisplay(dmi, units), 1)}</div>
          <div class="dash-stat-lbl">${t('dashboard.stat_dmi')} ${weightUnit(units)}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">${fmt(nel, 1)}</div>
          <div class="dash-stat-lbl">NEL Mcal</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">${fmt(cp, 1)}</div>
          <div class="dash-stat-lbl">${t('dashboard.stat_cp')}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">${fmt(cost, 0)}</div>
          <div class="dash-stat-lbl">${t('dashboard.stat_cost')}</div>
        </div>
      </div>
      ${econ
        ? `<div class="dash-card-iofc">
            IOFC: <b>${fmt(econ.daily.iofc_tl, 0)} ${t('dashboard.iofc_per_cow')}</b>
            &middot; ${t('dashboard.feed_milk')}: ${fmt(econ.daily.feedCostPerLiter_tl, 2)} ₺/L
            &middot; FE: ${fmt(econ.daily.feedEfficiency, 2)}
          </div>`
        : ''}
      <div class="dash-card-footer">
        <span class="text-small text-muted">
          ${itemsN} ${t('dashboard.feeds_count')} &middot; ${lastAt ? lastAt.toLocaleString() : '—'}
        </span>
        <button class="btn btn-sm btn-secondary" data-nav="results">${t('dashboard.detail')}</button>
      </div>
    </div>`;
}

function renderHerdStatusCard(profiles, groups, totalAnimals) {
  if (profiles.length === 0) {
    return `
      <div class="dash-card">
        <div class="dash-card-title"><i class="ti ti-users"></i> ${t('dashboard.herd_status')}</div>
        <div class="empty-state" style="padding:1rem">
          <p class="text-muted">${t('dashboard.no_profiles')}</p>
          <button class="btn btn-primary btn-sm mt-1" data-nav="animal">${t('dashboard.add_profile')}</button>
        </div>
      </div>`;
  }

  // Laktasyon dönemine göre dağılım
  const stageCounts = { early: 0, mid: 0, late: 0, far_off: 0, close_up: 0 };
  for (const p of profiles) {
    if (p.lactationStage in stageCounts) stageCounts[p.lactationStage]++;
  }
  const stageItems = Object.entries(stageCounts)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `<li>${stageLabel(k)}: <b>${n}</b></li>`)
    .join('');

  return `
    <div class="dash-card">
      <div class="dash-card-title"><i class="ti ti-users"></i> ${t('dashboard.herd_status')}</div>
      <div class="dash-stats-row">
        <div class="dash-stat">
          <div class="dash-stat-val">${profiles.length}</div>
          <div class="dash-stat-lbl">${t('dashboard.stat_profile')}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">${groups.length}</div>
          <div class="dash-stat-lbl">${t('dashboard.stat_herd_group')}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">${totalAnimals}</div>
          <div class="dash-stat-lbl">${t('dashboard.stat_total_animals')}</div>
        </div>
      </div>
      ${stageItems
        ? `<ul class="dash-stage-list">${stageItems}</ul>`
        : ''}
      <div class="dash-card-footer">
        <span class="text-small text-muted">${t('dashboard.herd_ready', { n: profiles.length })}</span>
        <button class="btn btn-sm btn-secondary" data-nav="herd">${t('dashboard.herd_optimize')}</button>
      </div>
    </div>`;
}

function renderIOFCCard(iofc, totalAnimals, trend) {

  let trendHtml = '';
  if (typeof trend === 'number' && trend !== null && !isNaN(trend)) {
    const isPos = trend >= 0;
    const color = isPos ? 'var(--success)' : 'var(--danger)';
    const icon = isPos ? 'ti-trending-up' : 'ti-trending-down';
    const sign = isPos ? '+' : '';
    trendHtml = `<div style="font-size: 0.75rem; font-weight: 600; color: ${color}; display: flex; align-items: center; gap: 0.2rem; justify-content: center; margin-top: 0.2rem;"><i class="ti ${icon}"></i> ${sign}${trend.toFixed(1)}%</div>`;
  }

  if (!iofc) {
    return `
      <div class="dash-card">
        <div class="dash-card-title"><i class="ti ti-coins"></i> ${t('dashboard.estimated_iofc')}</div>
        <div class="empty-state" style="padding:1rem">
          <p class="text-muted">
            ${totalAnimals === 0
              ? t('dashboard.iofc_no_herd')
              : t('dashboard.iofc_no_ration')}
          </p>
          <button class="btn btn-sm btn-primary mt-1" data-nav="${totalAnimals === 0 ? 'animal' : 'ration'}">
            ${totalAnimals === 0 ? t('dashboard.go_profile') : t('dashboard.build_ration')}
          </button>
        </div>
      </div>`;
  }

  const statusColor = iofc.status.level === 'loss' ? 'var(--danger)'
                    : iofc.status.level === 'low' ? 'var(--warning)'
                    : 'var(--primary)';

  return `
    <div class="dash-card">
      <div class="dash-card-title"><i class="ti ti-coins"></i> ${t('dashboard.estimated_iofc')}</div>
      <div class="dash-stats-row">
        <div class="dash-stat">
          <div class="dash-stat-val" style="color:${statusColor}">${fmt(iofc.perCow, 0)}</div>
          ${trendHtml}
          <div class="dash-stat-lbl">${t('dashboard.stat_cow_day')}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val" style="color:${statusColor}">
            ${iofc.herd.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div class="dash-stat-lbl">${t('dashboard.stat_herd_day')}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">
            ${iofc.monthly.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div class="dash-stat-lbl">${t('dashboard.stat_monthly')}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">
            ${iofc.annual.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div class="dash-stat-lbl">${t('dashboard.stat_annual')}</div>
        </div>
      </div>
      <div class="dash-card-iofc">
        ${t('dashboard.status_label')}: <b style="color:${statusColor}">${escHtml(iofc.status.label)}</b>
        &middot; ${t('dashboard.based_on', { n: iofc.assignedCows || totalAnimals })}
      </div>
      <div class="text-small text-muted mt-1">
        ${t('dashboard.iofc_note')}
      </div>
    </div>`;
}

function renderRemindersCard(reminders) {
  if (reminders.length === 0) {
    return `
      <div class="card mt-2">
        <div class="card-title">
          <i class="ti ti-circle-check"></i> ${t('dashboard.reminders')}
          <span class="text-small text-muted" style="font-weight:400;margin-left:auto">0</span>
        </div>
        <div class="empty-state" style="padding:1.5rem">
          <p class="text-muted">${t('dashboard.no_reminders')}</p>
        </div>
      </div>`;
  }

  return `
    <div class="card mt-2">
      <div class="card-title">
        <i class="ti ti-alert-triangle"></i> ${t('dashboard.reminders')}
        <span class="text-small text-muted" style="font-weight:400;margin-left:auto">
          ${reminders.length}
        </span>
      </div>
      <ul class="dash-reminders">
        ${reminders.map(r => `
          <li class="dash-reminder dash-reminder-${r.level}" ${r.nav ? 'data-clickable="true"' : ''}>
            <span class="dash-reminder-icon"><i class="ti ${r.icon}"></i></span>
            <div class="dash-reminder-body">
              <div class="dash-reminder-title">${escHtml(r.title)}</div>
              ${r.meta ? `
                <div class="dash-reminder-meta">
                  ${r.meta.profile ? `<span class="dash-meta-badge"><i class="ti ti-user-circle"></i> <strong>${t('dashboard.obs_profile_label')}:</strong> ${escHtml(r.meta.profile)}</span>` : ''}
                  ${r.meta.observation ? `<span class="dash-meta-badge"><i class="ti ti-report-analytics"></i> <strong>${t('dashboard.obs_param_label')}:</strong> ${escHtml(r.meta.observation)}</span>` : ''}
                  ${r.meta.record ? `<span class="dash-meta-badge"><i class="ti ti-calendar"></i> <strong>${t('dashboard.obs_record_label')}:</strong> ${escHtml(r.meta.record)}</span>` : ''}
                </div>
              ` : ''}
              <div class="dash-reminder-text">${escHtml(r.text)}</div>
            </div>
            ${r.nav
              ? `<button class="btn btn-sm btn-secondary dash-reminder-action" data-nav="${escHtml(r.nav)}" ${r.profileId ? `data-profile-id="${escHtml(r.profileId)}"` : ''} ${r.obsId ? `data-obs-id="${escHtml(r.obsId)}"` : ''} ${r.metric ? `data-metric="${escHtml(r.metric)}"` : ''} aria-label="Git" title="Gözleme Git"><i class="ti ti-arrow-right"></i></button>`
              : ''}
          </li>
        `).join('')}
      </ul>
    </div>`;
}

// ─── Hatırlatıcı Üreteç ───────────────────────────────────────────────────────

export function buildReminders({ lastResult, observations, profiles, animal = {}, stockTracking = {}, groups = [], rations = [], feedCostMap = {} }) {
  const reminders = [];

  // Rasyon durumu uyarıları
  if (lastResult) {
    if (!lastResult.feasible && lastResult.relaxation?.applied) {
      reminders.push({
        level: 'warn',
        icon: 'ti-alert-triangle',
        title: t('dashboard.rem_relaxed_t'),
        text: t('dashboard.rem_relaxed_x', { n: lastResult.relaxation.violations?.length || 0 }),
        nav: 'results',
      });
    } else if (!lastResult.feasible) {
      reminders.push({
        level: 'danger',
        icon: 'ti-alert-circle',
        title: t('dashboard.rem_infeasible_t'),
        text: t('dashboard.rem_infeasible_x'),
        nav: 'ration',
      });
    }

    // DCAD anormal — dönem (cowPeriod) animal.lactationStage'ten türetilir
    // (resultsPanel.renderDCADPanel ile aynı eşleme); eşik tek kaynak interpretDCAD.
    const dcad = lastResult.composition?.dcad_meq;
    if (Number.isFinite(dcad)) {
      const cowPeriod = animal.lactationStage === 'close_up' ? 'transition'
                      : animal.lactationStage === 'far_off'  ? 'dry_faroff'
                      : 'lactation';
      const di = interpretDCAD(dcad, cowPeriod);
      if (di.status !== 'optimal' && (di.severity === 'high' || di.severity === 'medium')) {
        const dir = di.status === 'below_target' ? t('dashboard.dcad_low') : t('dashboard.dcad_high');
        const fix = cowPeriod === 'transition' ? t('dashboard.fix_anionic') : t('dashboard.fix_buffer');
        reminders.push({
          level: di.severity === 'high' ? 'danger' : 'warn',
          icon: 'ti-bolt',
          title: t('dashboard.rem_dcad_t', { dir, label: di.target.label }),
          text: t('dashboard.rem_dcad_x', { v: dcad.toFixed(1), min: di.target.min, max: di.target.max, fix }),
          nav: 'results',
        });
      }
    }

    // Süt humması riski yüksek
    const fever = lastResult.milkFever;
    if (fever && animal.lactationStage === 'close_up' && (fever.riskLevel === 'high' || fever.riskLevel === 'very_high')) {
      reminders.push({
        level: 'danger',
        icon: 'ti-stethoscope',
        title: t('dashboard.rem_fever_t'),
        text: t('dashboard.rem_fever_x', { level: fever.riskLevel === 'very_high' ? t('dashboard.fever_vhigh') : t('dashboard.fever_high') }),
        nav: 'results',
      });
    }
  }

  // Çiftlik Panelindeki Atalı Rasyonların Riskleri (Aşama 3)
  const evaluatedRations = new Set();
  profiles.forEach(p => {
    if (p.targetRationId && !evaluatedRations.has(p.targetRationId)) {
      evaluatedRations.add(p.targetRationId);
      const ration = rations.find(r => r.id === p.targetRationId);
      
      if (ration) {
        const comp = (ration.result && ration.result.composition) || ration.nutrients || {};
        const fever = (ration.result && ration.result.milkFever) || ration.milkFever;

        if (fever && p.lactationStage === 'close_up' && (fever.riskLevel === 'high' || fever.riskLevel === 'very_high')) {
          reminders.push({
            level: 'danger',
            icon: 'ti-stethoscope',
            title: t('dashboard.rem_fever_t') + ' (' + (p.name || 'Grup') + ')',
            text: t('dashboard.rem_fever_x', { level: fever.riskLevel === 'very_high' ? t('dashboard.fever_vhigh') : t('dashboard.fever_high') }),
            nav: 'herd',
          });
        }
        
        const dcad = comp.dcad_meq;
        if (Number.isFinite(dcad)) {
          const cowPeriod = p.lactationStage === 'close_up' ? 'transition'
                          : p.lactationStage === 'far_off'  ? 'dry_faroff'
                          : 'lactation';
          const di = typeof interpretDCAD === 'function' ? interpretDCAD(dcad, cowPeriod) : null;
          if (di && di.status !== 'optimal' && (di.severity === 'high' || di.severity === 'medium')) {
            const dir = di.status === 'below_target' ? t('dashboard.dcad_low') : t('dashboard.dcad_high');
            const fix = cowPeriod === 'transition' ? t('dashboard.fix_anionic') : t('dashboard.fix_buffer');
            reminders.push({
              level: di.severity === 'high' ? 'danger' : 'warn',
              icon: 'ti-bolt',
              title: t('dashboard.rem_dcad_t', { dir, label: di.target.label }) + ' (' + (p.name || 'Grup') + ')',
              text: t('dashboard.rem_dcad_x', { v: dcad.toFixed(1), min: di.target.min, max: di.target.max, fix }),
              nav: 'herd',
            });
          }
        }

        const ndf = comp.ndf_pct;
        const starch = comp.starch_pct || comp.nfc_pct;
        if (ndf && ndf < 28 && starch && starch > 28) {
             reminders.push({
               level: 'danger',
               icon: 'ti-activity-heartbeat',
               title: (t('dashboard.rem_sara_t') || 'Asidoz (SARA) Riski') + ' (' + (p.name || 'Grup') + ')',
               text: t('dashboard.rem_sara_x') || 'NDF çok düşük (<%28) veya Nişasta yüksek (>%28). Etkili lif (peNDF) ekleyin.',
               nav: 'herd'
             });
        }
      }
    }
  });

  // Gözlem trendi uyarıları (her profil için son ölçümler)
  if (profiles.length > 0 && observations.length > 0) {
    const fmtDate = (dStr) => {
      if (!dStr) return '';
      const d = new Date(dStr);
      return isNaN(d.getTime()) ? dStr : d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' });
    };

    profiles.forEach(profile => {
      const profileObs = observations
        .filter(o => o.profileId === profile.id)
        .sort(compareObservationsDesc)
        .slice(0, 8);   // son 8 ölçüm (en yeni ilk)

      if (profileObs.length >= 2) {
        const series = [...profileObs].reverse(); // kronolojik
        const bcsObs = profileObs.filter(o => Number.isFinite(o.bcs));
        const myObs = profileObs.filter(o => Number.isFinite(o.milkYield));

        const bcsVals = [], bcsDates = [];
        const myVals = [], myDates = [];
        for (const o of series) {
          if (Number.isFinite(o.bcs)) { bcsVals.push(o.bcs); bcsDates.push(o.date); }
          if (Number.isFinite(o.milkYield)) { myVals.push(o.milkYield); myDates.push(o.date); }
        }
        const bcs = calcLinearTrend(bcsVals, { dates: bcsDates, threshold: 0.05 });
        const my  = calcLinearTrend(myVals, { dates: myDates, threshold: 0.1 });

        const group = groups.find(g => g.id === profile.groupId);
        const profileDisplayName = profile.name || profile.id;
        const profileFullName = group ? `${profileDisplayName} (${group.name})` : profileDisplayName;

        if (bcs && bcs.slope < -0.05) {
          const latestBcs = bcsObs[0];
          const earliestBcs = bcsObs[bcsObs.length - 1];
          const dateStr = fmtDate(latestBcs?.date);
          const recordInfo = latestBcs 
            ? `${dateStr} (${latestBcs.bcs.toFixed(2)} BCS, son ${bcsObs.length} kayıt)` 
            : `Son ${profileObs.length} kayıt`;

          reminders.push({
            level: 'warn',
            icon: 'ti-trending-down',
            title: t('dashboard.rem_bcs_down_t', { name: profileDisplayName }),
            text: t('dashboard.rem_bcs_down_x', { slope: bcs.slope.toFixed(3) }) + (earliestBcs && latestBcs && bcsObs.length > 1 ? ` (${earliestBcs.bcs.toFixed(2)} → ${latestBcs.bcs.toFixed(2)})` : ''),
            nav: 'observations',
            profileId: profile.id,
            obsId: latestBcs?.id || profileObs[0]?.id,
            metric: 'bcs',
            meta: {
              profile: profileFullName,
              observation: t('dashboard.obs_bcs_name'),
              record: recordInfo,
            }
          });
        } else if (bcs && bcs.slope > 0.05) {
          const latestBcs = bcsObs[0];
          const earliestBcs = bcsObs[bcsObs.length - 1];
          const dateStr = fmtDate(latestBcs?.date);
          const recordInfo = latestBcs 
            ? `${dateStr} (${latestBcs.bcs.toFixed(2)} BCS, son ${bcsObs.length} kayıt)` 
            : `Son ${profileObs.length} kayıt`;

          reminders.push({
            level: 'warn',
            icon: 'ti-trending-up',
            title: t('dashboard.rem_bcs_up_t', { name: profileDisplayName }),
            text: t('dashboard.rem_bcs_up_x', { slope: bcs.slope.toFixed(3) }) + (earliestBcs && latestBcs && bcsObs.length > 1 ? ` (${earliestBcs.bcs.toFixed(2)} → ${latestBcs.bcs.toFixed(2)})` : ''),
            nav: 'observations',
            profileId: profile.id,
            obsId: latestBcs?.id || profileObs[0]?.id,
            metric: 'bcs',
            meta: {
              profile: profileFullName,
              observation: t('dashboard.obs_bcs_name'),
              record: recordInfo,
            }
          });
        }

        if (my && my.slope < -0.5) {
          const latestMy = myObs[0];
          const earliestMy = myObs[myObs.length - 1];
          const dateStr = fmtDate(latestMy?.date);
          const recordInfo = latestMy 
            ? `${dateStr} (${latestMy.milkYield.toFixed(1)} kg, son ${myObs.length} kayıt)` 
            : `Son ${profileObs.length} kayıt`;

          reminders.push({
            level: 'warn',
            icon: 'ti-trending-down',
            title: t('dashboard.rem_my_down_t', { name: profileDisplayName }),
            text: t('dashboard.rem_my_down_x', { slope: my.slope.toFixed(2) }) + (earliestMy && latestMy && myObs.length > 1 ? ` (${earliestMy.milkYield.toFixed(1)} → ${latestMy.milkYield.toFixed(1)} kg)` : ''),
            nav: 'observations',
            profileId: profile.id,
            obsId: latestMy?.id || profileObs[0]?.id,
            metric: 'milkYield',
            meta: {
              profile: profileFullName,
              observation: t('dashboard.obs_my_name'),
              record: recordInfo,
            }
          });
        }
      }
    });

    // Gözlem güncelleme hatırlatıcısı (uzun süre kayıt yapılmayan profiller)
    const overdueProfiles = [];
    profiles.forEach(profile => {
      const pObs = observations.filter(o => o.profileId === profile.id);
      if (pObs.length > 0) {
        const latestObsDate = new Date(pObs[0].date);
        const daysSince = (Date.now() - latestObsDate.getTime()) / (1000 * 60 * 60 * 24);
        if (daysSince > 14) {
          overdueProfiles.push({ profile, pObs, daysSince: Math.floor(daysSince) });
        }
      }
    });

    if (overdueProfiles.length === 1) {
      const { profile, pObs, daysSince } = overdueProfiles[0];
      const group = groups.find(g => g.id === profile.groupId);
      const profileDisplayName = profile.name || profile.id;
      const profileFullName = group ? `${profileDisplayName} (${group.name})` : profileDisplayName;
      const dStr = fmtDate(pObs[0].date);
      reminders.push({
        level: 'info',
        icon: 'ti-calendar',
        title: t('dashboard.rem_obs_late_t') + ` (${profileDisplayName})`,
        text: t('dashboard.rem_obs_late_x', { d: daysSince }),
        nav: 'observations',
        profileId: profile.id,
        obsId: pObs[0].id,
        meta: {
          profile: profileFullName,
          observation: t('obs.title') || 'Saha Gözlemleri',
          record: `Son kayıt: ${dStr} (${daysSince} gün önce)`,
        }
      });
    } else if (overdueProfiles.length > 1) {
      const names = overdueProfiles.map(o => o.profile.name || o.profile.id);
      const previewNames = names.slice(0, 3).join(', ') + (names.length > 3 ? ` ve ${names.length - 3} profil daha` : '');
      const minDays = Math.min(...overdueProfiles.map(o => o.daysSince));
      reminders.push({
        level: 'info',
        icon: 'ti-calendar',
        title: `${t('dashboard.rem_obs_late_t')} (${overdueProfiles.length} Profil)`,
        text: `${previewNames} için en son ${minDays}+ gündür gözlem girilmedi. Haftalık ölçüm önerilir.`,
        nav: 'observations',
        profileId: overdueProfiles[0].profile.id,
        meta: {
          profile: `${overdueProfiles.length} profil gecikmiş`,
          observation: t('obs.title') || 'Saha Gözlemleri',
          record: previewNames,
        }
      });
    }
  }

  // Profil var ama hiç gözlem yoksa (özet kart)
  if (profiles.length > 0) {
    const profilesWithObs = new Set(observations.map(o => o.profileId));
    const missingProfiles = profiles.filter(p => !profilesWithObs.has(p.id));

    if (missingProfiles.length === 1) {
      const profile = missingProfiles[0];
      const group = groups.find(g => g.id === profile.groupId);
      const profileDisplayName = profile.name || profile.id;
      const profileFullName = group ? `${profileDisplayName} (${group.name})` : profileDisplayName;
      reminders.push({
        level: 'info',
        icon: 'ti-bulb',
        title: t('dashboard.rem_no_obs_t') + ` (${profileDisplayName})`,
        text: t('dashboard.rem_no_obs_x'),
        nav: 'observations',
        profileId: profile.id,
        meta: {
          profile: profileFullName,
          observation: t('obs.title') || 'Saha Gözlemleri',
          record: 'Henüz kayıt girilmedi',
        }
      });
    } else if (missingProfiles.length > 1) {
      const names = missingProfiles.map(p => p.name || p.id);
      const previewNames = names.slice(0, 3).join(', ') + (names.length > 3 ? ` ve ${names.length - 3} profil daha` : '');
      reminders.push({
        level: 'info',
        icon: 'ti-bulb',
        title: `${t('dashboard.rem_no_obs_t')} (${missingProfiles.length} Profil)`,
        text: `${previewNames} için henüz saha gözlem kaydı girilmedi.`,
        nav: 'observations',
        profileId: missingProfiles[0].id,
        meta: {
          profile: `${missingProfiles.length} profil`,
          observation: t('obs.title') || 'Saha Gözlemleri',
          record: previewNames,
        }
      });
    }
  }

  // Stok Takibi uyarıları
  if (stockTracking) {
    Object.keys(stockTracking).forEach(feedId => {
      const stock = stockTracking[feedId];
      // Eğer eski kayıtsa (dailyKg yoksa) veya stok verisi girilmemişse atla
      if (!stock || !stock.stockQty || !stock.planQty) return;

      const dynamicDailyKg = (feedCostMap && feedCostMap[feedId]) ? feedCostMap[feedId].dailyKg : (stock.dailyKg || 0);
      if (!dynamicDailyKg || dynamicDailyKg <= 0) return;

      let stockKg = parseFloat(stock.stockQty);
      if (stock.stockUnit === 'ton') stockKg *= 1000;

      let planDays = parseFloat(stock.planQty);
      if (stock.planUnit === 'hafta') planDays *= 7;
      else if (stock.planUnit === 'ay') planDays *= 30;

      const requiredKg = dynamicDailyKg * planDays;
      const daysWillLast = stockKg / dynamicDailyKg;
      if (daysWillLast < planDays) {
        const missingKg = requiredKg - stockKg;
        let missingText = missingKg >= 1000 
          ? t('dashboard.missing_ton', { val: (missingKg / 1000).toLocaleString(undefined, {maximumFractionDigits:1}) })
          : t('dashboard.missing_kg', { val: missingKg.toLocaleString(undefined, {maximumFractionDigits:1}) });
        
        const isCritical = daysWillLast < 10;
        reminders.push({
          level: isCritical ? 'danger' : 'warn',
          icon: 'ti-packages',
          title: (t('dashboard.stock_alert_title') || 'Stok Uyarısı') + (isCritical ? ` (${t('dashboard.critical')})` : ''),
          text: t('dashboard.stock_alert_text', { feed: stock.feedName || t('dashboard.feed_fallback'), missing: missingText, plan: stock.planQty, unit: stock.planUnit }) + ` (~${Math.floor(daysWillLast)} ${t('dashboard.days_left')})`,
          nav: 'herd',
        });
      }
    });
  }

  // Öncelik sırasına göre sırala: danger > warn > info
  const levelOrder = { danger: 1, warn: 2, info: 3 };
  reminders.sort((a, b) => (levelOrder[a.level] || 99) - (levelOrder[b.level] || 99));

  return reminders;
}

// ─── Yardımcılar ──────────────────────────────────────────────────────────────

function filterLastDays(observations, days) {
  if (!Array.isArray(observations) || observations.length === 0) return [];
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return observations
    .filter(o => o.date && new Date(o.date).getTime() >= cutoff)
    .sort(compareObservationsAsc);   // kronolojik
}

function drawTrendChart(canvas, observations) {
  if (!canvas) return;
  if (trendChartInstance) {
    trendChartInstance.destroy();
    trendChartInstance = null;
  }

  const labels = observations.map(o => {
    const d = new Date(o.date);
    const dateStr = d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' });
    const hasTime = !isNaN(d.getTime()) && (d.getHours() !== 0 || d.getMinutes() !== 0 || d.getSeconds() !== 0);
    const timeObj = hasTime ? d : (o._createdAt ? new Date(o._createdAt) : null);
    const timeStr = timeObj && !isNaN(timeObj.getTime())
      ? ` ${timeObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : '';
    return dateStr + timeStr;
  });
  const myData  = observations.map(o => o.milkYield ?? null);
  const bcsData = observations.map(o => o.bcs ?? null);
  const dmiData = observations.map(o => o.dmiActual ?? null);

  trendChartInstance = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: t('dashboard.chart_milk'),
          data: myData,
          borderColor: 'rgba(16,185,129,1)',
          backgroundColor: 'rgba(16,185,129,0.16)',
          borderWidth: 2.5,
          tension: 0.3,
          pointRadius: 3.5,
          fill: true,
          yAxisID: 'y',
          spanGaps: true,
        },
        {
          label: 'BCS',
          data: bcsData,
          borderColor: 'rgba(245,158,11,1)',
          backgroundColor: 'rgba(245,158,11,0.14)',
          borderWidth: 2.5,
          tension: 0.3,
          pointRadius: 3.5,
          fill: false,
          yAxisID: 'y1',
          spanGaps: true,
        },
        {
          label: t('obs.col_dmi') || 'KMT (kg/g�n)',
          data: dmiData,
          borderColor: 'rgba(14,165,233,1)',
          backgroundColor: 'rgba(14,165,233,0.12)',
          borderWidth: 2,
          tension: 0.3,
          pointRadius: 3,
          fill: false,
          yAxisID: 'y',
          spanGaps: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 11 }, boxWidth: 14 } },
      },
      scales: {
        x: { ticks: { font: { size: 10 }, maxRotation: 0, autoSkip: true } },
        y: {
          beginAtZero: false,
          position: 'left',
          title: { display: true, text: t('dashboard.chart_milk_axis'), font: { size: 10 } },
          ticks: { font: { size: 10 } },
        },
        y1: {
          beginAtZero: false,
          position: 'right',
          min: 2.0,
          max: 5.0,
          title: { display: true, text: 'BCS', font: { size: 10 } },
          grid: { drawOnChartArea: false },
          ticks: { font: { size: 10 } },
        },
      },
    },
  });
}

function renderProductionCard(prod, totalAnimals, trend) {

  let trendHtml = '';
  if (typeof trend === 'number' && trend !== null && !isNaN(trend)) {
    const isPos = trend >= 0;
    const color = isPos ? 'var(--success)' : 'var(--danger)';
    const icon = isPos ? 'ti-trending-up' : 'ti-trending-down';
    const sign = isPos ? '+' : '';
    trendHtml = `<div style="font-size: 0.75rem; font-weight: 600; color: ${color}; display: flex; align-items: center; gap: 0.2rem; justify-content: center; margin-top: 0.2rem;"><i class="ti ${icon}"></i> ${sign}${trend.toFixed(1)}%</div>`;
  }

  if (!prod) {
    return `
      <div class="dash-card">
        <div class="dash-card-title"><i class="ti ti-activity"></i> ${t('dashboard.production_perf') || 'Sürü Performansı & Üretim'}</div>
        <div class="empty-state" style="padding:1rem">
          <p class="text-muted">${totalAnimals === 0 ? t('dashboard.iofc_no_herd') : (t('dashboard.prod_no_data') || 'Sürü performansı için rasyon atanmış profil bulunamadı.')}</p>
          <button class="btn btn-sm btn-primary mt-1" data-nav="${totalAnimals === 0 ? 'animal' : 'herd'}">
            ${totalAnimals === 0 ? t('dashboard.go_profile') : (t('dashboard.herd_optimize') || 'Sürü Modu')}
          </button>
        </div>
      </div>`;
  }

  const feColor = prod.fe >= 1.5 ? 'var(--success)' : prod.fe >= 1.3 ? 'var(--primary)' : 'var(--warning)';

  return `
    <div class="dash-card">
      <div class="dash-card-title"><i class="ti ti-activity"></i> ${t('dashboard.production_perf') || 'Sürü Performansı & Üretim'}</div>
      <div class="dash-stats-row">
        <div class="dash-stat">
          <div class="dash-stat-val">
            ${prod.milk_kg.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div class="dash-stat-lbl">${t('dashboard.stat_total_milk') || 'Toplam Süt (L/Gün)'}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">
            ${prod.revenue_tl.toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div class="dash-stat-lbl">${t('dashboard.stat_revenue') || 'Ciro (₺/Gün)'}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val" style="color:${feColor}">
            ${prod.fe.toFixed(2)}
          </div>
          <div class="dash-stat-lbl">${t('dashboard.stat_fe') || 'Yem Verimi (FE)'}</div>
        </div>
      </div>
      <div class="dash-card-iofc">
        <b style="color:${feColor}">${prod.fe >= 1.5 ? (t('dashboard.fe_excellent') || 'Mükemmel (>1.5)') : prod.fe >= 1.3 ? (t('dashboard.fe_good') || 'İyi (1.3-1.5)') : (t('dashboard.fe_low') || 'Düşük (<1.3)')}</b>
        &middot; ${t('dashboard.based_on', { n: prod.assignedCows !== undefined ? prod.assignedCows : totalAnimals })}
      </div>
      <div class="text-small text-muted mt-1" style="line-height:1.4">
        ${t('dashboard.prod_note') || 'ⓘ FE = ECM / DMI. Sadece rasyon atalı gruplar baz alınmıştır.'}
      </div>
    </div>`;
}

function renderFeedIntakeCard(intake, totalAnimals) {
  if (!intake) {
    return `
      <div class="dash-card">
        <div class="dash-card-title"><i class="ti ti-leaf"></i> ${t('dashboard.feed_intake_title') || 'Yem Tüketimi & TMR Dağılımı (Sürü)'}</div>
        <div class="empty-state" style="padding:1rem">
          <p class="text-muted">${totalAnimals === 0 ? t('dashboard.iofc_no_herd') : (t('dashboard.feed_no_data') || 'Yem tüketimi için rasyon atanmış profil bulunamadı.')}</p>
          <button class="btn btn-sm btn-primary mt-1" data-nav="${totalAnimals === 0 ? 'animal' : 'herd'}">
            ${totalAnimals === 0 ? t('dashboard.go_profile') : (t('dashboard.herd_optimize') || 'Sürü Modu')}
          </button>
        </div>
      </div>`;
  }

  const tmrVal = intake.totalAsFed_kg >= 1000
    ? (intake.totalAsFed_kg / 1000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    : intake.totalAsFed_kg.toLocaleString(undefined, { maximumFractionDigits: 0 });
  const tmrUnit = intake.totalAsFed_kg >= 1000 ? 'TON/GÜN' : 'KG/GÜN';

  const dmiVal = intake.avgDmiPerCow.toFixed(1);

  const foragePctFormatted = intake.foragePct.toFixed(1);
  const concPctFormatted = intake.concentratePct.toFixed(1);
  const forageTon = (intake.forageAsFed_kg / 1000).toFixed(1);
  const concTon = (intake.concentrateAsFed_kg / 1000).toFixed(1);

  return `
    <div class="dash-card">
      <div class="dash-card-title"><i class="ti ti-leaf"></i> ${t('dashboard.feed_intake_title') || 'Yem Tüketimi & TMR Dağılımı (Sürü)'}</div>
      <div class="dash-stats-row">
        <div class="dash-stat">
          <div class="dash-stat-val">${tmrVal} <span style="font-size:0.7rem; font-weight:600; color:var(--text-muted);">${tmrUnit}</span></div>
          <div class="dash-stat-lbl">${t('dashboard.stat_total_tmr') || 'Toplam TMR (Yaş / Gün)'}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val">${dmiVal} <span style="font-size:0.7rem; font-weight:600; color:var(--text-muted);">KG</span></div>
          <div class="dash-stat-lbl">${t('dashboard.stat_avg_dmi') || 'Ort. KMT (İnek/Gün)'}</div>
        </div>
        <div class="dash-stat">
          <div class="dash-stat-val" style="font-size:clamp(0.95rem, 3.2vw, 1.25rem);">%${foragePctFormatted} / %${concPctFormatted}</div>
          <div class="dash-stat-lbl">${t('dashboard.stat_forage_conc') || 'Kaba / Kesif'}</div>
        </div>
      </div>

      <!-- Kaba / Kesif Görsel Segment Çubuğu -->
      <div style="margin: 0.55rem 0 0.4rem 0;">
        <div style="height: 18px; border-radius: 9px; overflow: hidden; display: flex; box-shadow: inset 0 1px 2px rgba(0,0,0,0.12); font-size: 0.67rem; font-weight: 700; line-height: 18px; text-align: center;">
          <div style="width: ${intake.foragePct}%; background: linear-gradient(90deg, #10b981, #059669); color: #ffffff; display: flex; align-items: center; justify-content: center; min-width: ${intake.foragePct > 0 ? '20px' : '0'}; transition: width 0.3s ease;" title="Kaba Yem: %${foragePctFormatted} (${forageTon} Ton/Gün)">
            ${intake.foragePct >= 18 ? `%${Math.round(intake.foragePct)} Kaba` : ''}
          </div>
          <div style="width: ${intake.concentratePct}%; background: linear-gradient(90deg, #fbbf24, #f59e0b); color: #0a1322; display: flex; align-items: center; justify-content: center; min-width: ${intake.concentratePct > 0 ? '20px' : '0'}; transition: width 0.3s ease;" title="Kesif Yem & Katkılar: %${concPctFormatted} (${concTon} Ton/Gün)">
            ${intake.concentratePct >= 18 ? `%${Math.round(intake.concentratePct)} Kesif & Katkı` : ''}
          </div>
        </div>
      </div>

      <div class="text-small text-muted mt-1" style="line-height:1.4">
        ${t('dashboard.feed_intake_note') || 'ⓘ Çiftlik panelindeki atalı rasyonlara dayanır. Katkı ve mineraller kesif yem grubuna dahildir.'}
      </div>
    </div>`;
}

let costChartInstance = null;
function renderFeedCostCard(feedCostMap, forageCost, concentrateCost, otherCost) {
  // Extract top 3 most expensive feeds
  const feedArr = Object.values(feedCostMap).filter(f => f.cost > 0);
  feedArr.sort((a, b) => b.cost - a.cost);
  const top3 = feedArr.slice(0, 3);
  
  const totalCost = forageCost + concentrateCost + otherCost;
  // if (totalCost === 0) return ''; // removed so it always shows up

  // Setup the canvas right after render using setTimeout
  setTimeout(() => {
    const canvas = document.getElementById('dash-feed-cost-chart');
    if (!canvas) return;
    
    const existingChart = Chart.getChart(canvas);
    if (existingChart) {
      existingChart.destroy();
    }
    
    costChartInstance = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: [t('dashboard.forage_cost') || 'Kaba Yem', t('dashboard.conc_cost') || 'Kesif Yem', t('dashboard.other_cost') || 'Katkı/Diğer'],
        datasets: [{
          data: [forageCost, concentrateCost, otherCost],
          backgroundColor: ['#10b981', '#f59e0b', '#38bdf8'],
          borderWidth: 0,
          cutout: '70%'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ' ' + ctx.raw.toLocaleString(undefined, {maximumFractionDigits:0}) + ' ₺'
            }
          }
        }
      }
    });
  }, 100);

  const foragePct = totalCost > 0 ? Math.round((forageCost / totalCost) * 100) : 0;
  const concPct = totalCost > 0 ? Math.round((concentrateCost / totalCost) * 100) : 0;
  const otherPct = totalCost > 0 ? Math.max(0, 100 - foragePct - concPct) : 0;

  return `
    <div class="dash-card">
      <div class="dash-card-title"><i class="ti ti-chart-pie"></i> ${t('dashboard.cost_breakdown') || 'Maliyet Dağılımı'}</div>
      <div style="display:flex; gap:0.75rem; align-items:center; margin-top:0.4rem; min-width:0; overflow:hidden;">
        <div style="width: 95px; height: 95px; position:relative; flex-shrink:0;">
          <canvas id="dash-feed-cost-chart"></canvas>
          <div style="position:absolute; top:50%; left:50%; transform:translate(-50%, -50%); text-align:center; color:var(--text-main); line-height: 1.2; width: 100%;">
             <div style="font-weight:700; font-size:0.9rem;">${totalCost.toLocaleString(undefined, {notation: "compact", maximumFractionDigits: 1})} ₺</div>
             <div style="font-size:0.55rem; font-weight:normal; color:var(--text-muted); text-transform:uppercase;">${t('dashboard.daily_label') || 'GÜNLÜK'}</div>
          </div>
        </div>
        <div style="flex: 1; min-width: 0; font-size: 0.82rem; overflow:hidden;">
          <div style="font-weight:600; margin-bottom:0.4rem; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${t('dashboard.top_expenses') || 'En Çok Harcananlar'}</div>
          <ul style="list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:0.35rem; min-width:0;">
            ${top3.map((f, i) => `
              <li style="display:flex; justify-content:space-between; align-items:center; min-width:0; gap:0.4rem;">
                <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex: 1; min-width: 0;" title="${escHtml(f.name)}">${i+1}. ${escHtml(f.name)}</span>
                <b style="color:var(--text-main); flex-shrink: 0; white-space: nowrap; font-variant-numeric: tabular-nums;">${f.cost.toLocaleString(undefined, {maximumFractionDigits:0})} ₺</b>
              </li>
            `).join('')}
          </ul>
        </div>
      </div>
      <div class="dash-cost-legend">
        <span class="dash-cost-legend-item"><i class="dash-legend-dot" style="background:#10b981"></i>${t('dashboard.forage_cost') || 'Kaba Yem'} <b>%${foragePct}</b></span>
        <span class="dash-cost-legend-item"><i class="dash-legend-dot" style="background:#f59e0b"></i>${t('dashboard.conc_cost') || 'Kesif Yem'} <b>%${concPct}</b></span>
        <span class="dash-cost-legend-item"><i class="dash-legend-dot" style="background:#38bdf8"></i>${t('dashboard.other_cost') || 'Katkı/Diğer'} <b>%${otherPct}</b></span>
      </div>
      <div class="text-small text-muted mt-1" style="line-height:1.4; padding-top: 0.45rem; border-top: 1px solid var(--border);">
        ${t('dashboard.cost_note') || 'ⓘ Hesaplama: Sürü gruplarına atanan rasyonlar ile güncel yem fiyatları çaprazlanarak günlük toplam maliyet tahmin edilmiştir.'}
      </div>
    </div>`;
}
