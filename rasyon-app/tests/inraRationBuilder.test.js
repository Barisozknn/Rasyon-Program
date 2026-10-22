/**
 * INRA 2018 Rasyon Kurucu Entegrasyon Testleri
 *
 * Kapsam:
 *  - rationOptimizer.js'deki INRA user-override köprüsü (ufl_day / pdi_g / uel_cap)
 *  - INRA modunda hesaplanan gereksinimler (override yokken reqs.inra.lp kullanılmalı)
 *  - PDI tek giriş → PDIE + PDIN alt sınırı kuplajı
 *  - i18n yeni INRA anahtarlarının varlığı
 */

import { describe, it, expect } from 'vitest';
import { optimizeRation } from '../src/solver/rationOptimizer.js';
import { buildRationLP } from '../src/solver/lpBuilder.js';
import { calcAllRequirements } from '../src/core/animalRequirements.js';
import { renderRationBuilder } from '../src/ui/components/rationBuilder.js';
import { getSettings, saveSettings } from '../src/data/settings.js';
import tr from '../src/i18n/tr.json';
import en from '../src/i18n/en.json';

// ─── Test yem seti (INRA değerleriyle zenginleştirilmiş) ───────────────────

const FEEDS_INRA = [
  {
    id: 'corn_silage', name: 'Mısır Silajı', category: 'roughage',
    dm: 33, tdn: 68, nel: 1.72, cp: 8.2, rup: 15, rdp: 85,
    ndf: 44, adf: 27, aNDF: 42, nfc: 36, fat: 3.3, ash: 4.3,
    ca: 0.24, p: 0.22, mg: 0.15, k: 1.05, na: 0.01, s: 0.11, cl: 0.09,
    pricePerTon: 2500,
    inraUFL: 0.85, inraPDIE: 56, inraPDIN: 51, inraUEL: 1.02,
  },
  {
    id: 'alfalfa_hay', name: 'Yonca Kuru Otu', category: 'roughage',
    dm: 89, tdn: 60, nel: 1.30, cp: 18, rup: 20, rdp: 80,
    ndf: 42, adf: 32, aNDF: 39, nfc: 25, fat: 2, ash: 11,
    ca: 1.45, p: 0.30, mg: 0.32, k: 2.50, na: 0.10, s: 0.27, cl: 0.40,
    pricePerTon: 6000,
    inraUFL: 0.73, inraPDIE: 85, inraPDIN: 105, inraUEL: 1.15,
  },
  {
    id: 'corn_grain', name: 'Mısır Tane', category: 'grain',
    dm: 88, tdn: 88, nel: 2.0, cp: 9, rup: 50, rdp: 50,
    ndf: 10, adf: 3, aNDF: 8, nfc: 74, fat: 4, ash: 1.4,
    ca: 0.02, p: 0.28, mg: 0.10, k: 0.38, na: 0.01, s: 0.10, cl: 0.05,
    pricePerTon: 9000,
    inraUFL: 1.07, inraPDIE: 88, inraPDIN: 70, inraUEL: 0.38,
  },
  {
    id: 'soybean_meal', name: 'Soya Küspesi', category: 'protein',
    dm: 89, tdn: 84, nel: 1.99, cp: 48, rup: 35, rdp: 65,
    ndf: 10, adf: 5, aNDF: 8, nfc: 28, fat: 1.5, ash: 7,
    ca: 0.33, p: 0.70, mg: 0.30, k: 2.20, na: 0.02, s: 0.45, cl: 0.04,
    pricePerTon: 18000,
    inraUFL: 1.08, inraPDIE: 290, inraPDIN: 298, inraUEL: 0.45,
  },
  {
    id: 'limestone', name: 'Kireçtaşı', category: 'mineral',
    dm: 99, nel: 0, cp: 0, ndf: 0, adf: 0, aNDF: 0, nfc: 0, fat: 0, ash: 100,
    ca: 38, p: 0, mg: 0.35, k: 0, na: 0, s: 0, cl: 0, pricePerTon: 3000,
    inraUFL: 0, inraPDIE: 0, inraPDIN: 0, inraUEL: 0,
  },
  {
    id: 'dcp', name: 'DCP', category: 'mineral',
    dm: 97, nel: 0, cp: 0, ndf: 0, adf: 0, aNDF: 0, nfc: 0, fat: 0, ash: 100,
    ca: 22, p: 18, mg: 0.6, k: 0, na: 0.10, s: 0.80, cl: 0, pricePerTon: 15000,
    inraUFL: 0, inraPDIE: 0, inraPDIN: 0, inraUEL: 0,
  },
  {
    // Tuz — Na ve Cl gereksinimini karşılamak için zorunlu (olmadan rasyon infeasible)
    id: 'salt', name: 'Tuz', category: 'mineral',
    dm: 99, nel: 0, cp: 0, ndf: 0, adf: 0, aNDF: 0, nfc: 0, fat: 0, ash: 100,
    ca: 0, p: 0, mg: 0, k: 0, na: 39, s: 0, cl: 60, pricePerTon: 2000,
    inraUFL: 0, inraPDIE: 0, inraPDIN: 0, inraUEL: 0,
  },
  {
    // MgO — Mg gereksinimi güvencesi (özellikle erken laktasyon yüksek süt veriminde)
    id: 'mgo', name: 'MgO', category: 'mineral',
    dm: 99, nel: 0, cp: 0, ndf: 0, adf: 0, aNDF: 0, nfc: 0, fat: 0, ash: 100,
    ca: 0, p: 0, mg: 54, k: 0, na: 0, s: 0, cl: 0, pricePerTon: 8000,
    inraUFL: 0, inraPDIE: 0, inraPDIN: 0, inraUEL: 0,
  },
];

