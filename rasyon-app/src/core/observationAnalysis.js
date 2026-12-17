/**
 * Saha Gözlem Analizi (FAZ 11B)
 *
 * Tahmin vs gerçek karşılaştırması, trend analizi, korelasyon.
 *
 * Kaynaklar:
 *   - Hutjens (2010): performans takibi için süt verim varyasyonu
 *   - DairyComp/Afimilk standartları: haftalık ölçüm sıklığı
 */

import { calcDMI } from './dmi.js';
import { calcEconomics } from './economics.js';

/**
 * Bir profilin gözlemleri ile rasyon tahminlerini karşılaştır
 *
 * @param {object[]} observations - sahada toplanan kayıtlar (tarih sıralı, en yeniden başlar)
 * @param {object} animalProfile  - hayvan profili (rasyon hedefi)
 * @param {object} [options]
 *   @param {string} [options.dmiMethod] - FAZ 17.3: çözülmüş KMT yöntemi ('NRC2001'|'deSouza2019');
 *     verilmezse calcDMI varsayılanı (NRC2001) — geriye uyumlu. Optimizer ile tutarlı tahmin için
 *     çağıran taraf bilim sistemine göre çözülmüş yöntemi geçer (resolveDmiMethod).
 * @returns {object} { trend, latest, summary }
 */
export function analyzeObservations(observations, animalProfile, options = {}) {
  if (!observations || observations.length === 0) {
    return {
      empty: true,
      trend: null,
      latest: null,
      summary: 'Henüz gözlem yok.',
    };
  }

  // En yeni gözlem (tarih sıralı yeniden eskiye varsayımı)
  const latest = observations[0];

  // Tahmin: hayvan profilinden beklenen DMI ve süt verimi
  // FAZ 17.3: KMT yöntemi (verilmişse) optimizer ile tutarlı olsun diye geçirilir.
  const predictedDMI = animalProfile ? calcDMI(animalProfile, options.dmiMethod).dmi : null;
  const predictedMY = animalProfile?.milkYield || null;

  // Trendler (en az 2 gözlem gerekli — tarih aralığı >= 1 gün ise haftalık eğim, aksi halde ölçüm başına)
  let myTrend = null, bcsTrend = null, dmiTrend = null;
  if (observations.length >= 2) {
    const series = [...observations].reverse();  // kronolojik
    const extractSeries = (field) => {
      const vals = [], dates = [];
      for (const o of series) {
        if (Number.isFinite(o?.[field])) {
          vals.push(o[field]);
          dates.push(o.date);
        }
      }
      return { vals, dates };
    };
    const myS = extractSeries('milkYield');
    const bcsS = extractSeries('bcs');
    const dmiS = extractSeries('dmiActual');
    myTrend = calcLinearTrend(myS.vals, { dates: myS.dates, threshold: 0.1 });
    bcsTrend = calcLinearTrend(bcsS.vals, { dates: bcsS.dates, threshold: 0.05 });
    dmiTrend = calcLinearTrend(dmiS.vals, { dates: dmiS.dates, threshold: 0.1 });
  }

  // Tahmin vs gerçek delta
  let myDelta = null, dmiDelta = null;
  if (Number.isFinite(latest.milkYield) && Number.isFinite(predictedMY)) {
    myDelta = {
      actual: latest.milkYield,
      predicted: predictedMY,
      diff: latest.milkYield - predictedMY,
      pct: predictedMY > 0 ? ((latest.milkYield - predictedMY) / predictedMY * 100) : 0,
    };
  }
  if (Number.isFinite(latest.dmiActual) && Number.isFinite(predictedDMI)) {
    dmiDelta = {
      actual: latest.dmiActual,
      predicted: predictedDMI,
      diff: latest.dmiActual - predictedDMI,
      pct: predictedDMI > 0 ? ((latest.dmiActual - predictedDMI) / predictedDMI * 100) : 0,
    };
  }

  // Performans skoru (0-100)
  let perfScore = 100;
  if (myDelta && Math.abs(myDelta.pct) > 15) perfScore -= 25;
  else if (myDelta && Math.abs(myDelta.pct) > 8) perfScore -= 10;
  if (dmiDelta && Math.abs(dmiDelta.pct) > 15) perfScore -= 15;
  if (myTrend && myTrend.slope < -0.5) perfScore -= 15;  // verim düşüyor
  if (bcsTrend && Math.abs(bcsTrend.slope) > 0.05) perfScore -= 10;  // BCS hızlı değişiyor

  return {
    empty: false,
    latest,
    count: observations.length,
    predicted: { dmi: predictedDMI, milkYield: predictedMY },
    myDelta,
    dmiDelta,
    trend: { my: myTrend, bcs: bcsTrend, dmi: dmiTrend },
    performanceScore: Math.max(0, Math.min(100, perfScore)),
    summary: buildSummary(myDelta, dmiDelta, myTrend, bcsTrend),
  };
}

