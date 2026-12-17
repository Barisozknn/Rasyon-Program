/**
 * Faz B — Enerji (TDN/NEL), INRA 2018, Proximate Kütle Dengesi ve Mükerrer İsim Kalibrasyonu Testleri
 */

import { describe, it, expect } from 'vitest';
import { calcUFL, calcPDIN } from '../src/core/inra2018.js';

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
const BY_ID = new Map(ALL.map(f => [f.id, f]));

describe('Faz B.1 — Temel Yemler Enerji (TDN & NEL) Kalibrasyonu', () => {
  it('düzeltilen temel yemler NRC 2001 / NASEM 2021 TDN ve NEL aralığındadır', () => {
    const checks = [
      ['nrc_fish_meal',         [74, 79], [1.75, 1.90]],
      ['nrc_corn_gluten_feed',  [74, 80], [1.68, 1.82]],
      ['tr_wheat_ddgs',         [74, 81], [1.70, 1.86]],
      ['nrc_beet_pulp_wet',     [72, 76], [1.62, 1.74]],
      ['tr_grass_silage',       [58, 65], [1.32, 1.46]],
      ['tr_alfalfa_silage',     [57, 62], [1.28, 1.40]],
      ['nrc_peas_whole',        [82, 87], [1.85, 1.96]],
      ['nrc_oat_grain',         [74, 80], [1.68, 1.80]],
      ['nrc_wheat_middlings',   [74, 80], [1.64, 1.76]],
      ['tr_apple_pomace_dry',   [62, 70], [1.44, 1.60]],
      ['nrc_meat_bone_meal',    [62, 70], [1.48, 1.60]],
      ['tr_cottonseed_hulls',   [38, 46], [0.78, 0.92]],
      ['tr_molasses_beet',      [74, 80], [1.68, 1.80]],
      ['tr_safflower_meal',     [48, 56], [1.05, 1.25]],
      ['tr_potato_skin',        [90, 98], [2.10, 2.30]],
      ['nrc_feather_meal',      [72, 80], [1.70, 1.86]],
      ['tr_poultry_blood_meal', [78, 86], [1.85, 2.02]],
    ];
    for (const [id, [tdnMin, tdnMax], [nelMin, nelMax]] of checks) {
      const f = BY_ID.get(id);
      expect(f, id).toBeDefined();
      expect(f.tdn, `${id} TDN`).toBeGreaterThanOrEqual(tdnMin);
      expect(f.tdn, `${id} TDN`).toBeLessThanOrEqual(tdnMax);
      expect(f.nel, `${id} NEL`).toBeGreaterThanOrEqual(nelMin);
      expect(f.nel, `${id} NEL`).toBeLessThanOrEqual(nelMax);
    }
    // Preslenmiş yaş pancar posası silajı gerçekçi DM (~%20-25)
    expect(BY_ID.get('nrc_beet_pulp_wet').dm).toBeGreaterThanOrEqual(20);
  });

  it('tüm 26 yağ kategorisi yeminde NEL NRC/NASEM fizyolojik bandındadır (4.4–5.7 Mcal/kg KM)', () => {
    const fats = ALL.filter(f => f.category === 'fat');
    for (const f of fats) {
      expect(f.nel, `${f.id} NEL`).toBeGreaterThanOrEqual(4.4);
      expect(f.nel, `${f.id} NEL`).toBeLessThanOrEqual(5.7);
    }
  });

  it('FL / FLExt / FLExt2 / FLExt5 organik yemlerinde NEL ile 0.0245×TDN−0.12 arasında >0.20 Mcal tutarsızlık yok', () => {
    const pools = [...lib0.feeds, ...lib1.feeds, ...lib2.feeds, ...lib5.feeds]
      .filter(f => f.category !== 'mineral' && f.category !== 'fat' && f.tdn > 0);
    for (const f of pools) {
      const exp = 0.0245 * f.tdn - 0.12;
      expect(Math.abs(f.nel - exp), `${f.id}: NEL=${f.nel} vs exp=${exp.toFixed(2)}`).toBeLessThanOrEqual(0.20);
    }
  });
});

