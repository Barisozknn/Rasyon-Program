/**
 * Faz C — Tam Besin Kütüphanesi Bütünlük Testleri (360 Organik Yem = %100 İz Mineral, Vit E & 10 EAA)
 */

import { describe, it, expect } from 'vitest';
import { optimizeRation } from '../src/solver/rationOptimizer.js';
import { EAA_LIST } from '../src/core/aminoAcids.js';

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
const ORGANIC = ALL.filter(f => f.category !== 'mineral' && f.category !== 'fat');
const BY_ID = new Map(ALL.map(f => [f.id, f]));

describe('Faz C.1 — 360 Organik Yemde %100 İz Mineral (Fe/Zn/Cu/Mn/Se) Kapsaması', () => {
  it('tüm 360 organik yemde fe, zn, cu, mn, se tanımlı ve fizyolojik aralıktadır', () => {
    expect(ORGANIC.length).toBe(360);
    for (const f of ORGANIC) {
      expect(typeof f.fe, `${f.id}.fe`).toBe('number');
      expect(typeof f.zn, `${f.id}.zn`).toBe('number');
      expect(typeof f.cu, `${f.id}.cu`).toBe('number');
      expect(typeof f.mn, `${f.id}.mn`).toBe('number');
      expect(typeof f.se, `${f.id}.se`).toBe('number');

      expect(f.fe, `${f.id}.fe aralık`).toBeGreaterThanOrEqual(0);
      expect(f.fe, `${f.id}.fe aralık`).toBeLessThanOrEqual(3500); // Kan unu ~2900 ppm
      expect(f.zn, `${f.id}.zn aralık`).toBeGreaterThanOrEqual(0);
      expect(f.zn, `${f.id}.zn aralık`).toBeLessThanOrEqual(200);
      expect(f.cu, `${f.id}.cu aralık`).toBeGreaterThanOrEqual(0);
      expect(f.cu, `${f.id}.cu aralık`).toBeLessThanOrEqual(60);
      expect(f.mn, `${f.id}.mn aralık`).toBeGreaterThanOrEqual(0);
      expect(f.mn, `${f.id}.mn aralık`).toBeLessThanOrEqual(1200); // Lupin ~650-1000 ppm
      expect(f.se, `${f.id}.se aralık`).toBeGreaterThanOrEqual(0);
      expect(f.se, `${f.id}.se aralık`).toBeLessThanOrEqual(2.5);  // Balık unu ~1.8-2.0 ppm
    }
  });

  it('FLExt ve FLExt2 organik yemlerinde artık iz mineraller pozitif (0 değil)', () => {
    const extOrg = [...lib1.feeds, ...lib2.feeds].filter(f => f.category !== 'mineral' && f.category !== 'fat');
    expect(extOrg.length).toBe(101);
    for (const f of extOrg) {
      expect(f.zn, `${f.id}.zn > 0`).toBeGreaterThan(0);
      expect(f.cu, `${f.id}.cu > 0`).toBeGreaterThan(0);
      expect(f.se, `${f.id}.se > 0`).toBeGreaterThan(0);
    }
  });
});

describe('Faz C.2 — 360 Organik Yemde %100 E Vitamini (vitE) Kapsaması', () => {
  it('tüm 360 organik yemde vitE tanımlı ve fizyolojik aralıktadır (0–150 IU/kg KM)', () => {
    for (const f of ORGANIC) {
      expect(typeof f.vitE, `${f.id}.vitE`).toBe('number');
      expect(f.vitE, `${f.id}.vitE >= 0`).toBeGreaterThanOrEqual(0);
      expect(f.vitE, `${f.id}.vitE <= 150`).toBeLessThanOrEqual(150);
    }
    // Taze yeşil otlar yüksek Vit E (>80 IU/kg KM), samanlar düşük (≤10 IU/kg KM)
    expect(BY_ID.get('tr_fresh_alfalfa').vitE).toBeGreaterThanOrEqual(85);
    expect(BY_ID.get('tr_fresh_perennial_ryegrass').vitE).toBeGreaterThanOrEqual(85);
    expect(BY_ID.get('tr_oat_straw').vitE).toBeLessThanOrEqual(10);
    expect(BY_ID.get('tr_rice_bran').vitE).toBeGreaterThanOrEqual(45);
  });
});

