/**
 * CNCPS v6.5 Rumen Fermentasyon Modeli
 * Cornell Net Carbohydrate and Protein System
 * Kaynaklar:
 *   Van Amburgh et al. (2015) JDS 98(9):6361–6380
 *   Tylutki et al. (2008) AFST 143:174–202
 *   Sniffen et al. (1992) JAS 70:3562–3577
 *   Seo et al. (2006) - pasaj hızı denklemleri
 */

import {
  MCP_INTESTINAL_DIGESTIBILITY,
  RDP_TO_MCP_EFFICIENCY,
  TDN_TO_MCP_G_PER_KG,
} from './constants.js';

// ─── PASAJ HIZLARI (Seo et al. 2006, AFST 128:67–84 — CNCPS v6.1/v6.5) ─────

/**
 * Seo et al. (2006) ortak tüketim değişkenleri:
 *   FDMI = kaba yem KMT (kg/gün)
 *   FpBW = kaba yem KMT / canlı ağırlık (g/kg BW)
 *   CpBW = konsantre KMT / canlı ağırlık (g/kg BW)
 */
function seoIntakeVars(dmi, bw, concentrateRatio = 0.45) {
  const safeBw = Math.max(50, num(bw, 600));
  const safeDmi = Math.max(0, num(dmi, 0));
  const c = Math.max(0, Math.min(1, num(concentrateRatio, 0.45)));
  const f = 1 - c;
  const fdmi = safeDmi * f;
  const cdmi = safeDmi * c;
  return {
    fdmi,
    cdmi,
    fpBW: (fdmi / safeBw) * 1000,
    cpBW: (cdmi / safeBw) * 1000,
  };
}

/**
 * Sıvı pasaj hızı — Seo et al. (2006) Denk. 7
 *   Kp_liquid (%/saat) = 4.524 + 0.0223×FpBW + 0.2046×CpBW + 0.344×FDMI
 * @param {number} dmi               - Kuru madde tüketimi (kg/gün)
 * @param {number} bw                - Canlı ağırlık (kg)
 * @param {number} [concentrateRatio=0.45] - Konsantre oranı (0-1, KM bazında)
 * @returns {number} Kp_liquid (%/saat)
 */
export function kpLiquid(dmi, bw, concentrateRatio = 0.45) {
  const { fdmi, fpBW, cpBW } = seoIntakeVars(dmi, bw, concentrateRatio);
  return 4.524 + 0.0223 * fpBW + 0.2046 * cpBW + 0.344 * fdmi;
}

/**
 * Konsantre yem (katı) pasaj hızı — Seo et al. (2006) Denk. 6
 *   Kp_concentrate (%/saat) = 1.169 + 0.1375×FpBW + 0.1721×CpBW
 *
 * Nesne çağrısı: kpConcentrate({ dmi, bw, concentrateRatio }) — doğrudan Seo (2006).
 * Geriye uyumlu konumsal çağrı: kpConcentrate(ndfPct, meIntake, bw).
 * @returns {number} Kp_concentrate (%/saat)
 */
export function kpConcentrate(arg1, arg2, arg3) {
  let dmi, bw, concentrateRatio;
  if (arg1 && typeof arg1 === 'object') {
    ({ dmi, bw, concentrateRatio = 0.45 } = arg1);
  } else {
    const ndfPct = num(arg1, 35);
    const meIntake = num(arg2, 45);
    bw = num(arg3, 600);
    // Geriye uyumlu tahmini dönüşüm (tipik rasyon ME ≈ 2.65 Mcal/kg KM)
    dmi = Math.max(4, meIntake / 2.65);
    concentrateRatio = Math.max(0.10, Math.min(0.75, 1 - (ndfPct - 12) / 48));
  }
  const { fpBW, cpBW } = seoIntakeVars(dmi, bw, concentrateRatio);
  return 1.169 + 0.1375 * fpBW + 0.1721 * cpBW;
}

/**
 * Kaba yem (katı) pasaj hızı — Seo et al. (2006) Denk. 5
 *   Kp_forage (%/saat) = 2.365 + 0.0214×FpBW + 0.0734×CpBW + 0.069×FDMI
 *
 * Nesne çağrısı: kpRoughage({ dmi, bw, concentrateRatio }) — doğrudan Seo (2006).
 * Geriye uyumlu konumsal çağrı: kpRoughage(concentrateRatio, bw, [dmi]).
 * @returns {number} Kp_roughage (%/saat)
 */
export function kpRoughage(arg1, arg2, arg3) {
  let dmi, bw, concentrateRatio;
  if (arg1 && typeof arg1 === 'object') {
    ({ dmi, bw, concentrateRatio = 0.45 } = arg1);
  } else {
    concentrateRatio = Math.max(0, Math.min(1, num(arg1, 0.45)));
    bw = Math.max(50, num(arg2, 600));
    dmi = Number.isFinite(Number(arg3)) && Number(arg3) > 0
      ? Number(arg3)
      : bw * (0.020 + 0.025 * concentrateRatio);
  }
  const { fdmi, fpBW, cpBW } = seoIntakeVars(dmi, bw, concentrateRatio);
  return 2.365 + 0.0214 * fpBW + 0.0734 * cpBW + 0.069 * fdmi;
}

/**
 * Tüm pasaj hızlarını hesapla (Seo et al. 2006)
 * @param {object} params - { dmi, bw, concentrateRatio, ndfPct?, meIntake? }
 * @returns {object} { liquid, concentrate, roughage } (%/saat)
 */
export function calcPassageRates(params) {
  const { dmi, bw, concentrateRatio = 0.45 } = params;
  const p = { dmi, bw, concentrateRatio };
  return {
    liquid: Math.round(kpLiquid(dmi, bw, concentrateRatio) * 100) / 100,
    concentrate: Math.round(kpConcentrate(p) * 100) / 100,
    roughage: Math.round(kpRoughage(p) * 100) / 100,
  };
}

// ─── KARBONHİDRAT FRAKSIYONLARI ─────────────────────────────────────────────

/**
 * Ensile (silaj/haylage) tespiti — taze yeşil otları (fresh/taze/yeşil/hasıl) dışlar.
 * Taze yeşil otlar düşük KM'lidir (<%55) ancak fermentasyon asidi (CA1–CA3) içermez.
 */
function isEnsiledFeed(feed) {
  if (!feed) return false;
  const label = `${feed.id || ''} ${feed.name || ''} ${feed.nameEn || ''}`;
  if (/sila|silage|silaj|haylage|baleage|earlage|snaplage|ccm|high_moisture|highmoisture|_hmc\b/i.test(label)) {
    return true;
  }
  if (/fresh|taze|yeşil|yesil|green|pasture|mera|otlatma|hasıl|hasil|vine|yapra|top/i.test(label)) {
    return false;
  }
  return feed.category === 'roughage' && num(feed.dm, 90) < 55;
}

/**
 * Ortak lif havuzu hesabı (4-havuz ve 8-havuz arasında birebir tutarlılık).
 * uNDF240 verilmişse doğrudan kullanılır; yoksa CNCPS 2.4 × Lignin (ADF×0.127 fallback).
 */
