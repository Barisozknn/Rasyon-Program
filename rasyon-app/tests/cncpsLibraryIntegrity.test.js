/**
 * CNCPS v6.5 Yem Kütüphanesi Bilimsel Bütünlük Testi — Faz 3 CI Kilidi
 *
 * 8 yem veritabanı dosyasındaki (501 yem) tüm organik ve NPN yemlerinin
 * CNCPS v6.5 (Van Amburgh 2015; Higgs 2015; Seo 2006; Lanzas 2007; Raffrenato 2019)
 * bilimsel kısıtlarını ve kütle dengesini sürekli doğrular:
 *   1. Tüm organik (360) + saf NPN (4) yemleri cncpsProteinDataSource === 'measured'
 *   2. Protein wet-chemistry hiyerarşisi: 0 ≤ pa1 ≤ solCP, 0 ≤ adicp ≤ ndicp, solCP + ndicp ≤ 100
 *   3. 5-havuz protein toplamı === %100 CP (PA1 + PA2 + PB1 + PB2 + PC)
 *   4. Lif & CHO hiyerarşisi: lignin ≤ adf ≤ aNDF ≤ ndf, uNDF240 ≤ aNDF, 0 ≤ pef ≤ 100
 *   5. 4-havuz & 8-havuz CHO çifte sayım yok (choA + choB1 === NFC) ve taze otlarda ensiled === false
 *   6. Referans laktasyon pasajında (Kp 4.5 / 6.0 / 12.0) |CNCPS_RDP − book_RDP| ≤ 8.5 puan
 *   7. Proximate kütle dengesi tüm organik yemlerde %90–106 bandında
 *   8. Gerçek veritabanı yemleriyle uçtan uca CNCPS iteratif optimizasyon (laktasyon + yakın kuru)
 */

import { describe, it, expect } from 'vitest';
import {
  cncpsProteinDataSource,
  calcProteinSubFractions,
  calcCHOFractions,
  calcCHOSubFractions,
  calcRDPandRUP,
  calcPassageRates,
  cncpsFeedSupply,
} from '../src/core/cncps.js';
import { optimizeRation } from '../src/solver/rationOptimizer.js';

import lib0 from '../src/data/feedLibrary.json';
import lib1 from '../src/data/feedLibraryExt.json';
import lib2 from '../src/data/feedLibraryExt2.json';
import lib3 from '../src/data/feedLibraryExt3.json';
import lib4 from '../src/data/feedLibraryExt4.json';
import lib5 from '../src/data/feedLibraryExt5.json';
import lib6 from '../src/data/feedLibraryExt6.json';
import lib7 from '../src/data/feedLibraryExt7.json';

const ALL = [
  ...lib0.feeds, ...lib1.feeds, ...lib2.feeds, ...lib3.feeds,
  ...lib4.feeds, ...lib5.feeds, ...lib6.feeds, ...lib7.feeds,
];
const ORGANIC = ALL.filter(f => !['mineral', 'fat'].includes(f.category));
const NPN_IDS = ['min_urea', 'min_ammonium_chloride', 'min_diammonium_phosphate', 'min_monoammonium_phosphate', 'min_ammonium_sulfate'];
const BY_ID = new Map(ALL.map(f => [f.id, f]));

describe('CNCPS v6.5 Kütüphane Bütünlüğü — Kapsam & Ölçülü Mod', () => {
  it('tüm organik yemler (360) ve saf NPN mineralleri (4) cncpsProteinDataSource === "measured"', () => {
    const derivedOrganic = ORGANIC.filter(f => cncpsProteinDataSource(f) !== 'measured').map(f => f.id);
    expect(derivedOrganic).toEqual([]);
    for (const id of NPN_IDS) {
      expect(cncpsProteinDataSource(BY_ID.get(id)), id).toBe('measured');
    }
  });

  it('tüm organik yemlerde solCP, pa1, ndicp, adicp, protKdA2, protKdB1, protKdB2, lignin, aNDF, uNDF240, pef tanımlı', () => {
    const required = ['solCP', 'pa1', 'ndicp', 'adicp', 'protKdA2', 'protKdB1', 'protKdB2', 'lignin', 'aNDF', 'uNDF240', 'pef'];
    for (const f of ORGANIC) {
      for (const k of required) {
        expect(typeof f[k], `${f.id}.${k}`).toBe('number');
        expect(Number.isFinite(f[k]), `${f.id}.${k} finite`).toBe(true);
      }
    }
  });
});

