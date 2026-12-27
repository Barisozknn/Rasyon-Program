/**
 * Aşama 1 — Çözücü, Web Worker & MILP Sertleştirme Regresyon Testleri
 *
 * Doğrulanan düzeltmeler:
 *  1. Yinelenen / sanitize-çakışan yem ID'leri (user-yem-1 / user_yem_1, çayır / şayır)
 *     GLPK WASM Aborted() çökmesine yol açmaz (optimizeRation & optimizeHerd).
 *  2. Bireysel ve kategori limitlerinde `max: 0` kesin olarak uygulanır; `null` / `''`
 *     serbest bırakılır.
 *  3. Negatif yem fiyatları hem amaç fonksiyonunda hem maliyet raporunda 0'a kırpılır.
 *  4. Ters sınırlar (`min > max`) GLPK'de `undef` yerine temiz infeasible üretir.
 *  5. Tarayıcı ortamında (`window` tanımlıyken) `optimizeViaWorker` ve `optimizeHerdViaWorker`
 *     gerçekten Web Worker kullanır; zaman aşımında worker sonlandırılır ve main thread kilitlenmez.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildRationLP, dedupeFeeds } from '../src/solver/lpBuilder.js';
import { solveLP, MILP_DEFAULT_TMLIM_SEC } from '../src/solver/glpkSolver.js';
import { optimizeRation } from '../src/solver/rationOptimizer.js';
import { optimizeHerd } from '../src/solver/herdOptimizer.js';
import {
  createSolverWorker,
  optimizeViaWorker,
  optimizeHerdViaWorker,
  resetSharedSolverWorker,
  _setSolverWorkerFactory,
} from '../src/solver/glpkWorker.js';

const FEEDS = [
  { id: 'corn_silage', name: 'Mısır Silajı', category: 'roughage',
    dm: 33, nel: 1.72, cp: 8.2, rup: 15, rdp: 85, ndf: 44, adf: 27, aNDF: 42, nfc: 36,
    fat: 3.3, ash: 4.3, ca: 0.24, p: 0.22, mg: 0.15, k: 1.05, na: 0.01, s: 0.11, cl: 0.09,
    pricePerTon: 2500 },
  { id: 'alfalfa_hay', name: 'Yonca Kuru Otu', category: 'roughage',
    dm: 89, nel: 1.30, cp: 18, rup: 20, rdp: 80, ndf: 42, adf: 32, aNDF: 39, nfc: 25,
    fat: 2, ash: 11, ca: 1.45, p: 0.30, mg: 0.32, k: 2.50, na: 0.10, s: 0.27, cl: 0.40,
    pricePerTon: 6000 },
  { id: 'corn_grain', name: 'Mısır Tane', category: 'grain',
    dm: 88, nel: 2.0, cp: 9, rup: 50, rdp: 50, ndf: 10, adf: 3, aNDF: 8, nfc: 74,
    fat: 4, ash: 1.4, ca: 0.02, p: 0.28, mg: 0.10, k: 0.38, na: 0.01, s: 0.10, cl: 0.05,
    pricePerTon: 9000 },
  { id: 'soybean_meal', name: 'Soya Küspesi', category: 'protein',
    dm: 89, nel: 1.99, cp: 48, rup: 35, rdp: 65, ndf: 10, adf: 5, aNDF: 8, nfc: 28,
    fat: 1.5, ash: 7, ca: 0.33, p: 0.70, mg: 0.30, k: 2.20, na: 0.02, s: 0.45, cl: 0.04,
    pricePerTon: 18000 },
  { id: 'sunflower_meal', name: 'Ayçiçeği Küspesi', category: 'protein',
    dm: 90, nel: 1.55, cp: 36, rup: 25, rdp: 75, ndf: 32, adf: 22, aNDF: 30, nfc: 18,
    fat: 2.0, ash: 6.5, ca: 0.40, p: 0.90, mg: 0.50, k: 1.40, na: 0.03, s: 0.35, cl: 0.15,
    pricePerTon: 10500 },
  { id: 'limestone', name: 'Kireçtaşı', category: 'mineral',
    dm: 99, nel: 0, cp: 0, ndf: 0, adf: 0, aNDF: 0, nfc: 0, fat: 0, ash: 100,
    ca: 38, p: 0, mg: 0.35, k: 0, na: 0, s: 0, cl: 0, pricePerTon: 3000 },
  { id: 'dcp', name: 'DCP', category: 'mineral',
    dm: 97, nel: 0, cp: 0, ndf: 0, adf: 0, aNDF: 0, nfc: 0, fat: 0, ash: 100,
    ca: 22, p: 18, mg: 0.6, k: 0, na: 0.10, s: 0.80, cl: 0, pricePerTon: 15000 },
  { id: 'salt', name: 'Tuz', category: 'mineral',
    dm: 99, nel: 0, cp: 0, ndf: 0, adf: 0, aNDF: 0, nfc: 0, fat: 0, ash: 100,
    ca: 0, p: 0, mg: 0, k: 0, na: 39, s: 0, cl: 60, pricePerTon: 2000 },
];

const COW = {
  lactationStage: 'early',
  bw: 650,
  parity: 2,
  dim: 75,
  milkYield: 35,
  milkFat: 3.6,
  milkProtein: 3.2,
  bcs: 3.0,
};

class FakeWorker {
  constructor({ onMessage } = {}) {
    this.listeners = { message: [], error: [], messageerror: [] };
    this.onMessage = onMessage;
    this.terminated = false;
  }
  addEventListener(type, fn) {
    if (this.listeners[type]) this.listeners[type].push(fn);
  }
  _emit(type, ev) {
    for (const fn of this.listeners[type] || []) fn(ev);
  }
  postMessage(msg) {
    if (this.terminated) throw new Error('Worker terminated');
    if (!this.onMessage) return;
    queueMicrotask(async () => {
      if (this.terminated) return;
      try {
        const reply = await this.onMessage(msg);
        if (this.terminated || reply === undefined) return;
        if (reply instanceof Error) {
          this._emit('error', { message: reply.message });
          return;
        }
        this._emit('message', { data: reply });
      } catch (err) {
        if (!this.terminated) this._emit('error', { message: err.message });
      }
    });
  }
  terminate() {
    this.terminated = true;
    this.listeners = { message: [], error: [], messageerror: [] };
  }
}

describe('Aşama 1.1 — Yinelenen ve Sanitize-Çakışan Yem ID Koruması', () => {
  it('dedupeFeeds aynı id ve null kayıtları eler, ilk kaydı korur', () => {
    const out = dedupeFeeds([null, FEEDS[0], { ...FEEDS[0], pricePerTon: 99999 }, undefined, FEEDS[1]]);
    expect(out).toHaveLength(2);
    expect(out[0].pricePerTon).toBe(FEEDS[0].pricePerTon);
  });

  it('duplicate feed ID optimizeRation içinde GLPK Aborted() yapmadan optimal çözer', async () => {
    const res = await optimizeRation({
      animal: COW,
      feeds: [FEEDS[0], FEEDS[0], ...FEEDS.slice(1)],
      system: 'NASEM2021',
    });
    expect(res.feasible).toBe(true);
    expect(res.items.length).toBeGreaterThan(0);
  });

  it('sanitize-çakışan ID (user-yem-1 vs user_yem_1) ve Türkçe ID (çayır vs şayır) çökmez', async () => {
    const collidingFeeds = [
      { ...FEEDS[0], id: 'user-yem-1' },
      { ...FEEDS[1], id: 'user_yem_1' },
      { ...FEEDS[2], id: 'çayır' },
      { ...FEEDS[3], id: 'şayır' },
      ...FEEDS.slice(4),
    ];
    const lp = buildRationLP({ feeds: collidingFeeds, dmi_kg: 22 });
    expect(new Set(lp._meta.varNames).size).toBe(collidingFeeds.length);

    const res = await optimizeRation({
      animal: COW,
      feeds: collidingFeeds,
      feedLimits: { 'user-yem-1': { max: 8 }, 'user_yem_1': { max: 8 } },
      system: 'NASEM2021',
    });
    expect(res.feasible).toBe(true);
  });

  it('optimizeHerd duplicate ve sanitize-çakışan feed ID ile çökmeden çözer', async () => {
    const res = await optimizeHerd({
      groups: [
        { id: 'g1', name: 'Erken', size: 25, profile: COW },
        { id: 'g2', name: 'Orta', size: 30, profile: { ...COW, milkYield: 28, lactationStage: 'mid' } },
      ],
      feeds: [FEEDS[0], FEEDS[0], { ...FEEDS[1], id: 'çayır' }, { ...FEEDS[2], id: 'şayır' }, ...FEEDS.slice(3)],
      system: 'NASEM2021',
    });
    expect(res.feasible).toBe(true);
    expect(res.groups).toHaveLength(2);
  });
});

describe('Aşama 1.2 — max: 0, Ters Sınırlar ve Negatif Fiyat Koruması', () => {
  it('bireysel feedLimits { max: 0 } yemi kesin olarak dışlar; { max: null } ve { max: "" } serbest bırakır', async () => {
    const base = await optimizeRation({ animal: COW, feeds: FEEDS, system: 'NASEM2021' });
    expect(base.feasible).toBe(true);
    const usedFeed = base.items.find(i => i.dmKg > 0.5);
    expect(usedFeed).toBeDefined();

    // max: 0 → kesin dışlama
    const excluded = await optimizeRation({
      animal: COW,
      feeds: FEEDS,
      feedLimits: { [usedFeed.id]: { max: 0 } },
      system: 'NASEM2021',
    });
    expect(excluded.items.find(i => i.id === usedFeed.id)?.dmKg ?? 0).toBe(0);

    // max: null / '' → serbest (dışlanmamalı)
    const unconstrained = await optimizeRation({
      animal: COW,
      feeds: FEEDS,
      feedLimits: { [usedFeed.id]: { min: null, max: null }, [FEEDS[0].id]: { min: '', max: '' } },
      system: 'NASEM2021',
    });
    expect(unconstrained.feasible).toBe(true);
    expect(unconstrained.items.find(i => i.id === usedFeed.id)?.dmKg ?? 0).toBeGreaterThan(0);
  });

  it('tüm yemlerde { max: 0 } verildiğinde çözüm feasible olamaz', async () => {
    const allZero = Object.fromEntries(FEEDS.map(f => [f.id, { max: 0 }]));
    const res = await optimizeRation({ animal: COW, feeds: FEEDS, feedLimits: allZero, system: 'NASEM2021' });
    expect(res.feasible).toBe(false);
  });

  it('groupLimits { protein: { max: 0 } } protein kategorisini tamamen dışlar', async () => {
    const lp = buildRationLP({
      feeds: FEEDS,
      dmi_kg: 22,
      groupLimits: { protein: { max: 0 } },
    });
    const grp = lp.subjectTo.find(c => c.name === 'group_protein');
    expect(grp).toBeDefined();
    expect(grp.bnds.ub).toBe(0);
  });

  it('ters sınır (lb > ub) GLPK içinde undef yerine no_feasible üretir', async () => {
    const lp = buildRationLP({
      feeds: FEEDS,
      dmi_kg: 22,
      feedLimits: { corn_silage: { min: 15, max: 5 } },
    });
    // presol: false yolunda ters GLP_DB artık LO/UP'a bölündüğü için temiz no_feasible döner
    const sol = await solveLP(lp, { presol: false });
    expect(sol.optimal).toBe(false);
    expect(sol.statusName).toBe('no_feasible');

    const res = await optimizeRation({
      animal: COW,
      feeds: FEEDS,
      feedLimits: { corn_silage: { min: 15, max: 5 } },
      system: 'NASEM2021',
    });
    expect(res.feasible).toBe(false);
    expect(res.statusName).toBe('no_feasible');
  });

  it('negatif yem fiyatı amaç fonksiyonunda ve toplam maliyette 0\'a kırpılır', async () => {
    const negFeeds = FEEDS.map((f, i) => (i === 0 ? { ...f, pricePerTon: -5000 } : f));
    const res = await optimizeRation({ animal: COW, feeds: negFeeds, system: 'NASEM2021' });
    expect(res.totalCost).toBeGreaterThanOrEqual(0);
    for (const it of res.items) {
      expect(it.costPerDay).toBeGreaterThanOrEqual(0);
    }

    const herdRes = await optimizeHerd({
      groups: [{ id: 'g1', name: 'G1', size: 10, profile: COW }],
      feeds: negFeeds,
      system: 'NASEM2021',
    });
    expect(herdRes.totalCost).toBeGreaterThanOrEqual(0);
  });

  it('MILP_DEFAULT_TMLIM_SEC pozitif bir zaman sınırı tanımlar', () => {
    expect(MILP_DEFAULT_TMLIM_SEC).toBeGreaterThan(0);
  });
});

describe('Aşama 1.3 — Tarayıcı Web Worker Aktivasyonu, Timeout ve optimizeHerdViaWorker', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    resetSharedSolverWorker();
    _setSolverWorkerFactory(null);
  });

  afterEach(() => {
    resetSharedSolverWorker();
    _setSolverWorkerFactory(null);
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it('tarayıcı ortamında (window tanımlı) optimizeViaWorker main thread bypass etmez, Worker kullanır', async () => {
    globalThis.window = {}; // tarayıcı ortamı simülasyonu
    let workerCalls = 0;
    _setSolverWorkerFactory(() => createSolverWorker({
      worker: new FakeWorker({
        onMessage: (msg) => {
          workerCalls++;
          return { id: msg.id, ok: true, result: { feasible: true, fromWorker: true, type: msg.type } };
        },
      }),
    }));

    const res = await optimizeViaWorker({ animal: COW, feeds: FEEDS });
    expect(workerCalls).toBe(1);
    expect(res.fromWorker).toBe(true);
    expect(res.type).toBe('optimize');
  });

  it('optimizeHerdViaWorker tarayıcı ortamında optimizeHerd mesajını Worker üzerinden çalıştırır', async () => {
    globalThis.window = {};
    let receivedType = null;
    _setSolverWorkerFactory(() => createSolverWorker({
      worker: new FakeWorker({
        onMessage: (msg) => {
          receivedType = msg.type;
          return { id: msg.id, ok: true, result: { feasible: true, groups: [], totalCost: 123 } };
        },
      }),
    }));

    const res = await optimizeHerdViaWorker({
      groups: [{ id: 'g1', name: 'G1', size: 10, profile: COW }],
      feeds: FEEDS,
    });
    expect(receivedType).toBe('optimizeHerd');
    expect(res.feasible).toBe(true);
    expect(res.totalCost).toBe(123);
  });

  it('Worker zaman aşımında sonlandırılır ve main thread\'i kilitlemeden isTimeout hatası fırlatır', async () => {
    globalThis.window = {};
    let createdWorker = null;
    _setSolverWorkerFactory(() => {
      createdWorker = new FakeWorker({ onMessage: () => undefined }); // asla yanıt dönmez
      return createSolverWorker({ worker: createdWorker, timeoutMs: 40 });
    });

    await expect(optimizeViaWorker({ animal: COW, feeds: FEEDS }))
      .rejects.toMatchObject({ isTimeout: true });
    expect(createdWorker.terminated).toBe(true);
  });
});