/**
 * Lineer regresyon eğimi (y = a + bx)
 * @param {number[]} values - kronolojik sıralı ölçümler
 * @param {object} [options]
 *   @param {Array<string|Date|number>} [options.dates] - gözlem tarihleri (span ≥ 1 gün ise haftalık eğim)
 *   @param {number} [options.threshold=0.1] - artıyor/düşüş yön eşiği
 * @returns {object|null} { slope, intercept, mean, min, max, n, direction, unit }
 */
export function calcLinearTrend(values, options = {}) {
  if (!values || values.length < 2) return null;
  const n = values.length;
  const threshold = Number.isFinite(options.threshold) && options.threshold > 0 ? options.threshold : 0.1;

  // Tarih bazlı x-ekseni (hafta cinsinden), aynı gün / tarihsiz durumda indeks (per ölçüm)
  let xs = values.map((_, i) => i);
  let unit = 'measurement';
  if (Array.isArray(options.dates) && options.dates.length === n) {
    const times = options.dates.map(d => {
      const t = d instanceof Date ? d.getTime() : new Date(d).getTime();
      return Number.isFinite(t) ? t : NaN;
    });
    if (times.every(Number.isFinite)) {
      const minT = Math.min(...times);
      const maxT = Math.max(...times);
      const DAY_MS = 86400000;
      if (maxT - minT >= DAY_MS) {
        xs = times.map(t => (t - minT) / (7 * DAY_MS));
        unit = 'week';
      }
    }
  }

  const xMean = xs.reduce((s, x) => s + x, 0) / n;
  const yMean = values.reduce((s, v) => s + v, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - xMean) * (values[i] - yMean);
    den += (xs[i] - xMean) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = yMean - slope * xMean;
  return {
    slope: Math.round(slope * 1000) / 1000,
    intercept: Math.round(intercept * 100) / 100,
    mean: Math.round(yMean * 100) / 100,
    min: Math.min(...values),
    max: Math.max(...values),
    n,
    unit,
    direction: slope > threshold ? 'up' : slope < -threshold ? 'down' : 'stable',
  };
}

function buildSummary(myDelta, dmiDelta, myTrend, bcsTrend) {
  const msgs = [];
  if (myDelta) {
    if (myDelta.pct > 10) msgs.push(`✓ Süt verimi tahminin %${myDelta.pct.toFixed(0)} üzerinde — mükemmel`);
    else if (myDelta.pct < -10) msgs.push(`⚠ Süt verimi tahminin %${Math.abs(myDelta.pct).toFixed(0)} altında — rasyon revize edilmeli`);
    else msgs.push(`Süt verimi tahmin aralığında (±%${Math.abs(myDelta.pct).toFixed(0)})`);
  }
  const myUnit = myTrend?.unit === 'week' ? '/hafta' : '/ölçüm';
  if (myTrend?.direction === 'down') msgs.push(`📉 Süt verimi düşüş trendinde (eğim: ${myTrend.slope}${myUnit})`);
  if (myTrend?.direction === 'up') msgs.push(`📈 Süt verimi artış trendinde (eğim: +${myTrend.slope}${myUnit})`);
  if (bcsTrend?.slope < -0.05) msgs.push(`⚠ BCS düşüş trendinde — negatif enerji dengesi olabilir`);
  if (bcsTrend?.slope > 0.05) msgs.push(`⚠ BCS artış trendinde — enerji fazlası`);
  if (dmiDelta && dmiDelta.pct < -15) msgs.push(`⚠ KMT tahminin altında — palatability/sağlık sorunu olabilir`);
  return msgs.length > 0 ? msgs.join(' • ') : 'Performans tahminlerle uyumlu.';
}

/**
 * Performans skoruna göre renkli etiket
 */
export function performanceGrade(score) {
  if (score >= 85) return { grade: 'A', label: 'Mükemmel', color: 'var(--primary)' };
  if (score >= 70) return { grade: 'B', label: 'İyi',      color: 'var(--primary)' };
  if (score >= 50) return { grade: 'C', label: 'Orta',     color: 'var(--warning)' };
  return                { grade: 'D', label: 'Düşük',    color: 'var(--danger)' };
}
