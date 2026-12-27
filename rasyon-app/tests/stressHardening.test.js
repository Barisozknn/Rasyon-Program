/**
 * Aşama 2–5 — AI Payload Limitleri, IndexedDB/Senkron Ölçekleme, PDF/OTA/Çekirdek Hijyen
 * ve PWA/OTA Paket Optimizasyonu Regresyon Testleri
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDBFactory } from 'fake-indexeddb';

import {
  _resetDB,
  getDB,
  setActiveFarmId,
  farmAdd,
  farmDeleteCascade,
  animalProfileAdd,
  herdGroupAdd,
  rationAdd,
  saveAiChat,
  getAiChats,
  pruneOldTombstones,
  feedBulkPut,
  feedGetById,
  getDirtyRecords,
  observationGetByProfile,
  observationDeleteByProfile,
} from '../src/data/db.js';
import { SYNCABLE_STORES, syncAll, resetSyncState } from '../src/data/sync/syncEngine.js';
import { createMockAdapter } from '../src/data/sync/mockAdapter.js';
import { handleToolCall } from '../src/core/toolHandler.js';
import { serializeToolResult, MAX_TOOL_RESULT_CHARS } from '../src/core/aiService.js';
import { buildContextData, buildBoundedSystemPrompt } from '../src/ui/components/aiAssistantPanel.js';
import { parseOtaManifest } from '../src/services/nativeOtaUpdater.js';
import { loadTurkishFont, _resetFontCache } from '../src/reports/fontLoader.js';
import { validateImportedFeed } from '../src/data/feedImporter.js';
import { calcAllRequirements } from '../src/core/animalRequirements.js';
import { simulateRumenPH24h } from '../src/core/rumenDynamics.js';
import { deepMerge } from '../src/data/settings.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, '..');

function hasNonFinite(obj, depth = 0) {
  if (depth > 8) return false;
  if (typeof obj === 'number') return !Number.isFinite(obj);
  if (Array.isArray(obj)) return obj.some(v => hasNonFinite(v, depth + 1));
  if (obj && typeof obj === 'object') return Object.values(obj).some(v => hasNonFinite(v, depth + 1));
  return false;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDB();
  setActiveFarmId(null);
  resetSyncState();
});

describe('Aşama 2 — AI Asistan Boyut Limitleri (16 KB / 64 KB Koruması)', () => {
  it('300 rasyon, 100 profil, 30 grup ve 500 gözlemde bağlam ve araç çıktıları 16.000 karakter altında kalır', async () => {
    const farm = await farmAdd({ name: 'Büyük İşletme Çiftliği' });
    setActiveFarmId(farm.id);

    const db = await getDB();
    const nowMs = Date.now();

    // 100 profil toplu ekle
    const profTx = db.transaction('animalProfiles', 'readwrite');
    const profileIds = [];
    for (let i = 0; i < 100; i++) {
      const id = `prof-${i}`;
      profileIds.push(id);
      const ts = new Date(nowMs - i * 60_000).toISOString();
      profTx.store.put({ id, farmId: farm.id, name: `Hayvan Profili #${i + 1}`, breed: 'Holstein', updatedAt: ts, _createdAt: ts, deletedAt: null });
    }
    await profTx.done;

    // 30 grup toplu ekle
    const grpTx = db.transaction('herdGroups', 'readwrite');
    for (let i = 0; i < 30; i++) {
      const ts = new Date(nowMs - i * 60_000).toISOString();
      grpTx.store.put({ id: `grp-${i}`, farmId: farm.id, name: `Sürü Grubu #${i + 1}`, headCount: 40, updatedAt: ts, deletedAt: null });
    }
    await grpTx.done;

    // 300 rasyon toplu ekle
    const ratTx = db.transaction('rations', 'readwrite');
    for (let i = 0; i < 300; i++) {
      const ts = new Date(nowMs - i * 60_000).toISOString();
      ratTx.store.put({
        id: `rat-${i}`,
        farmId: farm.id,
        name: `Yüksek Verimli Laktasyon Rasyonu #${i + 1}`,
        createdAt: ts,
        updatedAt: ts,
        deletedAt: null,
        result: { statusName: 'optimal', totalCost: 145.5 },
      });
    }
    await ratTx.done;

    // 500 gözlem tek profile ekle
    const obsTx = db.transaction('fieldObservations', 'readwrite');
    for (let i = 0; i < 500; i++) {
      const ts = new Date(nowMs - i * 3600_000).toISOString();
      obsTx.store.put({
        id: `obs-${i}`,
        farmId: farm.id,
        profileId: profileIds[0],
        date: ts,
        milkYield: 36.2,
        bcs: 3.1,
        notes: 'A'.repeat(300),
        updatedAt: ts,
        deletedAt: null,
      });
    }
    await obsTx.done;

    // buildContextData + buildBoundedSystemPrompt
    const ctx = await buildContextData();
    expect(ctx.truncated).toBe(true);
    expect(ctx.fihrist.rations.length).toBeLessThanOrEqual(30);
    expect(ctx.fihrist.profiles.length).toBeLessThanOrEqual(30);
    expect(ctx.fihrist.groups.length).toBeLessThanOrEqual(20);
    const prompt = buildBoundedSystemPrompt('SİSTEM:\n{{data}}', ctx);
    expect(prompt.length).toBeLessThanOrEqual(14_000);

    // Tool çıktıları 16.000 karakter altında + Array sözleşmesi korunur
    const rationsOut = await handleToolCall('list_saved_rations', {});
    expect(Array.isArray(rationsOut)).toBe(true);
    expect(rationsOut.length).toBeLessThanOrEqual(30);
    expect(JSON.stringify(rationsOut).length).toBeLessThan(16_000);

    const obsOut = await handleToolCall('get_all_profile_observations', { profile_id: profileIds[0] });
    expect(Array.isArray(obsOut)).toBe(true);
    expect(obsOut.length).toBeLessThanOrEqual(25);
    expect(JSON.stringify(obsOut).length).toBeLessThan(16_000);
    expect(obsOut[0].notes.length).toBeLessThanOrEqual(200);

    const profOut = await handleToolCall('list_animal_profiles', {});
    expect(Array.isArray(profOut)).toBe(true);
    expect(profOut.length).toBeLessThanOrEqual(40);
    expect(JSON.stringify(profOut).length).toBeLessThan(16_000);
  });

  it('serializeToolResult devasa dizi ve nesneleri geçerli JSON olarak <= 14.000 karaktere kırpar', () => {
    const hugeArr = Array.from({ length: 1000 }, (_, i) => ({ id: i, text: 'X'.repeat(200) }));
    const serArr = serializeToolResult(hugeArr);
    expect(serArr.length).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS);
    const parsedArr = JSON.parse(serArr);
    expect(parsedArr.truncated).toBe(true);
    expect(parsedArr.totalCount).toBe(1000);

    const hugeObj = { big: 'Y'.repeat(50_000) };
    const serObj = serializeToolResult(hugeObj);
    expect(serObj.length).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS);
    expect(JSON.parse(serObj).truncated).toBe(true);
  });
});

describe('Aşama 3 — IndexedDB Toplu İşlemler, aiChats Senkronu & Yedekleme', () => {
  it('farmDeleteCascade 500 alt kaydı toplu transaction ile siler ve diğer çiftliğe dokunmaz', async () => {
    const f1 = await farmAdd({ name: 'Silinecek Çiftlik' });
    const f2 = await farmAdd({ name: 'Korunacak Çiftlik' });
    const db = await getDB();
    const ts = new Date().toISOString();

    const tx = db.transaction('fieldObservations', 'readwrite');
    for (let i = 0; i < 500; i++) {
      tx.store.put({ id: `f1-obs-${i}`, farmId: f1.id, profileId: 'p1', date: ts, updatedAt: ts, deletedAt: null, _dirty: false });
    }
    tx.store.put({ id: 'f2-keep', farmId: f2.id, profileId: 'p2', date: ts, updatedAt: ts, deletedAt: null, _dirty: false });
    await tx.done;

    const deleted = await farmDeleteCascade(f1.id);
    expect(deleted).toBe(500);
    expect((await db.get('fieldObservations', 'f1-obs-0')).deletedAt).toBeTruthy();
    expect((await db.get('fieldObservations', 'f2-keep')).deletedAt).toBeNull();
    expect((await db.get('farms', f1.id)).deletedAt).toBeTruthy();
  });

  it('observationDeleteByProfile tek transaction ile tüm profil gözlemlerini tombstone yapar', async () => {
    const db = await getDB();
    const ts = new Date().toISOString();
    const tx = db.transaction('fieldObservations', 'readwrite');
    for (let i = 0; i < 50; i++) {
      tx.store.put({ id: `pobs-${i}`, profileId: 'prof-del', date: ts, updatedAt: ts, deletedAt: null });
    }
    await tx.done;

    await observationDeleteByProfile('prof-del');
    expect(await observationGetByProfile('prof-del')).toHaveLength(0);
  });

  it('pruneOldTombstones 500 eski senkronlu tombstone kaydını toplu siler', async () => {
    const db = await getDB();
    const oldIso = new Date(Date.now() - 120 * 86400_000).toISOString();
    const tx = db.transaction('fieldObservations', 'readwrite');
    for (let i = 0; i < 500; i++) {
      tx.store.put({ id: `old-${i}`, deletedAt: oldIso, updatedAt: oldIso, _dirty: false });
    }
    tx.store.put({ id: 'keep-dirty', deletedAt: oldIso, updatedAt: oldIso, _dirty: true });
    await tx.done;

    const { pruned } = await pruneOldTombstones(90);
    expect(pruned).toBe(500);
    expect(await db.get('fieldObservations', 'keep-dirty')).toBeDefined();
  });

  it('aiChats SYNCABLE_STORES içindedir ve syncAll ile çift yönlü senkronlanır', async () => {
    expect(SYNCABLE_STORES).toContain('aiChats');
    const adapter = createMockAdapter({
      seed: {
        aiChats: [{ id: 'remote-chat-1', title: 'Uzak Sohbet', messages: [{ role: 'user', content: 'Merhaba' }], updatedAt: '2099-01-01T00:00:00.000Z', deletedAt: null }],
      },
    });
    await saveAiChat({ id: 'local-chat-1', title: 'Yerel Sohbet', messages: [{ role: 'user', content: 'Selam' }] });

    const res = await syncAll(adapter);
    expect(res.ok).toBe(true);
    expect(adapter.snapshot('aiChats').map(c => c.id)).toContain('local-chat-1');
    const allLocal = await getAiChats();
    expect(allLocal.map(c => c.id)).toContain('remote-chat-1');
  });

  it('feedBulkPut markUserFeedsDirty:true yalnız kullanıcı yemlerini dirty işaretler', async () => {
    await feedBulkPut([
      { id: 'nrc_corn_silage_std', name: 'Mısır Silajı', category: 'roughage', dm: 33, pricePerTon: 4500 },
      { id: 'user_ozel_yem', name: 'Özel Yem', category: 'roughage', dm: 85, source: 'user', pricePerTon: 7000 },
    ], { markUserFeedsDirty: true });

    const seedRec = await feedGetById('nrc_corn_silage_std');
    const userRec = await feedGetById('user_ozel_yem');
    expect(seedRec._dirty).toBeUndefined();
    expect(userRec._dirty).toBe(true);
    expect((await getDirtyRecords('userFeeds')).map(f => f.id)).toContain('user_ozel_yem');
  });
});

describe('Aşama 4 — PDF/OTA Timeout & Host, Çekirdek NaN Koruması ve Hijyen', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    _resetFontCache();
  });

  it('loadTurkishFont ilk ağ hatasını kalıcı önbelleklemez; bağlantı dönünce fontu yükler', async () => {
    _resetFontCache();
    let attempt = 0;
    globalThis.fetch = async () => {
      attempt++;
      if (attempt === 1) throw new Error('offline');
      return {
        ok: true,
        arrayBuffer: async () => new Uint8Array([65, 66, 67]).buffer,
      };
    };

    const first = await loadTurkishFont();
    expect(first).toBe(''); // çevrimdışı fallback
    const second = await loadTurkishFont();
    expect(second).toBe('QUJD'); // bağlantı gelince başarıyla yüklendi
    expect(attempt).toBe(2);
  });

  it('parseOtaManifest güvenilmeyen apkDownloadUrl hostunu reddeder, GitHub/rasyometri hostlarını kabul eder', () => {
    const sha = 'a'.repeat(64);
    const bad = parseOtaManifest({
      version: '1.0.1',
      url: 'https://rasyometri.com/ota/bundle.zip',
      sha256: sha,
      apkDownloadUrl: 'https://evil-phish.example/fake.apk',
    });
    expect(bad).not.toBeNull();
    expect(bad.apkDownloadUrl).toBeUndefined();

    const goodGh = parseOtaManifest({
      version: '1.0.1',
      url: 'https://rasyometri.com/ota/bundle.zip',
      sha256: sha,
      apkDownloadUrl: 'https://github.com/Barisozknn/Rasyon-Program/releases/latest/download/RasyoMetri.apk',
    });
    expect(goodGh.apkDownloadUrl).toContain('github.com/Barisozknn/');
  });

  it('feedImporter vitamin/premiks yüksek fiyatlarını (1.234.100 ₺/ton) kabul eder', () => {
    const v = validateImportedFeed({ name: 'Vitamin B12', category: 'mineral', dm: 98, pricePerTon: 1234100 });
    expect(v.ok).toBe(true);
  });

  it('calcAllRequirements ve simulateRumenPH24h bozuk/negatif/NaN girdilerde NaN üretmez', () => {
    const badAnimals = [
      {},
      { bw: -500, milkYield: -30, milkFat: -3, milkProtein: -2, parity: -1, dim: -10, bcs: -2, lactationStage: 'early' },
      { bw: NaN, milkYield: NaN, milkFat: NaN, milkProtein: NaN, parity: NaN, dim: NaN, bcs: NaN, lactationStage: 'mid' },
    ];
    for (const a of badAnimals) {
      for (const sys of ['NRC2001', 'NASEM2021', 'INRA2018']) {
        const res = calcAllRequirements(a, { system: sys });
        expect(hasNonFinite(res)).toBe(false);
      }
    }

    const rumen = simulateRumenPH24h({ nfcPct: -10, peNDFPct: -5, starchPct: NaN, sugarPct: Infinity, forageRatio: 200, fatPct: -1 });
    expect(hasNonFinite(rumen)).toBe(false);
  });

  it('deepMerge __proto__, constructor ve prototype anahtarlarını yok sayar', () => {
    const evil = JSON.parse('{"__proto__":{"pwned":true},"constructor":{"prototype":{"pwned2":true}},"theme":"dark"}');
    const out = deepMerge({ theme: 'light' }, evil);
    expect(out.theme).toBe('dark');
    expect(({}).pwned).toBeUndefined();
    expect(({}).pwned2).toBeUndefined();
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(out, 'constructor')).toBe(false);
  });
});

describe('Aşama 5 — Paket, OTA Font Temizliği ve Yapısal Kontroller', () => {
  it('vite.config.js ve generate-ota-bundle.mjs eski tabler-icons .ttf/.woff/.eot fontlarını hariç tutar', () => {
    const viteSrc = readFileSync(resolve(APP_ROOT, 'vite.config.js'), 'utf8');
    expect(viteSrc).toContain('**/tabler-icons-*.ttf');
    expect(viteSrc).toContain('**/tabler-icons-*.woff');
    const otaSrc = readFileSync(resolve(APP_ROOT, 'scripts/generate-ota-bundle.mjs'), 'utf8');
    expect(otaSrc).toContain('tabler-icons-');
  });

  it('app.js feedLibrary*.json dosyalarını statik yerine dinamik import ile yükler', () => {
    const appSrc = readFileSync(resolve(APP_ROOT, 'src/ui/app.js'), 'utf8');
    expect(appSrc).not.toMatch(/^import\s+feedLibraryJSON\s+from/m);
    expect(appSrc).toContain("import('../data/feedLibrary.json')");
  });

  it('settingsPanel.js kompakt JSON yedek ve 50 MB geri yükleme limiti kullanır', () => {
    const spSrc = readFileSync(resolve(APP_ROOT, 'src/ui/components/settingsPanel.js'), 'utf8');
    expect(spSrc).toContain('JSON.stringify(data)');
    expect(spSrc).toContain('50 * 1024 * 1024');
  });

  it('ask-ai Edge Function burstHits bellek temizleme eşiği içerir', () => {
    const fnSrc = readFileSync(resolve(APP_ROOT, 'supabase/functions/ask-ai/index.ts'), 'utf8');
    expect(fnSrc).toContain('BURST_MAP_PRUNE_THRESHOLD');
  });
});