function calcFiberPools(feed) {
  const ndf = num(feed.ndf);
  const adf = num(feed.adf);
  const aNDF = feed.aNDF;
  const lignin = Number.isFinite(Number(feed.lignin)) && Number(feed.lignin) > 0
    ? Number(feed.lignin)
    : adf * 0.127;
  const effectiveANDF = Number.isFinite(Number(aNDF)) && Number(aNDF) > 0
    ? Number(aNDF)
    : ndf * 0.95;
  const rawCC = Number.isFinite(Number(feed.uNDF240)) && Number(feed.uNDF240) > 0
    ? Number(feed.uNDF240)
    : lignin * 2.4;
  // cC efektif NDF'yi aşamaz (cB3 ≥ 0 garantisi)
  const cC = Math.min(rawCC, effectiveANDF);
  const cB3 = Math.max(effectiveANDF - cC, 0);
  return { lignin, effectiveANDF, cC, cB3 };
}

/**
 * CHO Fraksiyonlarını hesapla (4-havuz özeti — 8-havuz calcCHOSubFractions ile birebir kütle dengeli)
 *   choA  = CA1 + CA2 + CA3 + CA4 (şeker + silaj organik asitleri)
 *   choB1 = CB1 + CB2             (nişasta + çözünür lif/pektin; choA + choB1 === NFC, çifte sayım yok!)
 *   choB2 = CB3                   (fermente edilebilir NDF)
 *   choC  = CC                    (sindirilemeyen NDF = uNDF240 veya lignin×2.4)
 *
 * @param {object} feed - yem maddesinin analiz değerleri (% KM bazında)
 * @returns {object} CHO fraksiyonları (% KM) + parçalanma hızları (%/saat)
 */
export function calcCHOFractions(feed) {
  const sub = calcCHOSubFractions(feed);
  const choA = sub.cA1 + sub.cA2 + sub.cA3 + sub.cA4;
  const choB1 = sub.cB1 + sub.cB2;
  const choB2 = sub.cB3;
  const choC = sub.cC;

  // Parçalanma hızları (kd, %/saat) — CNCPS v6.5
  // Şekerler (CA4) 40-60 %/h; burada 60 %/h kullanılarak choA > choB1 (≤55) sıralaması korunur.
  const kd = {
    choA:  60,
    choB1: sub.kd.cB1,
    choB2: sub.kd.cB3,
    choC:  0,
  };

  return {
    choA: Math.round(choA * 100) / 100,
    choB1: Math.round(choB1 * 100) / 100,
    choB2: Math.round(choB2 * 100) / 100,
    choC: Math.round(choC * 100) / 100,
    lignin: sub.lignin,
    kd,
  };
}

/**
 * Kategori-bazlı CHO kd varsayılanları (FAZ 10D)
 * Kaynak: CNCPS v6.5 tipik aralıkları (Van Amburgh et al. 2015)
 *
 * choB1 (hızlı KH: nişasta + pektin):
 *   - grain (mısır vb.):    25 %/saat (mısır 4-6, buğday 35-45)
 *   - protein konsantre:    30 %/saat (soya küspesi)
 *   - byproduct:            20 %/saat
 *   - roughage:             10 %/saat (silaj nişastası yavaş)
 *
 * choB2 (yavaş KH: fermente NDF):
 *   - roughage (silaj):     5 %/saat (mısır silajı 4-6)
 *   - kaba ot (kuru):       3 %/saat (yonca kuru ot)
 *   - grain:                7 %/saat (mısır kepeği bypass az)
 *   - protein:              6 %/saat
 */
function kdCategoryDefaults(category) {
  switch (category) {
    case 'grain':     return { choB1: 25, choB2: 7 };
    case 'protein':   return { choB1: 30, choB2: 6 };
    case 'byproduct': return { choB1: 20, choB2: 5 };
    case 'roughage':  return { choB1: 10, choB2: 4 };
    case 'fat':       return { choB1: 0,  choB2: 0 };
    case 'mineral':   return { choB1: 0,  choB2: 0 };
    default:          return { choB1: 25, choB2: 5 };
  }
}

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Efektif rumen parçalanabilirlik
 * ED = kd / (kd + kp) için her fraksiyon
 * @param {number} kd  - Parçalanma hızı (%/saat)
 * @param {number} kp  - Pasaj hızı (%/saat)
 * @returns {number} Efektif parçalanabilirlik (0-1)
 */
export function effectiveDegradability(kd, kp) {
  if (kd === 0) return 0;
  if (kd >= 300) return 1.0; // Pratikte anında
  return kd / (kd + kp);
}

/**
 * Rasyonun CHO fraksiyonlarını ağırlıklı ortalama ile hesapla
 * @param {Array} ingredients - [{ feed, dmKg }] listesi
 * @param {number} totalDmKg  - Toplam KM (kg/gün)
 * @param {object} kp         - Pasaj hızları { concentrate, roughage, liquid }
 * @returns {object} Rasyon düzeyinde CHO fraksiyonları ve fermente edilebilir CHO
 */
export function calcRationCHO(ingredients, totalDmKg, kp) {
  let choA = 0, choB1 = 0, choB2 = 0, choC = 0;
  let fermentableA = 0, fermentableB1 = 0, fermentableB2 = 0;

  for (const { feed, dmKg } of ingredients) {
    const frac = calcCHOFractions(feed);
    const proportion = dmKg / totalDmKg;

    choA += frac.choA * proportion;
    choB1 += frac.choB1 * proportion;
    choB2 += frac.choB2 * proportion;
    choC += frac.choC * proportion;

    // Fermente edilebilir CHO (ED × miktar)
    const isRoughage = feed.category === 'roughage';
    const kpSolid = isRoughage ? kp.roughage : kp.concentrate;

    fermentableA += frac.choA * proportion * effectiveDegradability(frac.kd.choA, kp.liquid);
    fermentableB1 += frac.choB1 * proportion * effectiveDegradability(frac.kd.choB1, kpSolid);
    fermentableB2 += frac.choB2 * proportion * effectiveDegradability(frac.kd.choB2, kpSolid);
    // choC fermante olmaz
  }

  const totalFermentableCHO = fermentableA + fermentableB1 + fermentableB2;

  return {
    choA: Math.round(choA * 100) / 100,
    choB1: Math.round(choB1 * 100) / 100,
    choB2: Math.round(choB2 * 100) / 100,
    choC: Math.round(choC * 100) / 100,
    fermentableA: Math.round(fermentableA * 100) / 100,
    fermentableB1: Math.round(fermentableB1 * 100) / 100,
    fermentableB2: Math.round(fermentableB2 * 100) / 100,
    totalFermentableCHO: Math.round(totalFermentableCHO * 100) / 100,
  };
}

// ─── PROTEİN FRAKSİYONLARI (CNCPS v6.5 — Van Amburgh et al. 2015; Higgs et al. 2015) ──

function defaultPA2Kd(feed) {
  const explicit = num(feed?.protKdA2);
  if (explicit > 0) return explicit;
  // Isıl işlemli / bypass proteinlerde çözünür protein yıkımı da yavaştır
  const pb1Kd = num(feed?.protKdB1);
  if (pb1Kd > 0 && pb1Kd <= 4) return 12;
  switch (feed?.category) {
    case 'roughage':  return 25;   // CNCPS v6.5 kaba yem/silaj PA2 (15–35 %/h)
    case 'protein':   return 20;   // Küspeler PA2 (15–30 %/h)
    case 'grain':     return 15;   // Tahıllar PA2 (10–25 %/h)
    case 'byproduct': return 20;
    default:          return 20;
  }
}