describe('CNCPS v6.5 Kütüphane Bütünlüğü — Protein & Lif Hiyerarşisi', () => {
  it('0 ≤ pa1 ≤ solCP, 0 ≤ adicp ≤ ndicp, solCP + ndicp ≤ 100 ve 5 havuz toplamı = 100% CP', () => {
    for (const f of [...ORGANIC, ...NPN_IDS.map(id => BY_ID.get(id))]) {
      expect(f.pa1, `${f.id} pa1≥0`).toBeGreaterThanOrEqual(0);
      expect(f.pa1, `${f.id} pa1≤solCP`).toBeLessThanOrEqual(f.solCP + 0.01);
      expect(f.adicp, `${f.id} adicp≥0`).toBeGreaterThanOrEqual(0);
      expect(f.adicp, `${f.id} adicp≤ndicp`).toBeLessThanOrEqual(f.ndicp + 0.01);
      expect(f.solCP + f.ndicp, `${f.id} solCP+ndicp≤100`).toBeLessThanOrEqual(100.05);

      const p = calcProteinSubFractions(f);
      expect(p.total, `${f.id} 5-havuz toplam`).toBeCloseTo(100, 1);
      expect(p.kd.pA2, `${f.id} PA2 kd 10–40`).toBeGreaterThanOrEqual(10);
      expect(p.kd.pA2, `${f.id} PA2 kd 10–40`).toBeLessThanOrEqual(40);
    }
  });

  it('lif hiyerarşisi: 0 ≤ lignin ≤ adf ≤ aNDF ≤ ndf, 0 ≤ uNDF240 ≤ aNDF, 0 ≤ pef ≤ 100', () => {
    for (const f of ORGANIC) {
      expect(f.lignin, `${f.id} lignin≥0`).toBeGreaterThanOrEqual(0);
      expect(f.lignin, `${f.id} lignin≤adf`).toBeLessThanOrEqual((f.adf || 0) + 0.1);
      expect(f.aNDF, `${f.id} aNDF≤ndf`).toBeLessThanOrEqual((f.ndf || 0) + 0.1);
      if ((f.ndf || 0) > 0 && (f.adf || 0) > 0) {
        expect(f.aNDF, `${f.id} aNDF≥adf`).toBeGreaterThanOrEqual(Math.min(f.adf, f.ndf) - 0.1);
      }
      expect(f.uNDF240, `${f.id} uNDF240≥0`).toBeGreaterThanOrEqual(0);
      expect(f.uNDF240, `${f.id} uNDF240≤aNDF`).toBeLessThanOrEqual(f.aNDF + 0.1);
      expect(f.pef, `${f.id} pef aralık`).toBeGreaterThanOrEqual(0);
      expect(f.pef, `${f.id} pef aralık`).toBeLessThanOrEqual(100);
    }
  });

  it('CHO çifte sayım yok (choA + choB1 === NFC) ve taze yeşil otlar silaj sayılmaz', () => {
    for (const f of ORGANIC) {
      const c4 = calcCHOFractions(f);
      expect(c4.choA + c4.choB1, `${f.id} choA+choB1=NFC`).toBeCloseTo(f.nfc || 0, 1);
      const isFresh = /fresh|taze|yeşil|green/i.test(`${f.id} ${f.name}`) && !/silaj|silage/i.test(`${f.id} ${f.name}`);
      if (isFresh && f.category === 'roughage') {
        const c8 = calcCHOSubFractions(f);
        expect(c8.ensiled, `${f.id} taze ot ensile olmamalı`).toBe(false);
        expect(c8.cA1 + c8.cA2 + c8.cA3, `${f.id} taze ot OA=0`).toBe(0);
      }
    }
  });

  it('referans laktasyon Kp (4.5/6.0/12.0) değerinde CNCPS RDP ile kitap RDP uyumlu (≤8.5 puan sapma)', () => {
    const kpRef = { liquid: 12.0, concentrate: 6.0, roughage: 4.5 };
    for (const f of ORGANIC) {
      if (!f.cp || f.cp <= 0 || !Number.isFinite(f.rdp)) continue;
      const kpS = f.category === 'roughage' ? kpRef.roughage : kpRef.concentrate;
      const calcRdp = calcRDPandRUP(f, kpS, kpRef.liquid).rdpPct;
      expect(Math.abs(calcRdp - f.rdp), `${f.id}: calc=${calcRdp} vs book=${f.rdp}`).toBeLessThanOrEqual(8.5);
      const sup = cncpsFeedSupply(f, kpRef);
      expect(sup.calibrationWarning, `${f.id} calibrationWarning`).toBeUndefined();
    }
  });

  it('proximate kütle dengesi tüm organik yemlerde %90–106 aralığında (NDICP düzeltmeli)', () => {
    for (const f of ORGANIC) {
      const sum = (f.cp || 0) + (f.ndf || 0) + (f.nfc || 0) + (f.fat || 0) + (f.ash || 0);
      const ndicpDm = ((f.ndicp || 0) / 100) * (f.cp || 0);
      const sumAdj = sum - ndicpDm;
      const ok = (sum >= 89.5 && sum <= 106.5) || (sumAdj >= 89.5 && sumAdj <= 106.5);
      expect(ok, `${f.id} sum=${sum.toFixed(1)}, adj=${sumAdj.toFixed(1)}`).toBe(true);
    }
  });
});

