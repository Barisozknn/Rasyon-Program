import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSupabaseAdapter, PUSH_BATCH_SIZE, PULL_PAGE_SIZE } from '../src/data/sync/supabaseAdapter.js';
import {
  getDB,
  clearAllData,
  priceHistorySnapshot,
  priceHistoryGetAll,
  pruneOldTombstones,
  setActiveFarmId,
} from '../src/data/db.js';
import { escHtml } from '../src/ui/utils.js';
import { safeExcelText } from '../src/reports/excelExport.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, '..');
const REPO_ROOT = resolve(APP_ROOT, '..');

/** PostgREST 1.000 satır limitini ve .order()/.range() sayfalamasını taklit eden client. */
function createPaginatedFakeClient(serverMaxRows = 1000) {
  const tables = {};
  const upsertCalls = [];
  const rangeCalls = [];

  return {
    _tables: tables,
    _upsertCalls: upsertCalls,
    _rangeCalls: rangeCalls,
    from(table) {
      if (!tables[table]) tables[table] = new Map();
      const store = tables[table];
      let since = null;
      let orderAsc = true;
      let rangeStart = 0;
      let rangeEnd = serverMaxRows - 1;

      const builder = {
        upsert(rows) {
          upsertCalls.push({ table, count: rows.length });
          for (const r of rows) store.set(r.id, { ...r });
          return Promise.resolve({ error: null });
        },
        select() { return builder; },
        gt(_col, val) { since = val; return builder; },
        order(_col, opts) { orderAsc = opts?.ascending !== false; return builder; },
        range(from, to) {
          rangeStart = from;
          rangeEnd = Math.min(to, from + serverMaxRows - 1);
          rangeCalls.push({ table, from, to });
          return builder;
        },
        then(res, rej) {
          let rows = [...store.values()];
          if (since) rows = rows.filter(r => (r.updated_at || '') > since);
          rows.sort((a, b) => {
            const cmp = String(a.updated_at || '').localeCompare(String(b.updated_at || ''));
            return orderAsc ? cmp : -cmp;
          });
          const sliced = rows.slice(rangeStart, rangeEnd + 1);
          return Promise.resolve({ data: sliced, error: null }).then(res, rej);
        },
      };
      return builder;
    },
  };
}