function defaultPB1Kd(category) {
  switch (category) {
    case 'roughage':  return 11;
    case 'protein':   return 9;
    case 'grain':     return 8;
    case 'byproduct': return 8;
    default:          return 9;
  }
}

function defaultPB2Kd(category) {
  // CNCPS v6.5: PB2 (lif-bağlı protein) sindirilebilir NDF (CB3) hızıyla ilişkilidir (0.5–6 %/h)
  switch (category) {
    case 'roughage':  return 3.0;
    case 'byproduct': return 2.5;
    case 'grain':     return 2.0;
    case 'protein':   return 2.0;
    default:          return 2.0;
  }
}

/**
 * 3-katmanlı protein havuzu çözümleyici (CNCPS v6.5 5-havuz: PA1, PA2, PB1, PB2, PC):
 *   1. Ölçülü wet-chemistry girdileri (solCP / ndicp / adicp) varsa öncelikli
 *   2. Yoksa veritabanında kayıtlı açık pa/pb1/pb2/pb3/pc havuzları (70 ana yem!)
 *   3. Hiçbiri yoksa NPN/bypass duyarlı kategori varsayılanı
 */
function resolveProteinPools(feed) {
  const has = (k) => feed && feed[k] !== undefined && feed[k] !== null && Number.isFinite(Number(feed[k]));
  const hasWetChem = has('solCP') || has('ndicp') || has('adicp');
  const hasExplicitLegacy = has('pb1') && has('pb2') && has('pb3') && has('pc');

  let pA1, pA2, pB1, pB2, pC;

  if (hasWetChem) {
    const solCP = has('solCP') ? Math.max(0, Math.min(100, Number(feed.solCP))) : 35;
    const ndicp = has('ndicp') ? Math.max(0, Math.min(100, Number(feed.ndicp))) : 15;
    const adicp = has('adicp') ? Math.max(0, Math.min(ndicp, Number(feed.adicp))) : Math.min(8, ndicp);

    const npnInput = has('pa1') ? Number(feed.pa1) : (has('pa') ? Number(feed.pa) : Math.min(solCP * 0.4, 15));
    pA1 = Math.max(0, Math.min(npnInput, solCP));
    pA2 = Math.max(solCP - pA1, 0);
    pC  = Math.min(adicp, Math.max(0, 100 - solCP));
    pB2 = Math.min(Math.max(ndicp - adicp, 0), Math.max(0, 100 - solCP - pC));
    pB1 = Math.max(100 - solCP - pB2 - pC, 0);
  } else if (hasExplicitLegacy) {
    // feedLibrary.json kayıtlı v5 havuzları → v6.5 eşlemesi: pa→PA1, pb1→PA2, pb2→PB1, pb3→PB2, pc→PC
    pA1 = Math.max(0, Number(feed.pa) || 0);
    pA2 = Math.max(0, Number(feed.pb1) || 0);
    pB1 = Math.max(0, Number(feed.pb2) || 0);
    pB2 = Math.max(0, Number(feed.pb3) || 0);
    pC  = Math.max(0, Number(feed.pc) || 0);
    const s = pA1 + pA2 + pB1 + pB2 + pC;
    if (s > 0 && Math.abs(s - 100) > 0.5) {
      const k = 100 / s;
      pA1 *= k; pA2 *= k; pB1 *= k; pB2 *= k; pC *= k;
    }
  } else if (has('rdp') && Number(feed.rdp) >= 95) {
    // Saf NPN (üre / amonyum tuzları)
    pA1 = 90; pA2 = 10; pB1 = 0; pB2 = 0; pC = 0;
  } else if (feed?.category === 'protein' && has('rdp') && Number(feed.rdp) <= 35) {
    // Yüksek bypass / ısıl işlemli / hayvansal protein
    pA1 = 2; pA2 = 8; pB1 = 82; pB2 = 4; pC = 4;
  } else {
    const solCP = 35, ndicp = 15, adicp = 8;
    const npnInput = has('pa1') ? Number(feed.pa1) : (has('pa') ? Number(feed.pa) : Math.min(solCP * 0.4, 15));
    pA1 = Math.max(0, Math.min(npnInput, solCP));
    pA2 = Math.max(solCP - pA1, 0);
    pC  = adicp;
    pB2 = Math.max(ndicp - adicp, 0);
    pB1 = Math.max(100 - solCP - pB2 - pC, 0);
  }

  // CNCPS v6.5 parçalanma hızları (%/saat):
  //   PA1 = 200 (amonyak/NPN, sıvı faz)
  //   PA2 = 10–40 (çözünür gerçek protein, sıvı faz — v6.5 güncellemesi!)
  //   PB1 = 3–20 (çözünmez gerçek protein, katı faz)
  //   PB2 = 0.5–6 (lif-bağlı protein, katı faz)
  //   PC  = 0
  const kdPB1 = num(feed?.protKdB1) || defaultPB1Kd(feed?.category);
  const kdPA2 = defaultPA2Kd(feed);
  const kdPB2 = num(feed?.protKdB2) || num(feed?.protKdB3) || defaultPB2Kd(feed?.category);

  return {
    pA1, pA2, pB1, pB2, pC,
    kd: {
      pA1: 200,
      pA2: kdPA2,
      pB1: kdPB1,
      pB2: kdPB2,
      pC: 0,
    },
  };
}

/**
 * Protein Fraksiyonlarını hesapla (CNCPS v6.5 — 5 havuz, geriye uyumlu alan adlarıyla)
 * Eşleme: pa=PA1, pb1=PA2 (çözünür gerçek protein, 10–40 %/h, sıvı pasaj),
 *         pb2=PB1 (çözünmez gerçek protein), pb3=PB2 (lif-bağlı), pc=PC (ADICP).
 * @param {object} feed
 * @returns {object} { pa, pb1, pb2, pb3, pc, total, kd }
 */
export function calcProteinFractions(feed) {
  const r = resolveProteinPools(feed || {});
  const total = r.pA1 + r.pA2 + r.pB1 + r.pB2 + r.pC;
  return {
    pa: Math.round(r.pA1 * 100) / 100,
    pb1: Math.round(r.pA2 * 100) / 100,
    pb2: Math.round(r.pB1 * 100) / 100,
    pb3: Math.round(r.pB2 * 100) / 100,
    pc: Math.round(r.pC * 100) / 100,
    total: Math.round(total * 100) / 100,
    kd: {
      pa:  r.kd.pA1,
      pb1: r.kd.pA2,
      pb2: r.kd.pB1,
      pb3: r.kd.pB2,
      pc:  0,
    },
  };
}

/**
 * RDP ve RUP hesabı — CNCPS v6.5 (Van Amburgh et al. 2015)
 * PA1 ve PA2 (çözünür havuzlar) SIVI pasaj hızı (kpLiquid) ile,
 * PB1 ve PB2 (çözünmez havuzlar) KATI pasaj hızı (kpSolid) ile akar.
 *
 * @param {object} feed          - Yem analiz değerleri
 * @param {number} kpSolid       - Katı pasaj hızı (%/saat)
 * @param {number} [kpLiquidVal] - Sıvı pasaj hızı (%/saat; verilmezse kpSolid×1.8, min 9.0)
 * @returns {object} { rdpPct, rupPct, edPA, edPB1, edPB2, edPB3, fractions }
 */