describe('CNCPS v6.5 Uçtan Uca Gerçek Yem Kütüphanesi Optimizasyonu', () => {
  const pick = (ids) => ids.map(id => {
    const f = BY_ID.get(id);
    if (!f) throw new Error(`Yem bulunamadı: ${id}`);
    return f;
  });

  it('yüksek verimli laktasyon ineği (38 kg süt) gerçek CNCPS v6.5 ölçülü yemlerle fizibil & yakınsar', async () => {
    const feeds = pick([
      'tr_corn_silage_mid', 'nrc_alfalfa_hay_2cut', 'tr_wheat_straw',
      'nrc_corn_grain_fine', 'tr_barley_grain', 'nrc_soybean_meal_48',
      'nrc_corn_ddgs', 'tr_sunflower_meal_dehulled', 'tr_whole_cottonseed', 'nrc_soybean_hulls',
      'min_limestone', 'min_dicalcium_phosphate', 'min_salt_nacl', 'min_sodium_bicarbonate',
      'min_magnesium_oxide', 'min_premix_lactation_std',
    ]);
    const animal = {
      lactationStage: 'early', bw: 650, parity: 2, dim: 75,
      milkYield: 38, milkFat: 3.6, milkProtein: 3.2, bcs: 3.0,
      pregnant: false, gestDays: 0, breed: 'Holstein',
    };
    const r = await optimizeRation({ animal, feeds, calcMode: 'cncps' });
    expect(r.feasible).toBe(true);
    expect(r.cncps?.mode).toBe('cncps');
    expect(r.cncps?.converged).toBe(true);
    // Seo 2006 yüksek verimli pasaj hızları makul aralıkta
    expect(r.cncps.passageRates.concentrate).toBeGreaterThan(5.5);
    expect(r.cncps.passageRates.liquid).toBeGreaterThan(10.5);
    expect(r.cncps.passageRates.concentrate).toBeGreaterThan(r.cncps.passageRates.roughage);
    // 5-havuz CNCPS v6.5 protein alt fraksiyon toplamı ≈ %100
    const p = r.cncpsSubFractions.protein;
    expect(p.pA1 + p.pA2 + p.pB1 + p.pB2 + p.pC).toBeCloseTo(100, 0);
  });

  it('yakın kuru dönem ineği (close_up) gerçek CNCPS v6.5 ölçülü yemlerle fizibil & yakınsar', async () => {
    const feeds = pick([
      'tr_corn_silage_mid', 'nrc_grass_hay', 'tr_wheat_straw',
      'nrc_corn_grain_coarse', 'tr_barley_grain', 'nrc_soybean_meal_48', 'tr_canola_meal',
      'min_limestone', 'min_dicalcium_phosphate', 'min_salt_nacl', 'min_magnesium_sulfate',
      'min_calcium_chloride', 'min_ammonium_chloride', 'min_premix_dry_cow',
    ]);
    const animal = {
      lactationStage: 'close_up', bw: 680, parity: 3, dim: 14,
      milkYield: 0, milkFat: 0, milkProtein: 0, bcs: 3.5,
      pregnant: true, gestDays: 266, pregnancyMonth: 9, breed: 'Holstein',
    };
    const r = await optimizeRation({ animal, feeds, calcMode: 'cncps' });
    expect(r.feasible).toBe(true);
    expect(r.cncps?.mode).toBe('cncps');
    // Kuru inekte pasaj hızı laktasyondan düşük olmalı
    expect(r.cncps.passageRates.concentrate).toBeLessThan(5.0);
    expect(r.cncps.passageRates.liquid).toBeLessThan(10.5);
  });
});