const ANIMAL = {
  bw: 600, parity: 2, dim: 60,
  milkYield: 35, milkFat: 3.7, milkProtein: 3.2, milkLactose: 4.8,
  bcs: 3.0, targetBcs: 3.0, pregnant: false, gestDays: 0, dailyWalkKm: 0,
};

// ─── T-01: NASEM modunda optimizasyon ──────────────────────────────────────

describe('T-01: NASEM modunda optimizasyon', () => {
  it('NASEM2021 sistem ile fizibel rasyon üretmeli', async () => {
    const result = await optimizeRation({
      animal: ANIMAL,
      feeds: FEEDS_INRA,
      system: 'NASEM2021',
    });
    expect(result.feasible).toBe(true);
  });
});

// ─── T-02: INRA modunda optimizasyon ───────────────────────────────────────

describe('T-02: INRA 2018 modunda optimizasyon', () => {
  it('INRA2018 sistem ile fizibel rasyon üretmeli — NEL ve MP kısıt olmamalı, UFL/PDI/UEL kısıt olmalı', async () => {
    const result = await optimizeRation({
      animal: ANIMAL,
      feeds: FEEDS_INRA,
      system: 'INRA2018',
    });
    expect(result.feasible).toBe(true);

    // NEL ve MP LP kısıtlarından çıkarılmış olmalı
    expect(result.requirements.compositionTargets.nel_mcal).toBeUndefined();
    expect(result.requirements.compositionTargets.mp_g).toBeUndefined();

    // buildRationLP ile LP kısıtlarını doğrula
    const lp = buildRationLP({
      feeds: FEEDS_INRA,
      dmi_kg: 22,
      system: 'INRA2018',
      requirements: result.requirements.compositionTargets,
    });
    expect(lp.subjectTo.find(c => c.name === 'NEL')).toBeUndefined();
    expect(lp.subjectTo.find(c => c.name === 'MP')).toBeUndefined();
    expect(lp.subjectTo.find(c => c.name === 'MP_RDP')).toBeUndefined();

    // INRA kısıtları LP'de aktif olmalı
    expect(lp.subjectTo.find(c => c.name === 'UFL')).toBeDefined();
    expect(lp.subjectTo.find(c => c.name === 'PDIE')).toBeDefined();
    expect(lp.subjectTo.find(c => c.name === 'PDIN')).toBeDefined();
    expect(lp.subjectTo.find(c => c.name === 'UEL_capacity')).toBeDefined();

    // Kısıt Uyumu (diagnostics) tablosunda UFL/PDI/UEL değerlendirilmeli, NEL/MP değerlendirilmemeli
    expect(result.diagnostics.find(d => d.name === 'NEL (Mcal/gün)')).toBeUndefined();
    expect(result.diagnostics.find(d => d.name === 'MP (g/gün)')).toBeUndefined();
    expect(result.diagnostics.find(d => d.name === 'UFL (enerji)')).toBeDefined();
    expect(result.diagnostics.find(d => d.name === 'PDI (protein g/gün)')).toBeDefined();
    expect(result.diagnostics.find(d => d.name === 'UEL (doluluk)')).toBeDefined();

    // UEL kısıtı ile rapor kapasitesi %100 senkronize olmalı — doluluk aşımı hatası oluşmamalı
    expect(result.inra.requirements.uelCapacity).toBe(result.requirements.compositionTargets.uel_capacity);
    expect(result.inra.balance.uelUsage_pct).toBeLessThanOrEqual(100.5);
    expect(result.inra.balance.messages.some(m => m.text.includes('Doluluk aşımı'))).toBe(false);
  });
});

