/**
 * Faz A — Kritik Besin Güvenliği, RP-AA, Hayalet MP, Enerji İskontosu ve Yağ Profili Bütünlük Testleri
 */

import { describe, it, expect } from 'vitest';
import { mpComponentsPerKgDM, aaPerKgDM, isDirectAAFeed, buildRationLP } from '../src/solver/lpBuilder.js';
import { optimizeRation } from '../src/solver/rationOptimizer.js';
import { cncpsFeedSupply } from '../src/core/cncps.js';
import { feedIntakeDiscountFactor } from '../src/core/nrc2001.js';
import { faCoefPerKgDM } from '../src/core/fattyAcids.js';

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
const VALID_FA_KEYS = new Set(['c16_0', 'c18_0', 'c18_1', 'c18_2', 'c18_3']);

describe('Faz A.1 — Rumen-Korumalı Amino Asit (RP-AA) & MHA Desteği', () => {
  it('RPMet, RPLys, RPHis ve MHA isDirectAAFeed === true ve gerçek g AA/kg KM döndürür', () => {
    const rpMet = BY_ID.get('min_rumen_protected_methionine');
    const rpLys = BY_ID.get('min_rumen_protected_lysine');
    const rpHis = BY_ID.get('min_rumen_protected_histidine');
    const mha   = BY_ID.get('min_methionine_hydroxy_analog');

    expect(isDirectAAFeed(rpMet)).toBe(true);
    expect(isDirectAAFeed(rpLys)).toBe(true);
    expect(isDirectAAFeed(rpHis)).toBe(true);
    expect(isDirectAAFeed(mha)).toBe(true);

    expect(aaPerKgDM(rpMet).met).toBeCloseTo(550, 1);
    expect(aaPerKgDM(rpMet).lys).toBe(0);
    expect(aaPerKgDM(rpLys).lys).toBeCloseTo(400, 1);
    expect(aaPerKgDM(rpHis).his).toBeCloseTo(400, 1);
    // MHA: 88% HMTBa × ~40% ruminant biyoyararlanım ≈ 350 g metabolize edilebilir Met/kg KM
    expect(aaPerKgDM(mha).met).toBeCloseTo(350, 1);
    expect(mha.s).toBeGreaterThanOrEqual(16);
  });

  it('LP ve optimizeRation sıkı Met hedefini min_rumen_protected_methionine ile çözebilir ve AA paneline yansıtır', async () => {
    const baseIds = [
      'tr_corn_silage_mid', 'nrc_alfalfa_hay_2cut', 'nrc_corn_grain_fine',
      'tr_barley_grain', 'nrc_soybean_meal_48',
      'min_limestone', 'min_dicalcium_phosphate', 'min_salt_nacl',
      'min_sodium_bicarbonate', 'min_magnesium_oxide', 'min_premix_lactation_std',
    ];
    const withRpIds = [...baseIds, 'min_rumen_protected_methionine'];
    const mapFeeds = (ids) => ids.map(id => ({ ...BY_ID.get(id), pricePerTon: BY_ID.get(id).pricePerTon || 10000 }));

    const animal = {
      lactationStage: 'early', bw: 650, parity: 2, dim: 60,
      milkYield: 40, milkFat: 3.7, milkProtein: 3.3, bcs: 3.0,
      pregnant: false, gestDays: 0, breed: 'Holstein',
    };
    const limits = { nrc_soybean_meal_48: { max: 4.0 } };

    // Yüksek Met hedefi (85 g/gün): RPMet olmadan baz yemlerle karşılanamaz, RPMet ile fizibil çözülür
    const withoutRp = await optimizeRation({
      animal, feeds: mapFeeds(baseIds), feedLimits: limits,
      composition: { aminoAcids: { met_g: { min: 85 } } },
    });
    const withRp = await optimizeRation({
      animal, feeds: mapFeeds(withRpIds), feedLimits: limits,
      composition: { aminoAcids: { met_g: { min: 85 } } },
    });

    expect(withoutRp.feasible).toBe(false);
    expect(withRp.feasible).toBe(true);
    const rpItem = withRp.items.find(i => i.id === 'min_rumen_protected_methionine');
    expect(rpItem).toBeDefined();
    expect(rpItem.dmKg).toBeGreaterThan(0.01);
    expect(withRp.aminoAcids.supply.met.fromRPAA_g).toBeGreaterThan(5);
    expect(withRp.aminoAcids.supply.met.total_g).toBeGreaterThanOrEqual(84.5);
  });
});