describe('Güvenlik ve Ölçeklenebilirlik Sertleştirme Testleri', () => {
  describe('Supabase Adaptörü — 1.000+ Satır Sayfalama & Parçalı Upsert', () => {
    it('pullChanges 2.500 satırı 1.000’lik sayfalarla veri kaybı olmadan çeker', async () => {
      const client = createPaginatedFakeClient(1000);
      const adapter = createSupabaseAdapter(client, 'user-scale');

      // Doğrudan 2.500 satır yerleştir
      const total = 2500;
      const store = new Map();
      for (let i = 0; i < total; i++) {
        const ts = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
        store.set(`id-${i}`, {
          id: `id-${i}`,
          owner_id: 'user-scale',
          farm_id: 'farm-1',
          updated_at: ts,
          deleted_at: null,
          data: { id: `id-${i}`, price: 1000 + i, updatedAt: ts },
        });
      }
      client._tables['feed_price_history'] = store;

      const pulled = await adapter.pullChanges('feedPriceHistory', null);
      expect(pulled).toHaveLength(total);
      expect(client._rangeCalls).toEqual([
        { table: 'feed_price_history', from: 0, to: PULL_PAGE_SIZE - 1 },
        { table: 'feed_price_history', from: 1000, to: 1999 },
        { table: 'feed_price_history', from: 2000, to: 2999 },
      ]);
    });

    it('pushChanges 550 kaydı 200’lük parçalara bölerek upsert eder', async () => {
      const client = createPaginatedFakeClient(1000);
      const adapter = createSupabaseAdapter(client, 'user-batch');

      const records = Array.from({ length: 550 }, (_, i) => ({
        id: `rec-${i}`,
        price: 5000 + i,
        updatedAt: '2026-06-01T00:00:00.000Z',
        deletedAt: null,
      }));

      const res = await adapter.pushChanges('feedPriceHistory', records);
      expect(res).toEqual({ ok: true, count: 550 });
      expect(PUSH_BATCH_SIZE).toBe(200);
      expect(client._upsertCalls.map(c => c.count)).toEqual([200, 200, 150]);
      expect(client._tables['feed_price_history'].size).toBe(550);
    });
  });

  describe('Depolama Optimizasyonu — Delta Fiyat Snapshot & Tombstone Temizliği', () => {
    beforeEach(async () => {
      setActiveFarmId(null);
      await clearAllData({ includeUserFeeds: true });
    });

    it('priceHistorySnapshot yalnızca ilk kayıtta ve fiyatı değişen yemlerde satır ekler', async () => {
      const feeds = [
        { id: 'f1', name: 'Mısır Silajı', pricePerTon: 4500 },
        { id: 'f2', name: 'Yonca', pricePerTon: 11000 },
        { id: 'f3', name: 'Saman', pricePerTon: 4000 },
      ];

      // 1. Snapshot: 3 yem de yeni → 3 satır kaydedilir
      const r1 = await priceHistorySnapshot(feeds, 'ic_anadolu', 'İlk');
      expect(r1).toEqual({ saved: 3, skipped: 0 });
      expect((await priceHistoryGetAll()).length).toBe(3);

      // 2. Snapshot: fiyatlar değişmedi → 0 satır kaydedilir, 3 atlanır
      const r2 = await priceHistorySnapshot(feeds, 'ic_anadolu', 'Aynı');
      expect(r2).toEqual({ saved: 0, skipped: 3 });
      expect((await priceHistoryGetAll()).length).toBe(3);

      // 3. Snapshot: yalnızca f2 değişti → yalnız 1 satır eklenir
      const updated = [
        { id: 'f1', name: 'Mısır Silajı', pricePerTon: 4500 },
        { id: 'f2', name: 'Yonca', pricePerTon: 12500 },
        { id: 'f3', name: 'Saman', pricePerTon: 4000 },
      ];
      const r3 = await priceHistorySnapshot(updated, 'ic_anadolu', 'Zam');
      expect(r3).toEqual({ saved: 1, skipped: 2 });
      expect((await priceHistoryGetAll()).length).toBe(4);
    });

    it('pruneOldTombstones yalnız 90+ günlük ve senkronize olmuş (_dirty:false) silinmiş kayıtları temizler', async () => {
      const db = await getDB();
      const oldIso = new Date(Date.now() - 120 * 86400 * 1000).toISOString();
      const recentIso = new Date(Date.now() - 5 * 86400 * 1000).toISOString();

      await db.put('rations', { id: 'old-synced', name: 'Eski Silinmiş', deletedAt: oldIso, updatedAt: oldIso, _dirty: false });
      await db.put('rations', { id: 'old-dirty', name: 'Henüz Buluta Gitmemiş', deletedAt: oldIso, updatedAt: oldIso, _dirty: true });
      await db.put('rations', { id: 'recent-deleted', name: 'Yeni Silinmiş', deletedAt: recentIso, updatedAt: recentIso, _dirty: false });
      await db.put('rations', { id: 'live-rec', name: 'Canlı Rasyon', deletedAt: null, updatedAt: recentIso, _dirty: false });

      const { pruned } = await pruneOldTombstones(90);
      expect(pruned).toBe(1);

      expect(await db.get('rations', 'old-synced')).toBeUndefined();
      expect(await db.get('rations', 'old-dirty')).toBeDefined();
      expect(await db.get('rations', 'recent-deleted')).toBeDefined();
      expect(await db.get('rations', 'live-rec')).toBeDefined();
    });
  });

  describe('XSS & Excel Formül Enjeksiyonu Koruması', () => {
    it('escHtml tek tırnak dahil tüm tehlikeli HTML karakterlerini kaçışlar', () => {
      expect(escHtml(`<img src=x onerror="alert('1')">`)).toBe(
        '&lt;img src=x onerror=&quot;alert(&#039;1&#039;)&quot;&gt;'
      );
    });

    it('safeExcelText formül başlatıcı karakterleri etkisizleştirir ve normal değerleri korur', () => {
      expect(safeExcelText('=CMD|"/C calc"!A0')).toBe(`'=CMD|"/C calc"!A0`);
      expect(safeExcelText('+1+2')).toBe(`'+1+2`);
      expect(safeExcelText('@SUM(A1:A10)')).toBe(`'@SUM(A1:A10)`);
      expect(safeExcelText('-2+3')).toBe(`'-2+3`);
      expect(safeExcelText('-')).toBe('-');
      expect(safeExcelText('—')).toBe('—');
      expect(safeExcelText('Mısır Silajı %35 KM')).toBe('Mısır Silajı %35 KM');
    });
  });

  describe('Statik Kod & Yapılandırma Güvenlik Kontrolleri', () => {
    it('ask-ai Edge Function HMAC devam doğrulaması, araç beyaz listesi, boyut/hız sınırı ve dar CORS içerir', () => {
      const fnSrc = readFileSync(resolve(APP_ROOT, 'supabase/functions/ask-ai/index.ts'), 'utf8');
      expect(fnSrc).toContain('verifyContinuationToken');
      expect(fnSrc).toContain('createContinuationToken');
      expect(fnSrc).toContain('ALLOWED_TOOL_NAMES');
      expect(fnSrc).toContain('MAX_BODY_BYTES');
      expect(fnSrc).toContain('isRateLimited');
      expect(fnSrc).toContain('consume_daily_ai_quota');
      expect(fnSrc).not.toContain('"Access-Control-Allow-Origin": "*"');
      expect(fnSrc).toContain('https://rasyometri.com');
    });

    it('schema.sql delete_user search_path/REVOKE, consume_daily_ai_quota ve prune_old_tombstones içerir', () => {
      const sql = readFileSync(resolve(APP_ROOT, 'supabase/schema.sql'), 'utf8');
      expect(sql).toContain('set search_path = public, auth');
      expect(sql).toContain('revoke all on function public.delete_user() from public, anon');
      expect(sql).toContain('grant execute on function public.delete_user() to authenticated');
      expect(sql).toContain('create or replace function public.consume_daily_ai_quota');
      expect(sql).toContain('create or replace function public.prune_old_tombstones');
    });

    it('vercel.json CSP, HSTS, X-Frame-Options, X-Content-Type-Options ve Referrer-Policy içerir', () => {
      const cfg = JSON.parse(readFileSync(resolve(APP_ROOT, 'vercel.json'), 'utf8'));
      const globalHeaders = cfg.headers.find(h => h.source === '/(.*)')?.headers || [];
      const keys = globalHeaders.map(h => h.key);
      expect(keys).toContain('Strict-Transport-Security');
      expect(keys).toContain('X-Content-Type-Options');
      expect(keys).toContain('X-Frame-Options');
      expect(keys).toContain('Referrer-Policy');
      expect(keys).toContain('Permissions-Policy');
      expect(keys).toContain('Content-Security-Policy');
      const csp = globalHeaders.find(h => h.key === 'Content-Security-Policy').value;
      expect(csp).toContain('https://*.supabase.co');
      expect(csp).toContain('https://api.open-meteo.com');
      expect(csp).toContain('https://api.bigdatacloud.net');
      expect(csp).toContain('https://cdn.jsdelivr.net');
    });

    it('aiAssistantPanel.js sohbet başlığını escHtml ile kaçışlar ve README.md VITE_AI_API_KEY önermez', () => {
      const aiUi = readFileSync(resolve(APP_ROOT, 'src/ui/components/aiAssistantPanel.js'), 'utf8');
      expect(aiUi).toContain('escHtml(title)');
      const readme = readFileSync(resolve(REPO_ROOT, 'README.md'), 'utf8');
      expect(readme).not.toContain('VITE_AI_API_KEY');
    });
  });
});
