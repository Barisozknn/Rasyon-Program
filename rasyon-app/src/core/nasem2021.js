/**
 * NASEM 2021 Güncellemeleri Modülü
 * NRC 2001 üzerine NASEM 2021 (8. Baskı) değişiklikleri
 * Kaynak: NASEM (2021) Nutrient Requirements of Dairy Cattle, 8th Rev. Ed.
 *
 * Kritik değişiklikler:
 *   1. İdame NEL katsayısı: 0.08 → 0.10 × BW^0.75 (+%25)
 *   2. Süt NEL protein katsayısı: 0.0547 (ham protein) → 0.0585 (gerçek protein)
 *   3. Gebelik enerji modeli güncellendi (fetal büyüme, 0.00274 katsayı)
 *   4. BCS mobilizasyon: 62.56 → 84 Mcal/BCS birim
 *   5. MP idame: faktöriyel idrar + dışkı + tüy/deri modeli
 *   6. Kolin gereksinimleri eklendi (geçiş dönemi)
 *
 * FAZ 13.1: pipeline'a tam bağlama — calcNELRequirementsNASEM ve
 * calcMPRequirementsNASEM artık nrc2001.js'in tam paritesine sahiptir
 * (heatStress, pregnancyMonth fallback dahil).
 *
 * DÜZELTME (2026-10): nelMilkContentNASEM ayrıştırıldı — NRC 2001'in ham
 * protein katsayısı (0.0547) artık NASEM modunda kullanılmıyor;
 * NASEM 2021 gerçek protein katsayısı (0.0585) uygulanıyor.
 */

import { nelLactation, nelActivity, mpPregnancy } from './nrc2001.js';
import { adjustNELMaintenanceForHeat } from './heatStress.js';

// ─── NASEM 2021 ENERJİ GEREKSİNİMLERİ ───────────────────────────────────────

/**
 * Sütün NEL İçeriği — NASEM 2021
 * NRC 2001'den fark: protein katsayısı ham protein (0.0547) → gerçek protein (0.0585)
 * Kaynak: NASEM 2021 Bölüm 3; Tyrrell & Reid 1965 güncellenmişi
 * @param {number} fat      - Süt yağı (%)
 * @param {number} protein  - Süt proteini (%) — gerçek/true protein kullanılır
 * @param {number} lactose  - Süt laktozu (%, varsayılan 4.8)
 * @returns {number} NEL (Mcal/kg süt)
 */
export function nelMilkContentNASEM(fat, protein, lactose = 4.8) {
  return 0.0929 * fat + 0.0585 * protein + 0.0395 * lactose;
}

/**
 * NEL İdame Gereksinimi — NASEM 2021
 * Değişiklik: 0.10 × BW^0.75 (NRC 2001'de 0.08 idi, +%25 artış)
 * @param {number} bw - Canlı ağırlık (kg)
 * @returns {number} NEL_idame (Mcal/gün)
 */
export function nelMaintenanceNASEM(bw) {
  return 0.10 * Math.pow(bw, 0.75);
}

/**
 * NEL Gebelik Gereksinimi — NASEM 2021 güncellenmiş fetal büyüme modeli
 * Değişiklik: katsayı 0.00318 → 0.00274 (Van Amburgh et al. 2021)
 * @param {number} gestDays - Gebelik günü
 * @param {number} calfBW   - Beklenen buzağı ağırlığı (kg)
 * @returns {number} NEL_gebelik (Mcal/gün)
 */
export function nelPregnancyNASEM(gestDays, calfBW = 45) {
  if (gestDays < 190) return 0;
  // NASEM 2021 güncellenmiş katsayılar (Van Amburgh et al. 2021)
  const cb = calfBW;
  const energy = ((0.00274 * gestDays - 0.0142) * (cb / 45)) / 0.218;
  return Math.max(energy, 0);
}

/**
 * Toplam NEL Gereksinimleri — NASEM 2021
 * FAZ 13.1: pregnancyMonth fallback + heatStress entegre (nrc2001.js paritesi)
 * @param {object} animal - Hayvan profili
 * @returns {object} NEL gereksinim bileşenleri
 */