describe('Faz A.2 — Hayalet Mikrobiyal Protein (MP) Engeli & Enerji İskontosu Kalibrasyonu', () => {
  it('inorganik mineraller ve saf yağlar mpEnergyPool === 0 üretir (NRC & CNCPS)', () => {
    const zeroPoolIds = [
      'min_limestone', 'min_dicalcium_phosphate', 'min_salt_nacl',
      'min_sodium_bicarbonate', 'min_magnesium_oxide', 'min_urea',
      'min_ammonium_chloride', 'min_premix_lactation_std', 'min_calcium_propionate',
      'nrc_soybean_oil', 'nrc_calcium_soap_fat', 'min_bypass_fat_palmitic', 'tr_sunflower_oil',
    ];
    const kp = { liquid: 12, concentrate: 6, roughage: 4.5 };

    for (const id of zeroPoolIds) {
      const f = BY_ID.get(id);
      const nrc = mpComponentsPerKgDM(f);
      const cnc = cncpsFeedSupply(f, kp);
      expect(nrc.mpEnergyPool, `NRC ${id} mpEnergyPool`).toBe(0);
      expect(nrc.mpMicrobial, `NRC ${id} mpMicrobial`).toBe(0);
      expect(cnc.mpEnergyPool, `CNCPS ${id} mpEnergyPool`).toBe(0);
    }
  });

  it('feedIntakeDiscountFactor saf yağ ve minerallerde 1.0 döndürür, konsantrelerde çift iskontoyu sınırlar (≤%8)', () => {
    expect(feedIntakeDiscountFactor(BY_ID.get('nrc_calcium_soap_fat'), 3.5)).toBe(1);
    expect(feedIntakeDiscountFactor(BY_ID.get('nrc_soybean_oil'), 3.5)).toBe(1);
    expect(feedIntakeDiscountFactor(BY_ID.get('min_limestone'), 3.5)).toBe(1);

    const cornDisc3x = feedIntakeDiscountFactor(BY_ID.get('nrc_corn_grain_coarse'), 3.0);
    // 3x idamede mısır dane %5-7 bandında makul iskonto (eskiden %12.3 çift iskonto yapıyordu)
    expect(cornDisc3x).toBeGreaterThan(0.92);
    expect(cornDisc3x).toBeLessThan(0.97);
  });
});

