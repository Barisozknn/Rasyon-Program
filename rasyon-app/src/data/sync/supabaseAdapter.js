/**
 * Supabase Senkron Adaptörü (FAZ 16.10 — Aşama 1 + Ölçeklenme Sertleştirmesi).
 *
 * `SyncAdapter` arayüzünü Supabase (Postgres) ile uygular. syncEngine ile
 * birlikte çalışır. Kayıt ↔ satır eşlemesi:
 *   satır: { id, owner_id, farm_id, updated_at, deleted_at, data(jsonb) }
 *   data  = kaydın TAMAMI (id/updatedAt/deletedAt/farmId dahil; _dirty hariç)
 *
 * Ölçeklenme Güvenceleri:
 *   - pushChanges: Büyük paketleri PUSH_BATCH_SIZE (200) satırlık parçalarla upsert eder.
 *   - pullChanges: Supabase PostgREST 1.000 satır varsayılan tavanını aşmak için
 *     `.order('updated_at').range(offset, offset + PULL_PAGE_SIZE - 1)` ile sayfalar.
 *
 * LWW tutarlılığı: hem `updated_at` sütunu hem data.updatedAt istemcinin ISO
 * zaman damgasıdır (`toISOString`) → pull filtresi (.gt) ve yerel karşılaştırma
 * aynı zaman uzayında çalışır.
 */

export const PUSH_BATCH_SIZE = 200;
export const PULL_PAGE_SIZE = 1000;
export const PULL_MAX_PAGES = 50; // En fazla 50.000 satır / tek senkron (güvenlik tavanı)

/** IndexedDB store → Supabase tablo adı. */
export const TABLE_MAP = {
  userSettings: 'user_settings', // FAZ 16.11: kullanıcı ayarları
  animalProfiles: 'animal_profiles',
  rations: 'rations',
  herdGroups: 'herd_groups',
  feedPriceHistory: 'feed_price_history',
  fieldObservations: 'field_observations',
  farms: 'farms',
  userFeeds: 'user_feeds',   // FAZ 16.11 — advisor-global kullanıcı yemleri
  aiChats: 'ai_chats',       // FAZ 4 — AI Sohbet Geçmişi
};

/** Sahip-kapsamlı (farm_id taşımayan) store'lar: çiftlikler + kullanıcı yemleri + ayarlar. */
const OWNER_SCOPED = new Set(['farms', 'userFeeds', 'userSettings']);

/** Yerel-yalnız alanları (_dirty) temizleyip data payload'u üretir. */
function toData(rec) {
  const { _dirty, ...rest } = rec;
  return rest;
}

function mapRowToRecord(row) {
  return {
    ...(row.data || {}),
    id: row.id,
    farmId: row.farm_id ?? row.data?.farmId ?? null,
    // LWW için istemci ISO'su (data) önceliklidir; yoksa sütuna düşer
    updatedAt: row.data?.updatedAt || row.updated_at,
    deletedAt: row.deleted_at ?? row.data?.deletedAt ?? null,
  };
}

/**
 * Supabase adaptörü oluştur.
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {string} userId — giriş yapan kullanıcının id'si (owner_id)
 * @param {{ pushBatchSize?: number, pullPageSize?: number }} [opts]
 * @returns {{pushChanges, pullChanges}}
 */
export function createSupabaseAdapter(client, userId, opts = {}) {
  const batchSize = Math.max(1, Number(opts.pushBatchSize) || PUSH_BATCH_SIZE);
  const pageSize = Math.max(1, Number(opts.pullPageSize) || PULL_PAGE_SIZE);

  return {
    async pushChanges(storeName, records) {
      const table = TABLE_MAP[storeName];
      if (!table || !records || records.length === 0) return { ok: true, count: 0 };

      const ownerScoped = OWNER_SCOPED.has(storeName);
      const rows = records.map((r) => {
        const row = {
          // userSettings: id sütunu uuid → 'singleton' yerine userId kullan (her kullanıcı 1 satır)
          id: storeName === 'userSettings' ? userId : r.id,
          owner_id: userId,
          updated_at: r.updatedAt || new Date().toISOString(),
          deleted_at: r.deletedAt ?? null,
          data: toData(r),
        };
        if (!ownerScoped) row.farm_id = r.farmId ?? null;
        return row;
      });

      let pushedCount = 0;
      for (let i = 0; i < rows.length; i += batchSize) {
        const chunk = rows.slice(i, i + batchSize);
        const { error } = await client.from(table).upsert(chunk, { onConflict: 'id' });
        if (error) {
          return { ok: false, error: error.message, count: pushedCount };
        }
        pushedCount += chunk.length;
      }

      return { ok: true, count: pushedCount };
    },

    async pullChanges(storeName, since) {
      const table = TABLE_MAP[storeName];
      if (!table) return [];

      // Sayfalama desteği kontrolü (gerçek Supabase client .range() sunar;
      // basit birim test stub'ları sunmayabilir — geriye dönük tam uyumluluk).
      const probe = client.from(table).select('*');
      if (typeof probe.range !== 'function') {
        const query = since ? probe.gt('updated_at', since) : probe;
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        return (data || []).map(mapRowToRecord);
      }

      const allRows = [];
      for (let page = 0; page < PULL_MAX_PAGES; page++) {
        let query = client.from(table).select('*');
        if (since) query = query.gt('updated_at', since);
        if (typeof query.order === 'function') {
          query = query.order('updated_at', { ascending: true });
        }
        const from = page * pageSize;
        const to = from + pageSize - 1;
        const { data, error } = await query.range(from, to);
        if (error) throw new Error(error.message);

        const rows = data || [];
        allRows.push(...rows);
        if (rows.length < pageSize) break; // Son sayfa
      }

      return allRows.map(mapRowToRecord);
    },
  };
}