export function calcRDPandRUP(feed, kpSolid, kpLiquidVal) {
  const fractions = calcProteinFractions(feed);
  const { kd, pa, pb1, pb2, pb3, pc } = fractions;

  const kpS = Math.max(0, num(kpSolid));
  const kpL = Number.isFinite(Number(kpLiquidVal)) && Number(kpLiquidVal) > 0
    ? Number(kpLiquidVal)
    : (kpS > 0 ? Math.max(kpS * 1.8, 9.0) : 0);

  // CNCPS v6.5: PA1 (amonyak/NPN, kd=200) ve PA2 (çözünür gerçek protein, kd=10-40) sıvı fazda akar!
  const edPA  = kpL > 0 ? effectiveDegradability(kd.pa, kpL) : 1.0;
  const edPB1 = effectiveDegradability(kd.pb1, kpL);
  const edPB2 = effectiveDegradability(kd.pb2, kpS);
  const edPB3 = effectiveDegradability(kd.pb3, kpS);
  const edPC  = 0;

  // RDP (% CP) = ağırlıklı ortalama ED
  const rdpPct = pa * edPA + pb1 * edPB1 + pb2 * edPB2 + pb3 * edPB3 + pc * edPC;
  const rupPct = Math.max(0, 100 - rdpPct);

  return {
    rdpPct: Math.round(rdpPct * 10) / 10,
    rupPct: Math.round(rupPct * 10) / 10,
    edPA, edPB1, edPB2, edPB3,
    fractions,
  };
}

// ─── CNCPS v6.5 TAM ALT FRAKSİYONLAR (FAZ 16.3) ─────────────────────────────
//
// Aşağıdaki fonksiyonlar CNCPS v6.5'in ayrıntılı (8 havuz CHO + 6 havuz protein)
// alt fraksiyonlamasını EK bir tanı/gösterim katmanı olarak sağlar. Mevcut
// calcCHOFractions (4 havuz) ve calcProteinFractions (5 havuz) RDP/RUP/MCP
// pipeline'ını besler ve DEĞİŞMEZ — bu fonksiyonlar onları bozmaz, yalnızca daha
// ince granülaritede analiz sunar (AMTS/NDS per-feed CNCPS profili gibi).
// Kaynak: Van Amburgh et al. (2015) JDS 98:6361; Higgs (2014) PhD tezi, Cornell.

function r2(v) { return Math.round(v * 100) / 100; }

/**
 * CNCPS v6.5 Karbonhidrat ALT Fraksiyonları — 8 havuz (% KM)
 *
 *   CA1 = Organik asitler (uçucu yağ asitleri: asetik/propiyonik/butirik)
 *   CA2 = Laktik asit
 *   CA3 = Diğer organik asitler
 *   CA4 = Şekerler (suda çözünür karbonhidrat, WSC)
 *   CB1 = Nişasta
 *   CB2 = Çözünür lif (pektin, β-glukan — NDF dışı çözünür yapısal CHO)
 *   CB3 = Sindirilebilir (kullanılabilir) NDF = aNDF − CC
 *   CC  = Sindirilemeyen NDF = lignin × 2.4
 *
 * Kütle dengesi: CA1+CA2+CA3+CA4+CB1+CB2 = NFC; CB3+CC = NDF (effektif aNDF).
 *
 * ⚠️ Bilimsel dürüstlük: CA1/CA2/CA3 (fermentasyon asitleri) yalnızca ENSİLE
 * edilmiş (silaj) yemlerde anlamlıdır. Doğrudan silaj fermentasyon analizi
 * (laktik/asetik asit, pH) yoksa kalan non-nişasta NFC'den TAHMİN edilir — iyi
 * fermente silajlarda hafif düşük tahmin edilebilir. Şeker (CA4) ve nişasta (CB1)
 * ölçülen yem alanlarından alınır; çözünür lif (CB2) artıktır.
 *
 * @param {object} feed - yem analiz değerleri (% KM)
 * @returns {object} { cA1..cC, lignin, ensiled, total, kd }
 */
export function calcCHOSubFractions(feed) {
  const cp = num(feed.cp), fat = num(feed.fat), ash = num(feed.ash), ndf = num(feed.ndf);
  const starch = num(feed.starch);
  const sugar = num(feed.sugar);

  // NFC: verilen alan veya hesapla (100 − CP − yağ − kül − NDF)
  const nfc = Number.isFinite(Number(feed.nfc))
    ? Number(feed.nfc)
    : Math.max(0, 100 - cp - fat - ash - ndf);

  // CC (sindirilemeyen) + CB3 (sindirilebilir) NDF — ortak lif havuzu
  const { lignin, cC, cB3 } = calcFiberPools(feed);

  // CB1 (nişasta) — NFC'yi aşamaz
  const cB1 = Math.min(starch, nfc);
  let rest = Math.max(0, nfc - cB1);

  // Ensile (silaj) tespiti — taze yeşil otlar dışlanır
  const ensiled = isEnsiledFeed(feed);

  // CA4 (şeker/WSC) — ölçülen şeker, kalan NFC ile sınırlı
  const cA4 = Math.min(sugar, rest);
  rest = Math.max(0, rest - cA4);

  // Organik asitler (yalnızca ensile) — kalan non-nişasta NFC'den tahmin
  let cA1 = 0, cA2 = 0, cA3 = 0;
  if (ensiled && rest > 0) {
    const oaTotal = rest * 0.70;   // silaj çözünür havuzunun ~%70'i fermentasyon asidi
    cA2 = oaTotal * 0.60;          // laktik asit (baskın)
    cA1 = oaTotal * 0.30;          // VFA (asetik+propiyonik+butirik)
    cA3 = oaTotal * 0.10;          // diğer organik asitler
    rest = Math.max(0, rest - oaTotal);
  }

  // CB2 (çözünür lif / pektin) = kalan NFC
  const cB2 = rest;

  // Parçalanma hızları (kd, %/saat) — CNCPS v6.5 (Lanzas 2007; Van Amburgh 2015)
  const cat = kdCategoryDefaults(feed.category);
  const legacyChoKdB1 = num(feed.kdB1) > 0 && num(feed.kdB1) <= 55 ? num(feed.kdB1) : 0;
  const kd = {
    cA1: 0,                            // VFA — fermentasyon son ürünü (absorbe edilir)
    cA2: 7,                            // Laktik asit (CNCPS v6.5: 7 %/saat)
    cA3: 5,                            // Diğer organik asitler (CNCPS v6.5: 5 %/saat)
    cA4: 50,                           // Şeker / WSC (CNCPS v6.5: 40–60 %/saat)
    cB1: num(feed.choKdB1) || legacyChoKdB1 || cat.choB1,  // Nişasta
    cB2: 30,                           // Çözünür lif / pektin (CNCPS v6.5: 20–40 %/saat)
    cB3: num(feed.choKdB2) || num(feed.kdB2) || cat.choB2,  // Sindirilebilir NDF
    cC: 0,                             // Sindirilemeyen NDF
  };

  const total = cA1 + cA2 + cA3 + cA4 + cB1 + cB2 + cB3 + cC;
  return {
    cA1: r2(cA1), cA2: r2(cA2), cA3: r2(cA3), cA4: r2(cA4),
    cB1: r2(cB1), cB2: r2(cB2), cB3: r2(cB3), cC: r2(cC),
    lignin: r2(lignin), ensiled, total: r2(total), kd,
  };
}