describe('Faz A.3 — Organik Şelat, Amonyum Klorür, Premiks Güvenliği & Stokiyometri', () => {
  it('min_organic_zinc (zn=100000), min_organic_selenium (se=2000) ve min_ammonium_chloride (cp=163.7) dolu', () => {
    const znOrg = BY_ID.get('min_organic_zinc');
    expect(znOrg.zn).toBe(100000);
    expect(znOrg.s).toBeCloseTo(4.5, 1);

    const seOrg = BY_ID.get('min_organic_selenium');
    expect(seOrg.se).toBe(2000);
    expect(seOrg.cp).toBeGreaterThanOrEqual(35);
    expect(seOrg.ash).toBeLessThanOrEqual(15);

    const nh4cl = BY_ID.get('min_ammonium_chloride');
    expect(nh4cl.cp).toBeCloseTo(163.7, 1);
    expect(nh4cl.rdp).toBe(100);
    expect(nh4cl.pa1).toBe(100);
    expect(nh4cl.cl).toBeCloseTo(66.3, 1);
  });

  it('kuru dönem, düve ve geçiş premiksleri 100 g/gün dozda toksik D3, Cu veya Se üretmez', () => {
    for (const id of ['min_premix_dry_cow', 'min_premix_heifer', 'min_premix_transition']) {
      const p = BY_ID.get(id);
      // 100 g/gün dozda (12 kg KMT kuru inek varsayımı):
      expect(p.vitD, `${id} vitD ≤ 250k`).toBeLessThanOrEqual(250000);
      expect(p.vitD, `${id} vitD ≥ 100k`).toBeGreaterThanOrEqual(100000);
      expect(p.cu, `${id} cu ≤ 2000 mg/kg`).toBeLessThanOrEqual(2000);   // 100g → ≤200 mg = ≤17 ppm (<40 toksisite)
      expect(p.se, `${id} se ≤ 60 mg/kg`).toBeLessThanOrEqual(60);       // 100g → ≤6 mg = ≤0.5 ppm (<2.0 toksisite)
      expect(p.i, `${id} i ≤ 150 mg/kg`).toBeLessThanOrEqual(150);
    }
  });

  it('mineral tuz stokiyometrileri kimyasal olarak doğru (Ca(IO3)2, seskikarbonat, selenat)', () => {
    expect(BY_ID.get('min_calcium_iodate').ca).toBeCloseTo(10, 1);
    expect(BY_ID.get('min_sodium_sesquicarbonate').na).toBeCloseTo(30.5, 1);
    expect(BY_ID.get('min_sodium_selenate').na).toBeLessThanOrEqual(2.0);
    expect(BY_ID.get('min_copper_oxide').comment).toMatch(/NASEM|biyoyararlanım/i);
  });
});

describe('Faz A.4 — Yağ Asidi Profilleri (faProfile) Bütünlüğü & Bypass Yağ Kalibrasyonu', () => {
  it('hiçbir yemin faProfile nesnesinde sızmış CNCPS anahtarı yoktur', () => {
    for (const f of ALL) {
      if (!f.faProfile) continue;
      const keys = Object.keys(f.faProfile);
      for (const k of keys) {
        expect(VALID_FA_KEYS.has(k), `${f.id}.faProfile geçersiz anahtar: ${k}`).toBe(true);
      }
      const sum = keys.reduce((s, k) => s + Number(f.faProfile[k] || 0), 0);
      expect(sum, `${f.id}.faProfile toplam ≤ 100.5`).toBeLessThanOrEqual(100.5);
    }
  });

  it('tüm 26 yağ kategorisi yeminde yem-spesifik faProfile tanımlıdır ve PUFA sıralaması doğrudur', () => {
    const fats = ALL.filter(f => f.category === 'fat');
    expect(fats.length).toBeGreaterThanOrEqual(24);
    for (const f of fats) {
      expect(f.faProfile, `${f.id} faProfile eksik`).toBeDefined();
    }
    // Sıvı bitkisel yağlar yüksek PUFA (>%50 KM), doymuş bypass yağlar düşük PUFA (<%5 KM)
    expect(faCoefPerKgDM(BY_ID.get('nrc_soybean_oil')).pufa).toBeGreaterThan(55);
    expect(faCoefPerKgDM(BY_ID.get('tr_sunflower_oil')).pufa).toBeGreaterThan(60);
    expect(faCoefPerKgDM(BY_ID.get('tr_linseed_oil')).omega3).toBeGreaterThan(50);
    expect(faCoefPerKgDM(BY_ID.get('nrc_prilled_fat')).pufa).toBeLessThan(5);
    expect(faCoefPerKgDM(BY_ID.get('tr_hydrogenated_fat')).pufa).toBeLessThan(3);

    // min_bypass_fat_palmitic fiziksel tutarlılık (99% yağ + 0% Ca + yüksek C16:0 + makul NEL)
    const bp = BY_ID.get('min_bypass_fat_palmitic');
    expect(bp.ca).toBe(0);
    expect(bp.fat).toBe(99);
    expect(bp.nel).toBeLessThanOrEqual(5.8);
    expect(bp.faProfile.c16_0).toBeGreaterThanOrEqual(80);
  });
});