export function calcNELRequirementsNASEM(animal) {
  const {
    bw, milkYield, milkFat, milkProtein, milkLactose,
    pregnant, gestDays, pregnancyMonth, dailyWalkKm, bcs, targetBcs,
    thi, lactationStage,
  } = animal;

  // Gebelik günü: UI'da ay olarak girilir, gestDays yoksa aydan türet
  const effectiveGestDays = Number.isFinite(gestDays)
    ? gestDays
    : (Number.isFinite(pregnancyMonth) ? pregnancyMonth * 30 : 0);

  // NASEM 2021: gerçek protein katsayısı 0.0585 (NRC 2001: 0.0547 ham protein)
  const nelMilk = nelMilkContentNASEM(milkFat, milkProtein, milkLactose ?? 4.8);
  let maintenance = nelMaintenanceNASEM(bw);

  // Isı stresi düzeltmesi — idame enerjisi %5-20 artar (West et al. 2003)
  const heatAdjusted = Number.isFinite(thi) && thi > 72;
  if (heatAdjusted) {
    maintenance = adjustNELMaintenanceForHeat(maintenance, thi);
  }

  const lactation = nelLactation(milkYield, nelMilk);
  const pregnancy = pregnant ? nelPregnancyNASEM(effectiveGestDays) : 0;
  const activity = nelActivity(bw, dailyWalkKm || 0);
  const mobilization = nelBcsMobilizationNASEM(bcs, targetBcs || bcs);

  const total = maintenance + lactation + pregnancy + activity - mobilization;

  return {
    nelMilkConc: Math.round(nelMilk * 1000) / 1000,
    maintenance: Math.round(maintenance * 100) / 100,
    lactation: Math.round(lactation * 100) / 100,
    pregnancy: Math.round(pregnancy * 100) / 100,
    activity: Math.round(activity * 100) / 100,
    mobilization: Math.round(mobilization * 100) / 100,
    total: Math.round(total * 100) / 100,
    heatAdjusted,
    source: 'NASEM2021',
    // C3: targetBcs girilmemişse mobilizasyon modellenemiyor (NRC ile aynı flag)
    mobilizationWarning: !Number.isFinite(targetBcs) && ['early', 'mid'].includes(lactationStage),
  };
}

// ─── NRC 2001 vs NASEM 2021 KARŞILAŞTIRMA ───────────────────────────────────

/**
 * İki sistem arasındaki farkı hesapla
 * @param {object} nrc2001Result  - calcNELRequirements() çıktısı
 * @param {object} nasem2021Result - calcNELRequirementsNASEM() çıktısı
 * @returns {object} Fark raporu
 */
export function compareNRCvsNASEM(nrc2001Result, nasem2021Result) {
  const maintDiff = nasem2021Result.maintenance - nrc2001Result.maintenance;
  const totalDiff = nasem2021Result.total - nrc2001Result.total;
  const maintPct = (maintDiff / nrc2001Result.maintenance) * 100;

  return {
    maintenanceDiff: Math.round(maintDiff * 100) / 100,
    maintenancePctChange: Math.round(maintPct * 10) / 10,
    totalDiff: Math.round(totalDiff * 100) / 100,
    totalPctChange: Math.round((totalDiff / nrc2001Result.total) * 100 * 10) / 10,
    note: 'NASEM 2021 idame gereksinimi NRC 2001\'den ~%25 yüksektir',
  };
}

// ─── NASEM 2021 PROTEİN GÜNCELLEMELERİ ──────────────────────────────────────

/**
 * Toplam MP Gereksinimleri — NASEM 2021
 * FAZ 13.1: nrc2001.js calcMPRequirements paritesi (pregnancyMonth fallback dahil)
 * NASEM 2021 Tam Faktöriyel Model: idrar MP, tüy TP, dışkı TP ayrı hesaplanır.
 * @param {object} animal - Hayvan profili
 * @param {number} dmi - Kuru madde tüketimi (kg/gün)
 * @param {number} ndf - Rasyon NDF yüzdesi (varsayılan 32)
 * @returns {object} MP gereksinim bileşenleri (g/gün)
 */