/**
 * CNCPS v6.5 Protein ALT Fraksiyonları — 5 standart havuz (% CP)
 * Kaynak: Van Amburgh et al. (2015) JDS 98:6361; Higgs et al. (2015) JDS 98:6340.
 *
 *   PA1 = Amonyak / NPN (kd = 200 %/h, sıvı pasaj)
 *   PA2 = Çözünür gerçek protein / peptitler (kd = 10–40 %/h, sıvı pasaj)
 *   PB1 = Çözünmez gerçek protein (100 − SolCP − NDICP; kd = 3–20 %/h, katı pasaj)
 *   PB2 = Lif-bağlı protein (NDICP − ADICP; kd = 0.5–6 %/h, CB3 ile ilişkili)
 *   PC  = Kullanılamayan / ısı hasarlı protein (ADICP; kd = 0)
 *
 * Kütle dengesi: PA1 + PA2 + PB1 + PB2 + PC = 100% CP.
 *
 * @param {object} feed - yem analiz değerleri
 * @returns {object} { pA1, pA2, pB1, pB2, pC, total, kd }
 */
export function calcProteinSubFractions(feed) {
  const r = resolveProteinPools(feed || {});
  const total = r.pA1 + r.pA2 + r.pB1 + r.pB2 + r.pC;
  return {
    pA1: r2(r.pA1), pA2: r2(r.pA2), pB1: r2(r.pB1), pB2: r2(r.pB2), pC: r2(r.pC),
    total: r2(total), kd: r.kd,
  };
}

/**
 * Rasyon düzeyinde CNCPS v6.5 alt fraksiyonları (FAZ 16.3 / Faz 2 v6.5 güncellemesi)
 * CHO: 8 havuz (% KM). Protein: 5 havuz (% CP).
 *
 * @param {Array} ingredients - [{ feed, dmKg }]
 * @param {number} totalDmKg
 * @returns {object} { cho: {cA1..cC}, protein: {pA1,pA2,pB1,pB2,pC}, totalCP_g }
 */
export function aggregateCNCPSSubFractions(ingredients, totalDmKg) {
  const cho = { cA1: 0, cA2: 0, cA3: 0, cA4: 0, cB1: 0, cB2: 0, cB3: 0, cC: 0 };
  const protG = { pA1: 0, pA2: 0, pB1: 0, pB2: 0, pC: 0 };
  let totalCPg = 0;
  if (!Array.isArray(ingredients) || !totalDmKg || totalDmKg <= 0) {
    return { cho, protein: { ...protG }, totalCP_g: 0 };
  }
  for (const { feed, dmKg } of ingredients) {
    if (!feed || !dmKg || dmKg <= 0) continue;
    const prop = dmKg / totalDmKg;
    const c = calcCHOSubFractions(feed);
    for (const k of Object.keys(cho)) cho[k] += c[k] * prop;   // % KM ağırlıklı
    const cpG = num(feed.cp) / 100 * dmKg * 1000;              // g CP
    if (cpG > 0) {
      totalCPg += cpG;
      const p = calcProteinSubFractions(feed);
      for (const k of Object.keys(protG)) protG[k] += (p[k] / 100) * cpG;  // g CP havuzu
    }
  }
  for (const k of Object.keys(cho)) cho[k] = r2(cho[k]);
  const protein = {};
  for (const k of Object.keys(protG)) protein[k] = totalCPg > 0 ? r2(protG[k] / totalCPg * 100) : 0;
  return { cho, protein, totalCP_g: Math.round(totalCPg) };
}

// ─── MİKROBİYAL PROTEİN SENTEZİ ─────────────────────────────────────────────

/**
 * Mikrobiyal Ham Protein (MCP) Sentezi - CNCPS tabanlı
 * Kısıtlayıcı faktör: enerji veya RDP
 * @param {object} params
 *   @param {number} params.fermentableCHO_kg   - Fermente edilebilir CHO (kg KM/gün)
 *   @param {number} params.rdp_g               - Günlük RDP tedariki (g/gün)
 *   @param {number} params.dmi                 - KMT (kg/gün) - ek kontrol için
 * @returns {object} MCP sentez sonuçları
 */
export function calcMCPSynthesis(params) {
  const { fermentableCHO_kg, rdp_g, dmi } = params;

  // CNCPS: MCP = 130 g/kg fermentable OM (fermente edilebilir organik madde)
  // Yaklaşım: fermentable CHO × 130 g/kg
  const mcpFromEnergy = fermentableCHO_kg * TDN_TO_MCP_G_PER_KG;   // g/gün

  // RDP kısıtı: MCP = RDP × 0.85 (N verimi)
  const mcpFromRDP = rdp_g * RDP_TO_MCP_EFFICIENCY;

  // Kısıtlayıcı faktör
  const mcp = Math.min(mcpFromEnergy, mcpFromRDP);
  const limitingFactor = mcpFromEnergy <= mcpFromRDP ? 'energy' : 'rdp';

  // FAZ 13.2: MP = MCP × 0.64 (CNCPS v6.5 + NASEM 2021 intestinal sindirilebilirlik)
  const mpMicrobial = mcp * MCP_INTESTINAL_DIGESTIBILITY;

  // Mikrobiyel N verimi skoru (ideal: 1.0)
  const nUseEfficiency = Math.min(mcpFromRDP, mcpFromEnergy) / Math.max(mcpFromRDP, mcpFromEnergy);

  return {
    mcpFromEnergy: Math.round(mcpFromEnergy),
    mcpFromRDP: Math.round(mcpFromRDP),
    mcp: Math.round(mcp),
    mpMicrobial: Math.round(mpMicrobial),
    limitingFactor,
    nUseEfficiency: Math.round(nUseEfficiency * 100) / 100,
  };
}

// ─── RUMEN pH TAHMİNİ (CNCPS tabanlı) ───────────────────────────────────────

/**
 * Rumen pH ve SARA riski - CNCPS modeli
 * Kaynaklar: Beauchemin & Yang (2005); Hall et al. (2010)
 * @param {object} ration
 *   @param {number} ration.totalFermentableCHO_pct  - Fermente edilebilir CHO (% KM)
 *   @param {number} ration.peNDF_pct                - peNDF (% KM)
 *   @param {number} ration.nfc_pct                  - NFC (% KM)
 *   @param {number} ration.forageNDF_pct             - Kaba yem NDF (% KM rasyon)
 * @returns {object} { minPH, meanPH, saraRisk, hoursBelow58 }
 */