describe('Faz C.3 — 360 Organik Yemde %100 Tam 10 Esansiyel Amino Asit (EAA) Kapsaması', () => {
  const BOUNDS = {
    lys: [0.8, 10.5],
    met: [0.5, 4.0],
    his: [0.7, 6.5],
    arg: [1.5, 14.0],
    thr: [1.5, 8.0],
    ile: [0.5, 7.5], // Kan unu (hemoglobin) doğal olarak çok düşük Ile (~0.64% CP) içerir
    leu: [3.0, 18.0],
    val: [2.5, 9.5],
    phe: [1.5, 8.0],
    trp: [0.4, 2.5],
  };

  it('tüm 360 organik yemde 10 EAA eksiksiz ve fizyolojik % CP aralığındadır', () => {
    for (const f of ORGANIC) {
      let sum = 0;
      for (const aa of EAA_LIST) {
        const val = f[aa];
        expect(typeof val, `${f.id}.${aa}`).toBe('number');
        const [lo, hi] = BOUNDS[aa];
        expect(val, `${f.id}.${aa}=${val}`).toBeGreaterThanOrEqual(lo);
        expect(val, `${f.id}.${aa}=${val}`).toBeLessThanOrEqual(hi);
        sum += val;
      }
      expect(sum, `${f.id} 10-EAA toplam=${sum.toFixed(1)}`).toBeGreaterThanOrEqual(20);
      expect(sum, `${f.id} 10-EAA toplam=${sum.toFixed(1)}`).toBeLessThanOrEqual(62);
    }
  });

  it('FL ana yan ürünlerinde (kepek, pancar posası, soya kabuğu, gluten yemi, DDGS) Histidin tanımlıdır', () => {
    for (const id of [
      'tr_wheat_bran', 'nrc_beet_pulp_dried', 'nrc_soybean_hulls',
      'nrc_corn_gluten_feed', 'tr_wheat_ddgs', 'nrc_wheat_middlings',
    ]) {
      expect(BY_ID.get(id).his, `${id}.his`).toBeGreaterThanOrEqual(2.0);
    }
  });
});

describe('Faz C.4 — FLExt/FLExt2 Yemleriyle Uçtan Uca İz Mineral, Vit E ve 10 EAA Rasyon Testi', () => {
  it('yalnız FLExt/FLExt2 organik yemleri + temel minerallerle kurulan rasyonda gerçekçi Zn/Cu/Mn/Se, Vit E ve His/EAA arzı hesaplanır', async () => {
    const feeds = [
      'tr_alfalfa_haylage', 'tr_italian_ryegrass_silage', 'tr_oat_straw',
      'tr_ground_corn_grain', 'nrc_triticale_grain', 'tr_canola_meal',
      'tr_rice_bran', 'tr_dried_brewers_grains', 'tr_extruded_soy',
      'min_limestone', 'min_dicalcium_phosphate', 'min_salt_nacl',
      'min_sodium_bicarbonate', 'min_magnesium_oxide', 'min_premix_lactation_std',
    ].map(id => ({ ...BY_ID.get(id), pricePerTon: BY_ID.get(id).pricePerTon || 8000 }));

    const animal = {
      lactationStage: 'mid', bw: 630, parity: 2, dim: 120,
      milkYield: 32, milkFat: 3.7, milkProtein: 3.2, bcs: 3.0,
      pregnant: false, gestDays: 0, breed: 'Holstein',
    };

    const res = await optimizeRation({ animal, feeds });
    expect(res.feasible).toBe(true);
    expect(res.composition.zn_mg).toBeGreaterThan(1000);
    expect(res.composition.cu_mg).toBeGreaterThan(200);
    expect(res.composition.se_mg).toBeGreaterThan(6);
    expect(res.composition.vitE_IU).toBeGreaterThan(500);
    for (const aa of EAA_LIST) {
      expect(res.aminoAcids.supply[aa].total_g, `supply.${aa}`).toBeGreaterThan(10);
    }
  });
});