// ─── T-06: Override yokken hesaplanan INRA gereksinimleri ──────────────────

describe('T-06: INRA override yok → hesaplanan reqs.inra.lp değerleri kullanılmalı', () => {
  it('calcAllRequirements INRA2018 ile inra.lp nesnesi döndürmeli', () => {
    const reqs = calcAllRequirements(ANIMAL, { system: 'INRA2018' });
    expect(reqs.inra).toBeDefined();
    expect(reqs.inra.lp).toBeDefined();
    expect(reqs.inra.lp.ufl_day).toBeGreaterThan(0);
    expect(reqs.inra.lp.pdie_g).toBeGreaterThan(0);
    expect(reqs.inra.lp.pdin_g).toBeGreaterThan(0);
    expect(reqs.inra.lp.uel_capacity).toBeGreaterThan(0);
  });

  it('INRA override yok → rasyon fizibel çözülmeli', async () => {
    const result = await optimizeRation({
      animal: ANIMAL,
      feeds: FEEDS_INRA,
      system: 'INRA2018',
    });
    expect(result.feasible).toBe(true);
  });
});

// ─── T-07: Kullanıcı UFL override girerse composition değeri kullanılmalı ──

describe('T-07: INRA UFL user-override → composition.ufl_day.min LP\'ye geçmeli', () => {
  it('UFL override = hesaplanan değerin %90\'ı → gevşetilmiş kısıt ile fizibel olmalı', async () => {
    const reqs = calcAllRequirements(ANIMAL, { system: 'INRA2018' });
    const uflOverride = parseFloat((reqs.inra.lp.ufl_day * 0.90).toFixed(2));

    const result = await optimizeRation({
      animal: ANIMAL,
      feeds: FEEDS_INRA,
      system: 'INRA2018',
      composition: {
        ufl_day: { min: uflOverride },
      },
    });
    expect(result.feasible).toBe(true);
  });
});

// ─── T-05: composition.pdi_g.min → pdie_g + pdin_g kuplajı ────────────────

describe('T-05: PDI override → hem PDIE hem PDIN alt sınırı olarak LP\'ye geçmeli', () => {
  it('composition.pdi_g.min ayarlanınca rasyon fizibel çözülmeli', async () => {
    const reqs = calcAllRequirements(ANIMAL, { system: 'INRA2018' });
    const pdiOverride = Math.round(reqs.inra.lp.pdie_g * 0.85);

    const result = await optimizeRation({
      animal: ANIMAL,
      feeds: FEEDS_INRA,
      system: 'INRA2018',
      composition: {
        pdi_g: { min: pdiOverride },
      },
    });
    expect(result.feasible).toBe(true);
  });
});