export function calcRumenPHProfile(ration) {
  const { totalFermentableCHO_pct, peNDF_pct, nfc_pct, forageNDF_pct } = ration;

  // Ortalama günlük rumen pH tahmini
  let meanPH = 6.80
    - 0.019 * nfc_pct
    + 0.022 * peNDF_pct;

  // Kaba yem NDF düzeltmesi
  if (forageNDF_pct !== undefined) {
    if (forageNDF_pct < 19) meanPH -= 0.20;
    else if (forageNDF_pct < 22) meanPH -= 0.08;
  }

  meanPH = Math.max(5.5, Math.min(7.0, meanPH));

  // Minimum pH (yemlemeden 4-6 saat sonra)
  const minPH = meanPH - 0.35;

  // SARA tanımı: pH < 5.8 günde >3 saat
  let saraRisk, hoursBelow58;
  if (minPH >= 5.8) {
    saraRisk = 'low';
    hoursBelow58 = 0;
  } else if (minPH >= 5.5) {
    saraRisk = 'moderate';
    hoursBelow58 = Math.round((5.8 - minPH) / 0.05 * 1.5);
  } else {
    saraRisk = 'high';
    hoursBelow58 = Math.min(12, Math.round((5.8 - minPH) / 0.05 * 2.5));
  }

  return {
    meanPH: Math.round(meanPH * 100) / 100,
    minPH: Math.round(minPH * 100) / 100,
    saraRisk,
    hoursBelow58,
  };
}

// ─── RASYON DÜZEYİNDE CNCPS ÇIKTISI ─────────────────────────────────────────

/**
 * Tam CNCPS v6.5 rasyon analizi
 * @param {object} rationParams
 *   @param {Array}  rationParams.ingredients   - [{ feed, dmKg, category }]
 *   @param {number} rationParams.totalDmKg     - Toplam KMT
 *   @param {object} rationParams.animal        - Hayvan profili
 *   @param {object} rationParams.passageRates  - { liquid, concentrate, roughage }
 * @returns {object} Tam CNCPS çıktısı
 */
export function calcCNCPS(rationParams) {
  const { ingredients, totalDmKg, animal, passageRates } = rationParams;
  const kp = passageRates;

  // CHO fraksiyonları
  const choPct = calcRationCHO(ingredients, totalDmKg, kp);

  // Fermente edilebilir CHO kg/gün
  const fermentableCHO_kg = choPct.totalFermentableCHO * totalDmKg / 100;

  // RDP/RUP tedariki
  let totalRDP_g = 0;
  let totalRUP_g = 0;
  let totalCP_g = 0;

  for (const { feed, dmKg } of ingredients) {
    const isRoughage = feed.category === 'roughage';
    const kpSolid = isRoughage ? kp.roughage : kp.concentrate;
    const cpG = (feed.cp / 100) * dmKg * 1000;
    const { rdpPct, rupPct } = calcRDPandRUP(feed, kpSolid, kp.liquid);
    totalRDP_g += cpG * rdpPct / 100;
    totalRUP_g += cpG * rupPct / 100;
    totalCP_g += cpG;
  }

  // MCP sentezi
  const mcpResult = calcMCPSynthesis({
    fermentableCHO_kg,
    rdp_g: totalRDP_g,
    dmi: totalDmKg,
  });

  // NFC hesabı (rasyon düzeyinde ağırlıklı ortalama)
  let nfcPct = 0, peNDFPct = 0, forageNDFPct = 0, forageKm = 0;
  for (const { feed, dmKg } of ingredients) {
    const prop = dmKg / totalDmKg;
    const nfc = Number.isFinite(Number(feed.nfc))
      ? Number(feed.nfc)
      : Math.max(0, 100 - (feed.cp || 0) - (feed.fat || 0) - (feed.ash || 0) - (feed.ndf || 0));
    nfcPct += nfc * prop;
    const rawPef = Number(feed.pef);
    const pef = Number.isFinite(rawPef) && rawPef >= 0
      ? (rawPef > 1 ? Math.min(1.0, rawPef / 100) : rawPef)
      : (feed.category === 'roughage' ? 0.90 : 0.40);
    peNDFPct += (feed.ndf || 0) * pef * prop;
    if (feed.category === 'roughage') {
      forageNDFPct += (feed.ndf || 0) * prop;
      forageKm += dmKg;
    }
  }

  // Rumen pH profili
  const rumenPH = calcRumenPHProfile({
    totalFermentableCHO_pct: choPct.totalFermentableCHO,
    peNDF_pct: peNDFPct,
    nfc_pct: nfcPct,
    forageNDF_pct: forageNDFPct,
  });

  return {
    cho: choPct,
    fermentableCHO_kg: Math.round(fermentableCHO_kg * 100) / 100,
    rdp: {
      total_g: Math.round(totalRDP_g),
      pctCP: Math.round((totalRDP_g / totalCP_g) * 1000) / 10,
    },
    rup: {
      total_g: Math.round(totalRUP_g),
      pctCP: Math.round((totalRUP_g / totalCP_g) * 1000) / 10,
    },
    mcp: mcpResult,
    rumen: {
      ...rumenPH,
      peNDFPct: Math.round(peNDFPct * 10) / 10,
      nfcPct: Math.round(nfcPct * 10) / 10,
      forageRatioPct: Math.round((forageKm / totalDmKg) * 1000) / 10,
    },
  };
}

// ─── FAZ 19.1 — FORMÜLASYON MOTORU ARZ API'Sİ (İTERATİF CNCPS) ───────────────
//
// Aşağıdaki fonksiyonlar LP'nin per-feed MP havuz KATSAYILARINI pasaj hızına (kp)
// bağlı olarak üretir. Mevcut gösterim yolu (calcCNCPS) DOKUNULMAZ; bu API yalnız
// "CNCPS hesap modu"nda (opt-in) rationOptimizer'ın iteratif döngüsünden çağrılır.
//
// ── v1 KAPSAM KARARI (FAZ 19.1c) ──
// Pasaj-bağımlılığı v1'de yalnız PROTEİN yıkımına (RDP↔RUP) uygulanır; bu, yemin
// KİTAP rdp/rup değerine SABİTLENİR (referans pasaj kp_ref). Enerji havuzu (mikrobiyal
// MP'nin enerji-yolu) NRC TDN temelinde KALIR — lpBuilder.mpComponentsPerKgDM ile aynı
// (enerji/NEL CNCPS-ME kapsam dışı; FAZ 18.4 zaten tüketim-iskontosu uyguluyor).
// Gerekçe: fermente-CHO temelli enerji-MCP, ölçülü kd olmadan kaba yemlerde sistematik
// sapar (kategori-default fiber kd → kitap TDN'le çelişir) → infeasibility/yanlış
// formülasyon. Pasaj-bağımlı protein yıkımı ise textbook ve veri-hafif (kitap rdp yeterli).
// 19.2'de ölçülü fraksiyon eklenince enerji havuzu da fermente-CHO'ya geçirilebilir.
//
// Dönüş şekli lpBuilder.mpComponentsPerKgDM ile UYUMLUDUR (mpEnergyPool / mpRdpPool /
// mpRUP / mpTotal). Tüm MP değerleri g MP / kg KM.

// Referans katı pasaj hızları (%/saat, Seo 2006 ~3× bakım laktasyon referansı)
const CNCPS_KP_REF_ROUGHAGE    = 4.5;
const CNCPS_KP_REF_CONCENTRATE = 6.0;

