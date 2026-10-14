import { getSettings, saveSettings, clearSettingsDirty, applyRemoteSettings } from '../src/data/settings.js';
import { getDirtyRecords, markRecordsSynced, applyRemoteRecord, applyRemoteRecordsBatch } from '../src/data/db.js';
import { createSupabaseAdapter } from '../src/data/sync/supabaseAdapter.js';
import { pushStore, pullStore, syncStore } from '../src/data/sync/syncEngine.js';
import { createClient } from '@supabase/supabase-js';

const url = 'https://oodaahoigqojwuoqsvgr.supabase.co';
const key = 'sb_publishable_E7rJH4iO9WCnJOMwctE4iA_azC_4-tg';

async function testMock() {
  console.log('=== TEST MOCK ADAPTER ===');
  saveSettings({ science: { system: 'INRA2018' }, defaults: { parity: 5 } });
  
  const dirty = await getDirtyRecords('userSettings');
  console.log('Dirty records for userSettings:', dirty);

  const mockDb = new Map();
  const mockAdapter = {
    async pushChanges(store, records) {
      console.log('Mock pushChanges called for store:', store, 'count:', records.length);
      for (const r of records) {
        mockDb.set(r.id, r);
      }
      return { ok: true, count: records.length };
    },
    async pullChanges(store, since) {
      console.log('Mock pullChanges called for store:', store, 'since:', since);
      return Array.from(mockDb.values());
    }
  };

  const pushRes = await pushStore(mockAdapter, 'userSettings');
  console.log('pushStore result:', pushRes);

  const dirtyAfter = await getDirtyRecords('userSettings');
  console.log('Dirty records after push:', dirtyAfter);

  const pullRes = await pullStore(mockAdapter, 'userSettings');
  console.log('pullStore result:', pullRes);
}

testMock();