// ─── T-03/T-04: calcAllRequirements INRA/NASEM modu ayrımı ─────────────────

describe('T-03/T-04: calcAllRequirements INRA/NASEM modu ayrımı', () => {
  it('INRA2018: inra.lp tüm alanlar pozitif olmalı', () => {
    const reqs = calcAllRequirements(ANIMAL, { system: 'INRA2018' });
    expect(reqs.inra?.lp?.ufl_day).toBeGreaterThan(0);
    expect(reqs.inra?.lp?.pdie_g).toBeGreaterThan(0);
    expect(reqs.inra?.lp?.pdin_g).toBeGreaterThan(0);
    expect(reqs.inra?.lp?.uel_capacity).toBeGreaterThan(0);
  });

  it('NASEM2021: nel.total ve mp.total pozitif, inra da mevcut', () => {
    const reqs = calcAllRequirements(ANIMAL, { system: 'NASEM2021' });
    expect(reqs.nel.total).toBeGreaterThan(0);
    expect(reqs.mp.total).toBeGreaterThan(0);
    expect(reqs.inra).toBeDefined();
  });

  it('INRA 2018 seçiliyken hayvan profilinden UFL, PDI ve UEL gereksinimleri hesaplanıp hint/placeholder üretilmeli', () => {
    const reqs = calcAllRequirements(ANIMAL, { system: 'INRA2018' });
    expect(reqs.inra).toBeDefined();
    expect(reqs.inra.lp).toBeDefined();

    const inraLp = reqs.inra.lp;
    const inraUflHint = inraLp.ufl_day != null ? inraLp.ufl_day.toFixed(2) : '';
    const inraPdiHint = inraLp.pdie_g != null ? inraLp.pdie_g.toFixed(0) : '';
    const inraUelHint = inraLp.uel_capacity != null ? inraLp.uel_capacity.toFixed(2) : '';

    expect(Number(inraUflHint)).toBeGreaterThan(15);
    expect(Number(inraPdiHint)).toBeGreaterThan(1500);
    expect(Number(inraUelHint)).toBeGreaterThan(10);
  });
});

// ─── i18n: Yeni INRA anahtarlarının varlığı ────────────────────────────────

describe('i18n: Yeni INRA bilim sistemi anahtarları mevcut olmalı', () => {
  const REQUIRED_KEYS = [
    'system_selector_label',
    'system_nasem',
    'system_inra',
    'system_selector_hint',
    'inra_energy_protein',
    'ufl_label',
    'pdi_label',
    'uel_label',
    'ufl_info',
    'inra_override_note',
  ];

  it('tr.json ration bloğunda tüm INRA anahtarları bulunmalı', () => {
    for (const key of REQUIRED_KEYS) {
      expect(tr.ration[key], `tr.ration.${key} eksik`).toBeDefined();
      expect(typeof tr.ration[key]).toBe('string');
      expect(tr.ration[key].length).toBeGreaterThan(0);
    }
  });

  it('en.json ration bloğunda tüm INRA anahtarları bulunmalı', () => {
    for (const key of REQUIRED_KEYS) {
      expect(en.ration[key], `en.ration.${key} eksik`).toBeDefined();
      expect(typeof en.ration[key]).toBe('string');
      expect(en.ration[key].length).toBeGreaterThan(0);
    }
  });

  it('INRA seçenek metni INRA içermeli', () => {
    expect(tr.ration.system_inra).toContain('INRA');
    expect(en.ration.system_inra).toContain('INRA');
  });

  it('NASEM seçenek metni NASEM içermeli', () => {
    expect(tr.ration.system_nasem).toContain('NASEM');
    expect(en.ration.system_nasem).toContain('NASEM');
  });
  it('tr.json ufl_info uel_capacity teknik adı yerine Türkçe UEL doluluk kapasitesi içermeli', () => {
    expect(tr.ration.ufl_info).toContain('UEL doluluk kapasitesi');
    expect(tr.ration.ufl_info).not.toContain('UEL_capacity');
  });

  it('en.json ufl_info UEL_capacity yerine fill capacity içermeli', () => {
    expect(en.ration.ufl_info).toContain('fill capacity');
    expect(en.ration.ufl_info).not.toContain('UEL_capacity');
  });
});