/**
 * RUP intestinal sindirilebilirliği (% — kategori bazlı varsayılan).
 * Yem-spesifik feed.rupIntD verilirse o önceliklidir.
 * ⚠️ lpBuilder.js rupIntDByCategory ile AYNI tutulmalı — core→solver import yön
 * ihlali olmasın diye kasıtlı kopya (FAZ 19.1b'de tek-kaynağa taşınabilir).
 */
function rupIntestinalDig(feed) {
  const explicit = num(feed.rupIntD, 0);
  if (explicit > 0) return explicit;
  switch (feed.category) {
    case 'protein':   return 88;   // Soya 92, kanola 75 — yüksek IntD
    case 'grain':     return 85;
    case 'byproduct': return 70;
    case 'roughage':  return 65;
    case 'fat':
    case 'mineral':   return 0;
    default:          return 80;
  }
}

/** NRC TDN-temelli enerji-yolu mikrobiyal MP (g MP/kg KM) — lpBuilder.mpComponentsPerKgDM
 *  ile BİREBİR aynı türetme (CNCPS modunda enerji havuzu NRC ile tutarlı kalsın diye). */
function tdnEnergyPool(feed) {
  if (feed.category === 'fat') return 0;
  let tdnPct = num(feed.tdn);
  if (feed.category === 'mineral') {
    if (tdnPct <= 0 || (num(feed.cp) === 0 && num(feed.ndf) === 0)) return 0;
  } else if (tdnPct === 0) {
    const effNel = num(feed.nel) * (1 - Math.max(0, Math.min(100, num(feed.nelDiscount))) / 100);
    if (effNel > 0) {
      tdnPct = Math.min(95, Math.max(40, (effNel + 0.12) * 40.8));
    } else if (feed.tdn === undefined && feed.nel === undefined) {
      tdnPct = 65;
    } else {
      tdnPct = 0;
    }
  }
  const tdn_g = tdnPct * 10;                                    // % KM → g/kg KM
  const mcpEnergyLimited = tdn_g * TDN_TO_MCP_G_PER_KG / 1000;  // g MCP/kg KM (130 g/kg TDN = ×0.13)
  return mcpEnergyLimited * MCP_INTESTINAL_DIGESTIBILITY;       // g MP/kg KM
}

/**
 * Pasaj-bağımlı RDP fraksiyonu (0-1), yemin KİTAP rdp'sine kp_ref'te sabitlenmiş.
 *   rdp_book = kd_eff/(kd_eff + kp_ref)  ⟹  kd_eff = kp_ref · rdp_book/(1 − rdp_book)
 *   rdp(kp)  = kd_eff/(kd_eff + kp)
 * Yüksek pasaj (yüksek tüketim) → daha çok kaçış → RDP↓ / RUP↑ (CNCPS davranışı),
 * referans pasajda kitap değerine eşit. Ölçülü fraksiyon gerektirmez (kitap rdp yeterli).
 */
function passageRDPFraction(rdpBookPct, kpSolid, isRoughage = false) {
  const rdpBook = Math.max(1, Math.min(99, num(rdpBookPct, 65))) / 100;  // (0.01–0.99) clamp
  const kp = num(kpSolid);
  if (kp <= 0) return rdpBook;
  const kpRef = isRoughage ? CNCPS_KP_REF_ROUGHAGE : CNCPS_KP_REF_CONCENTRATE;
  const kdEff = kpRef * rdpBook / (1 - rdpBook);
  return kdEff / (kdEff + kp);
}

/**
 * FAZ 19.2 — Bir yemin CNCPS protein degradasyon verisi kaynağı.
 *  'measured' → yem ölçülü protein alt-fraksiyonlarını içerir (solCP + ndicp + adicp);
 *               RDP/RUP gerçek fraksiyonlardan + pasaj hızından (calcRDPandRUP) hesaplanır.
 *  'derived'  → bu girdiler yok; RDP/RUP yemin KİTAP rdp'sine pasajda sabitlenir (yaklaşık).
 * UI'daki "ölçülü / türetme" göstergesi (FAZ 19.2) bu fonksiyona dayanır — hangi yemlerin
 * gerçek CNCPS protein verisiyle, hangilerinin yaklaşık türetmeyle çözüldüğü şeffaf olsun.
 */
export function cncpsProteinDataSource(feed) {
  if (!feed) return 'derived';
  const has = (k) => feed[k] !== undefined && feed[k] !== null && Number.isFinite(Number(feed[k]));
  return (has('solCP') && has('ndicp') && has('adicp') && (has('protKdB1') || has('protKdB2'))) ? 'measured' : 'derived';
}

/**
 * Russell et al. (1992) / CNCPS v6.5 Pirt mikrobiyal büyüme verimi (g MCP / kg fermente CHO).
 *   1 / Y = 1 / Y_G + m / kd
 *   NFC bakterileri: Y_G = 0.46 (0.40 + %15 peptit uyarımı), m = 0.15 g CHO/g bakt/saat
 *   FC (lif) bakterileri: Y_G = 0.40, m = 0.05 g CHO/g bakt/saat
 *   Bakteri KM protein oranı = %62.5 → × 625 g MCP / kg fermente CHO.
 */
function pirtMcpYieldGPerKgCho(kdPctPerH, isFiber) {
  if (kdPctPerH <= 0) return 0;
  const kd = kdPctPerH / 100;   // %/saat → 1/saat
  const yg = isFiber ? 0.40 : 0.46;
  const m  = isFiber ? 0.05 : 0.15;
  const gBactPerGCho = 1 / (1 / yg + m / kd);
  return gBactPerGCho * 625;
}

/**
 * Ölçülü CNCPS yemlerinde fermente-CHO tabanlı enerji havuzu (g MP/kg KM)
 * Russell (1992) / CNCPS v6.5 8-havuz Pirt mikrobiyal büyüme modeli + gerçek protein RDP
 * karbon iskeleti katkısı (NPN / PA1 amonyak karbon iskeleti sağlamaz → 0).
 */
function fermentableChoEnergyPool(feed, kp, trueProteinRdpGPerKgDm = 0) {
  if (feed.category === 'fat') return 0;
  if (feed.category === 'mineral' && num(feed.ndf) === 0 && num(feed.nfc) === 0 && trueProteinRdpGPerKgDm <= 0) {
    return 0;
  }
  const isRoughage = feed.category === 'roughage';
  const kpSolid = num(isRoughage ? kp.roughage : kp.concentrate);
  const kpLiquidVal = num(kp.liquid, 11);

  const sub = calcCHOSubFractions(feed);
  // Fermente miktarlar (kg fermente CHO / kg KM)
  // CA1 (VFA) fermentasyon son ürünüdür → 0 mikrobiyal büyüme; CA2/CA3 laktat/organik asit ~%50 ATP verimi
  const fA2 = (sub.cA2 / 100) * effectiveDegradability(sub.kd.cA2, kpLiquidVal);
  const fA3 = (sub.cA3 / 100) * effectiveDegradability(sub.kd.cA3, kpLiquidVal);
  const fA4 = (sub.cA4 / 100) * effectiveDegradability(sub.kd.cA4, kpLiquidVal);
  const fB1 = (sub.cB1 / 100) * effectiveDegradability(sub.kd.cB1, kpSolid);
  const fB2 = (sub.cB2 / 100) * effectiveDegradability(sub.kd.cB2, kpSolid);
  const fB3 = (sub.cB3 / 100) * effectiveDegradability(sub.kd.cB3, kpSolid);

  const mcpFromCho =
    fA2 * (pirtMcpYieldGPerKgCho(sub.kd.cA2, false) * 0.5) +
    fA3 * (pirtMcpYieldGPerKgCho(sub.kd.cA3, false) * 0.5) +
    fA4 * pirtMcpYieldGPerKgCho(sub.kd.cA4, false) +
    fB1 * pirtMcpYieldGPerKgCho(sub.kd.cB1, false) +
    fB2 * pirtMcpYieldGPerKgCho(sub.kd.cB2, false) +
    fB3 * pirtMcpYieldGPerKgCho(sub.kd.cB3, true);

  // Yalnız gerçek protein (PA2+PB1+PB2) yıkımından gelen amino asit karbon iskeletleri enerji sağlar;
  // PA1 (üre / amonyum NPN) karbon iskeleti taşımadığı için 0 enerji katkısı verir.
  const mcpFromRdpC = (Math.max(0, trueProteinRdpGPerKgDm) / 1000) * 35;

  return (mcpFromCho + mcpFromRdpC) * MCP_INTESTINAL_DIGESTIBILITY;
}