export function calcMPRequirementsNASEM(animal, dmi = 0, ndf = 32) {
  const { bw, milkYield, milkProtein, pregnant, gestDays, pregnancyMonth } = animal;

  const effectiveGestDays = Number.isFinite(gestDays)
    ? gestDays
    : (Number.isFinite(pregnancyMonth) ? pregnancyMonth * 30 : 0);

  // İdrar (Verimi %100 kabul edilir, doğrudan MP ihtiyacıdır)
  const urineMP = (53 * 6.25 * bw) / 1000;

  // Tüy / Deri (Scurf) TP
  const scurfTP = 0.20 * Math.pow(bw, 0.60) * 0.85;

  // Dışkı (Fecal) TP
  const fecalTP = (11.62 + 0.134 * ndf) * dmi * 0.73;

  // Süt TP
  const milkTP = milkYield * 10 * milkProtein;

  // Gebelik MP: mpPregnancy fonksiyonu NRC 2001'den gelir ve içindeki 0.33 verim zaten uygulanmıştır.
  // Kılavuz: Gebelik ayrı 0.33 ile bölünür, 0.69 ile değil.
  const pregnancyMP = pregnant ? mpPregnancy(effectiveGestDays) : 0;

  const targetEfficiency = 0.69;

  // İdame kalemi: tüy ve dışkının verime bölünmesi + idrar
  const maintenance = (scurfTP + fecalTP) / targetEfficiency + urineMP;
  
  // Laktasyon kalemi
  const lactation = milkTP / targetEfficiency;
  
  const total = maintenance + lactation + pregnancyMP;

  return {
    maintenance: Math.round(maintenance),
    lactation: Math.round(lactation),
    pregnancy: Math.round(pregnancyMP),
    total: Math.round(total),
    scurf: Math.round(scurfTP / targetEfficiency), // detay gösterimi için (MP katkısı)
    fecal: Math.round(fecalTP / targetEfficiency), // detay gösterimi için (MP katkısı)
    urine: Math.round(urineMP),                    // detay gösterimi için (MP olarak)
    raw: {
      scurfTP: Math.round(scurfTP * 10) / 10,
      fecalTP: Math.round(fecalTP),
      milkTP: Math.round(milkTP),
      targetEfficiency,
    },
    source: 'NASEM2021',
  };
}

// ─── BCS MOBİLİZASYON (NASEM 2021) ──────────────────────────────────────────

/**
 * BCS kaybından enerji katkısı — NASEM 2021 güncellenmiş değerler
 * NASEM 2021: 1 BCS birimi = 84 Mcal NEL (NRC 2001'de ~62.56 idi)
 * @param {number} currentBcs  - Mevcut BCS
 * @param {number} targetBcs   - Hedef BCS (laktasyon sonu)
 * @returns {number} Günlük mobilizasyon katkısı (Mcal/gün)
 */
export function nelBcsMobilizationNASEM(currentBcs, targetBcs) {
  if (!Number.isFinite(currentBcs) || !Number.isFinite(targetBcs)) return 0;
  const bcsDiff = currentBcs - targetBcs;
  if (Math.abs(bcsDiff) < 0.01) return 0;
  const dailyRate = bcsDiff / 305;
  return dailyRate * 84; // NASEM 2021: 84 Mcal/BCS birimi
}

// ─── NASEM 2021 TAM HESAPLAMA ────────────────────────────────────────────────

/**
 * NASEM 2021 tam hesaplama çıktısı (NEL + MP)
 * @param {object} animal - Hayvan profili
 * @returns {object} Tüm NASEM 2021 gereksinimleri
 */
export function calcNASEM2021(animal) {
  const nel = calcNELRequirementsNASEM(animal);
  const mp = calcMPRequirementsNASEM(animal);
  return { nel, mp, source: 'NASEM2021' };
}