describe('Faz B.2 — INRA 2018 Yonca Sıralaması, Üre PDIN ve Enerji Tutarlılığı', () => {
  it('yonca kuru otu 1. → 2. → 3. biçimde kalite arttıkça INRA UFL/PDIE/PDIN artar, UEL ve lignin azalır', () => {
    const c1 = BY_ID.get('nrc_alfalfa_hay_1cut');
    const c2 = BY_ID.get('nrc_alfalfa_hay_2cut');
    const c3 = BY_ID.get('nrc_alfalfa_hay_3cut');

    expect(c3.inraUFL).toBeGreaterThan(c2.inraUFL);
    expect(c2.inraUFL).toBeGreaterThan(c1.inraUFL);

    expect(c3.inraPDIE).toBeGreaterThan(c2.inraPDIE);
    expect(c2.inraPDIE).toBeGreaterThan(c1.inraPDIE);

    expect(c3.inraPDIN).toBeGreaterThan(c2.inraPDIN);
    expect(c2.inraPDIN).toBeGreaterThan(c1.inraPDIN);

    expect(c3.inraUEL).toBeLessThan(c2.inraUEL);
    expect(c2.inraUEL).toBeLessThan(c1.inraUEL);

    expect(c3.lignin).toBeLessThan(c2.lignin);
    expect(c2.lignin).toBeLessThan(c1.lignin);
  });

  it('min_urea INRA PDIN değeri Feedipedia/INRA standardındadır (~1656 g/kg KM)', () => {
    const urea = BY_ID.get('min_urea');
    expect(urea.inraPDIN).toBeGreaterThanOrEqual(1500);
    expect(urea.inraPDIN).toBeLessThanOrEqual(1750);
    expect(calcPDIN(urea)).toBe(urea.inraPDIN);
  });

  it('ayçiçeği küspesi, melas, yulaf ve bypass yağların INRA UFL değerleri NEL ile uyumludur', () => {
    expect(calcUFL(BY_ID.get('tr_sunflower_meal'))).toBeGreaterThanOrEqual(0.82);
    expect(calcUFL(BY_ID.get('tr_molasses_beet'))).toBeGreaterThanOrEqual(0.98);
    expect(calcUFL(BY_ID.get('nrc_oat_grain'))).toBeGreaterThanOrEqual(0.94);
    expect(calcUFL(BY_ID.get('nrc_calcium_soap_fat'))).toBeGreaterThanOrEqual(2.55);
    expect(calcUFL(BY_ID.get('nrc_prilled_fat'))).toBeGreaterThanOrEqual(2.75);
  });
});

describe('Faz B.3 — Proximate Kütle Dengesi ve İsim Ayrımı', () => {
  it('önceden eksik kütleli 12 bitkisel yemde CP+NDF+NFC+Fat+Ash ≥ %96', () => {
    const fixedIds = [
      'tr_alfalfa_silage', 'tr_grass_silage', 'tr_cottonseed_hulls', 'tr_sunflower_silage',
      'tr_wheat_ddgs', 'nrc_corn_gluten_meal_40', 'tr_lupin_meal', 'tr_barley_bran',
      'tr_oat_bran', 'tr_extruded_soy', 'tr_dried_whey', 'tr_safflower_meal',
    ];
    for (const id of fixedIds) {
      const f = BY_ID.get(id);
      const sum = (f.cp || 0) + (f.ndf || 0) + (f.nfc || 0) + (f.fat || 0) + (f.ash || 0);
      expect(sum, `${id} sum=${sum.toFixed(1)}`).toBeGreaterThanOrEqual(96);
      expect(sum, `${id} sum=${sum.toFixed(1)}`).toBeLessThanOrEqual(103);
    }
  });

  it('çift kayıtlı pamuk küspesi ve sorgum silajı artık farklı, ayırt edici Türkçe isimler taşır', () => {
    expect(BY_ID.get('tr_cottonseed_meal').name).not.toBe(BY_ID.get('tr_cottonseed_meal_solvent').name);
    expect(BY_ID.get('tr_sorghum_silage').name).not.toBe(BY_ID.get('tr_sorghum_sudan_silage').name);
    expect(BY_ID.get('nrc_brewers_grains_wet').name).not.toBe(BY_ID.get('tr_beer_residue_wet').name);
  });
});