/**
 * Bir yemin CNCPS-türevli MP arz katsayıları (g MP / kg KM)
 *
 *   - mpEnergyPool: Ölçülü yemlerde Russell/Pirt fermente-CHO tabanlı, yoksa NRC TDN
 *   - mpRdpPool:    CP_g × rdpFrac(kp) × 0.85 × 0.64 (pasaj-bağımlı)
 *   - mpRUP:        CP_g × rupFrac(kp) × intD        (pasaj-bağımlı bypass)
 *
 * @param {object} feed - yem analiz değerleri (% KM / % CP)
 * @param {object} kp   - pasaj hızları { liquid, concentrate, roughage } (%/saat)
 * @returns {object} { mpEnergyPool, mpRdpPool, mpRUP, mpMicrobial, mpTotal, dataSource, isCncpsEnergy, ...tanı }
 */
export function cncpsFeedSupply(feed, kp) {
  if (!feed || !kp) {
    return {
      mpEnergyPool: 0, mpRdpPool: 0, mpRUP: 0, mpMicrobial: 0, mpTotal: 0,
      rdpPct: 0, rupPct: 0, kpSolid: 0, dataSource: 'derived', isCncpsEnergy: false,
    };
  }
  const isRoughage = feed.category === 'roughage';
  const kpSolid = num(isRoughage ? kp.roughage : kp.concentrate);
  const kpLiquidVal = num(kp.liquid, 11);

  const dataSource = cncpsProteinDataSource(feed);      // şeffaflık göstergesi + motoru değiştirir

  // ── RDP havuzu + RUP→MP: pasaj-bağımlı protein yıkımı ──
  const cp_g = num(feed.cp) * 10;                       // % KM → g CP / kg KM
  let rdpFrac;
  let trueProteinRdpFrac = null;
  let diagnostic = {};

  if (dataSource === 'measured') {
    // Ölçülü fraksiyon + kd VARSA gerçek CNCPS v6.5 calcRDPandRUP (PA1/PA2 sıvı, PB1/PB2 katı pasaj)
    const calc = calcRDPandRUP(feed, kpSolid, kpLiquidVal);
    rdpFrac = calc.rdpPct / 100;
    // PA1 (amonyak/NPN) karbon iskeleti sağlamaz → enerji havuzu için yalnızca gerçek protein RDP
    const pSub = calcProteinSubFractions(feed);
    const pa1RdpPct = pSub.pA1 * effectiveDegradability(pSub.kd.pA1, kpLiquidVal);
    trueProteinRdpFrac = Math.max(0, calc.rdpPct - pa1RdpPct) / 100;

    // Kalibrasyon kontrolü
    const bookRdpFrac = passageRDPFraction(feed.rdp, kpSolid, isRoughage);
    if (Math.abs(rdpFrac - bookRdpFrac) > 0.15) { // %15'ten fazla sapma
      diagnostic.calibrationWarning = `Ölçülü RDP (${(rdpFrac*100).toFixed(1)}%) ile türetilen kitap değeri (${(bookRdpFrac*100).toFixed(1)}%) arasında yüksek sapma`;
    }
  } else {
    // YOKSA kitap-sabitli (kp_ref: kaba yem 4.5, konsantre 6.0) pasaj düzeltmeli fallback
    rdpFrac = passageRDPFraction(feed.rdp, kpSolid, isRoughage);
  }

  const rupFrac = 1 - rdpFrac;
  const rdp_g = cp_g * rdpFrac;
  const trueProteinRdp_g = trueProteinRdpFrac !== null ? cp_g * trueProteinRdpFrac : rdp_g;
  const mpRdpPool = rdp_g * RDP_TO_MCP_EFFICIENCY * MCP_INTESTINAL_DIGESTIBILITY;

  // ── Enerji havuzu: Ölçülü yemde Russell/Pirt Fermente-CHO, yoksa NRC TDN ──
  const mpEnergyPool = dataSource === 'measured'
    ? fermentableChoEnergyPool(feed, kp, trueProteinRdp_g)
    : tdnEnergyPool(feed);
  const isCncpsEnergy = dataSource === 'measured';

  const rup_g = cp_g * rupFrac;
  const mpRUP = rup_g * (rupIntestinalDig(feed) / 100);

  const mpMicrobial = Math.min(mpEnergyPool, mpRdpPool);
  return {
    mpEnergyPool, mpRdpPool, mpRUP,
    mpMicrobial,
    mpTotal: mpMicrobial + mpRUP,
    // tanı (UI / test)
    rdpPct: r2(rdpFrac * 100),
    rupPct: r2(rupFrac * 100),
    kpSolid: r2(kpSolid),
    dataSource,
    isCncpsEnergy,
    ...diagnostic
  };
}

/**
 * Rasyondan pasaj-hızı girdilerini türet (saf — LP çözümünden bağımsız test edilebilir).
 * calcPassageRates'in beklediği { ndfPct, concentrateRatio, meIntake } üretir.
 *
 * @param {Array} ingredients - [{ feed, dmKg }]
 * @param {number} totalDmKg  - toplam KM (kg/gün)
 * @returns {object} { ndfPct (% KM), concentrateRatio (0-1), meIntake (Mcal/gün) }
 */
export function cncpsRationInputs(ingredients, totalDmKg) {
  if (!Array.isArray(ingredients) || !totalDmKg || totalDmKg <= 0) {
    return { ndfPct: 0, concentrateRatio: 0, meIntake: 0 };
  }
  let ndfWeighted = 0, concentrateKg = 0, meIntake = 0;
  for (const { feed, dmKg } of ingredients) {
    if (!feed || !dmKg || dmKg <= 0) continue;
    ndfWeighted += num(feed.ndf) * dmKg;
    if (feed.category !== 'roughage') concentrateKg += dmKg;
    meIntake += num(feed.nel) * dmKg * 1.64;   // ME ≈ NEL × 1.64 (Mcal/gün)
  }
  return {
    ndfPct: r2(ndfWeighted / totalDmKg),
    concentrateRatio: Math.round((concentrateKg / totalDmKg) * 1000) / 1000,
    meIntake: r2(meIntake),
  };
}