// ─── T-08: Stale NASEM alanı INRA override olarak geçmemeli ───────────────

describe('T-08: Stale NASEM composition alanları INRA\'ya karışmamalı', () => {
  it('nel_mcal INRA modunda ufl_day olarak geçmemeli — rasyon fizibel çözülmeli', async () => {
    const result = await optimizeRation({
      animal: ANIMAL,
      feeds: FEEDS_INRA,
      system: 'INRA2018',
      composition: {
        nel_mcal: { min: 30 }, // NASEM alanı — INRA modunda ufl_day override'ı olmamalı
      },
    });
    expect(result.feasible).toBe(true);
  });
});

// ─── T-09: Rasyon Kurucu bilim sistemi seçici kaldırıldı — doğrudan Ayarlar baz alınır ──

function makeMockElement() {
  const el = {
    innerHTML: '',
    value: '',
    dataset: {},
    classList: { add: () => {}, remove: () => {} },
    addEventListener: () => {},
    querySelector: () => makeMockElement(),
    querySelectorAll: () => [],
  };
  return el;
}

describe('T-09: Rasyon Kurucu bilim sistemi seçici kaldırıldı — doğrudan Ayarlar baz alınır', () => {
  it('Rasyon Kurucu render edildiğinde #science-system-select bulunmamalı', async () => {
    const container = makeMockElement();
    const state = {
      animal: ANIMAL,
      selectedFeeds: ['corn_silage'],
    };
    await renderRationBuilder(container, state, { onOptimize: () => {} });

    // Rasyon kurucuda artık ek bir bilim sistemi seçim dropdown'u olmamalı
    expect(container.innerHTML).not.toContain('id="science-system-select"');
  });

  it('Ayarlar INRA 2018 iken Rasyon Kurucu UFL/PDI/UEL alanlarını göstermeli, NEL/MP gizlenmeli', async () => {
    const s = getSettings();
    saveSettings({ ...s, science: { ...s.science, system: 'INRA2018' } });

    const container = makeMockElement();
    const state = {
      animal: ANIMAL,
      selectedFeeds: ['corn_silage'],
    };
    await renderRationBuilder(container, state, { onOptimize: () => {} });

    expect(container.innerHTML).toContain('data-key="ufl_day"');
    expect(container.innerHTML).toContain('data-key="pdi_g"');
    expect(container.innerHTML).toContain('data-key="uel_cap"');
    expect(container.innerHTML).not.toContain('data-key="nel_mcal"');
    expect(container.innerHTML).not.toContain('data-key="mp_g"');
  });

  it('Ayarlar NASEM 2021 iken Rasyon Kurucu NEL/MP alanlarını göstermeli, UFL/PDI/UEL gizlenmeli', async () => {
    const s = getSettings();
    saveSettings({ ...s, science: { ...s.science, system: 'NASEM2021' } });

    const container = makeMockElement();
    const state = {
      animal: ANIMAL,
      selectedFeeds: ['corn_silage'],
    };
    await renderRationBuilder(container, state, { onOptimize: () => {} });

    expect(container.innerHTML).toContain('data-key="nel_mcal"');
    expect(container.innerHTML).toContain('data-key="mp_g"');
    expect(container.innerHTML).not.toContain('data-key="ufl_day"');
    expect(container.innerHTML).not.toContain('data-key="pdi_g"');
    expect(container.innerHTML).not.toContain('data-key="uel_cap"');
  });
});

