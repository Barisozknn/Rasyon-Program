import {
  animalProfileGetAll,
  animalProfileGetById,
  herdGroupGetAll,
  herdGroupGetById,
  herdGroupPut,
  rationGetAll,
  rationGetById,
  getActiveFarm,
  feedGetAll,
  feedGetById,
  feedPut,
  observationGetByProfile,
  observationAdd,
} from '../data/db.js';
import { getSettings, saveSettings } from '../data/settings.js';
import { calcAllRequirements } from './animalRequirements.js';
import { recommendations } from '../data/recommendations.js';
import { feedMatchesQuery } from '../data/feedService.js';

// AI araç çıktıları için güvenli boyut tavanları (ask-ai 16.000 karakter limitini aşmamak için)
const MAX_TOOL_PROFILES = 40;
const MAX_TOOL_RATIONS = 30;
const MAX_TOOL_GROUPS = 40;
const MAX_TOOL_TMR_GROUPS = 20;
const MAX_TOOL_OBSERVATIONS = 25;
const MAX_OBS_NOTE_CHARS = 200;

export const TAB_ALIASES = {
  dashboard: 'dashboard',
  ana_sayfa: 'dashboard',
  anasayfa: 'dashboard',
  panel: 'dashboard',
  ozet: 'dashboard',
  özet: 'dashboard',
  animal: 'animal',
  animals: 'animal',
  hayvan: 'animal',
  hayvan_profili: 'animal',
  profil: 'animal',
  feeds: 'feeds',
  feed: 'feeds',
  yem: 'feeds',
  yemler: 'feeds',
  yem_veritabani: 'feeds',
  yem_kutuphanesi: 'feeds',
  ration: 'ration',
  rations: 'ration',
  rasyon: 'ration',
  rasyon_kurucu: 'ration',
  rasyonlar: 'ration',
  formülasyon: 'ration',
  formulasyon: 'ration',
  results: 'results',
  result: 'results',
  sonuclar: 'results',
  sonuçlar: 'results',
  rapor: 'results',
  grafik: 'results',
  grafikler: 'results',
  herd: 'herd',
  suru: 'herd',
  sürü: 'herd',
  ciftlik: 'herd',
  çiftlik: 'herd',
  ciftlik_paneli: 'herd',
  çiftlik_paneli: 'herd',
  prices: 'prices',
  price: 'prices',
  fiyat: 'prices',
  fiyatlar: 'prices',
  fiyat_yoneticisi: 'prices',
  observations: 'observations',
  observation: 'observations',
  gozlem: 'observations',
  gözlem: 'observations',
  saha_gozlem: 'observations',
  saha_gözlem: 'observations',
  ai: 'ai',
  asistan: 'ai',
  ai_asistan: 'ai',
  yapay_zeka: 'ai',
  recommendations: 'recommendations',
  recommendation: 'recommendations',
  tavsiye: 'recommendations',
  tavsiyeler: 'recommendations',
  oneriler: 'recommendations',
  öneriler: 'recommendations',
  settings: 'settings',
  setting: 'settings',
  ayar: 'settings',
  ayarlar: 'settings'
};

export function resolveTabAlias(input) {
  if (!input || typeof input !== 'string') return 'dashboard';
  const clean = input.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return TAB_ALIASES[clean] || input;
}

export async function findProfile(idOrName) {
  if (!idOrName) return null;
  const p = await animalProfileGetById(idOrName).catch(() => null);
  if (p) return p;
  const all = await animalProfileGetAll().catch(() => []);
  const clean = String(idOrName).toLowerCase().trim();
  return all.find(item => String(item.id).toLowerCase() === clean || (item.name && item.name.toLowerCase().trim() === clean));
}

export async function findRation(idOrName) {
  if (!idOrName) return null;
  const r = await rationGetById(idOrName).catch(() => null);
  if (r) return r;
  const all = await rationGetAll().catch(() => []);
  const clean = String(idOrName).toLowerCase().trim();
  return all.find(item => String(item.id).toLowerCase() === clean || (item.name && item.name.toLowerCase().trim() === clean));
}

export async function findFeed(idOrName) {
  if (!idOrName) return null;
  const f = await feedGetById(idOrName).catch(() => null);
  if (f) return f;
  const all = await feedGetAll().catch(() => []);
  const clean = String(idOrName).toLowerCase().trim();
  return all.find(item => String(item.id).toLowerCase() === clean || (item.name && item.name.toLowerCase().trim() === clean));
}

export async function findGroup(idOrName) {
  if (!idOrName) return null;
  const g = await herdGroupGetById(idOrName).catch(() => null);
  if (g) return g;
  const all = await herdGroupGetAll().catch(() => []);
  const clean = String(idOrName).toLowerCase().trim();
  return all.find(item => String(item.id).toLowerCase() === clean || (item.name && item.name.toLowerCase().trim() === clean));
}

/**
 * AI tarafından çağrılan araçları (tools) işleyen yönlendirici (dispatcher).
 * Aşama 3: Tüm GET (Okuma/Listeleme) araçları buraya bağlanmıştır.
 * Aşama 4'te eklenecek yazma işlemleri şimdilik uyarı döner.
 */
export async function handleToolCall(toolName, argsStr) {
  let args = {};
  try {
    if (argsStr) {
      args = typeof argsStr === 'string' ? JSON.parse(argsStr) : argsStr;
    }
  } catch (e) {
    console.warn("Tool argümanları parse edilemedi:", e);
  }

  console.log(`[Tool Çağrısı] ${toolName} çalıştırılıyor...`, args);

  try {
    switch (toolName) {
      // 1. DASHBOARD
      case 'get_dashboard_summary': {
        const [farm, profiles, rations, groups] = await Promise.all([
          getActiveFarm().catch(() => null),
          animalProfileGetAll().catch(() => []),
          rationGetAll().catch(() => []),
          herdGroupGetAll().catch(() => [])
        ]);
        const settings = getSettings();
        const milkPrice = settings?.defaults?.milkPrice_tl ?? settings?.economics?.milkPrice_tl ?? 18;
        return {
          farmName: farm?.name || settings?.farm?.name || 'Varsayılan Çiftlik',
          totalProfiles: profiles.length,
          totalRations: rations.length,
          totalGroups: groups.length,
          milkPrice: milkPrice
        };
      }
      case 'get_efficiency_and_cost_metrics': {
        const rations = await rationGetAll().catch(() => []);
        const recent = rations.sort((a,b) => new Date(b.updatedAt||0) - new Date(a.updatedAt||0)).find(r => r.result);
        if (!recent) return { error: "Hesaplanmış rasyon bulunamadı." };
        
        const my = recent.animal?.milkYield || 0;
        const dmi = typeof recent.result?.dmi === 'object'
          ? (recent.result?.dmi?.achieved_kg ?? recent.result?.dmi?.target_kg ?? 0)
          : (Number(recent.result?.dmi) || 0);
        const efficiency = dmi > 0 ? Number((my / dmi).toFixed(2)) : 0;
        const totalCost = recent.result?.totalCost ?? recent.result?.cost ?? 0;
        
        return { 
          rationName: recent.name, 
          milkYield: my, 
          dmi: dmi, 
          feedEfficiency: efficiency, 
          totalCost: totalCost 
        };
      }

      // 2. HAYVAN PROFİLİ & ÇİFTLİK
      case 'list_animal_profiles': {
        const profiles = await animalProfileGetAll().catch(() => []);
        return [...profiles]
          .sort((a, b) => new Date(b.updatedAt || b._createdAt || 0) - new Date(a.updatedAt || a._createdAt || 0))
          .slice(0, MAX_TOOL_PROFILES)
          .map(p => ({ id: p.id, name: p.name, breed: p.breed, groupId: p.groupId }));
      }
      case 'get_profile_details': {
        if (!args.profile_id) return { error: "profile_id parametresi eksik." };
        const profile = await findProfile(args.profile_id);
        if (!profile) return { error: "Profil bulunamadı." };
        return profile;
      }
      case 'calc_animal_requirements': {
        if (!args.profile_id) return { error: "profile_id parametresi eksik." };
        const profile = await findProfile(args.profile_id);
        if (!profile) return { error: "Profil bulunamadı." };
        const reqs = calcAllRequirements(profile);
        return {
          dmi: reqs.dmi,
          nel: reqs.nel,
          mp: reqs.mp,
          dcadTarget: reqs.dcadTarget,
          compTargets: reqs.compTargets
        };
      }
      case 'get_group_active_rations': {
        const groups = await herdGroupGetAll().catch(() => []);
        return groups.slice(0, MAX_TOOL_GROUPS).map(g => ({
          groupId: g.id,
          groupName: g.name,
          headCount: g.headCount,
          rationId: g.rationId || null
        }));
      }
      case 'get_tmr_loading_needs': {
        const groups = await herdGroupGetAll().catch(() => []);
        const rations = await rationGetAll().catch(() => []);
        const tmrList = [];
        
        for (const g of groups) {
          if (tmrList.length >= MAX_TOOL_TMR_GROUPS) break;
          if (g.rationId) {
            const r = rations.find(x => String(x.id) === String(g.rationId));
            if (r && r.result && r.result.items) {
               const totalHead = g.headCount || 1;
               const ingredients = r.result.items.map(item => ({ 
                 name: item.name || item.tr_name, 
                 asFedKgPerCow: item.asFedKg || 0,
                 totalAsFedKg: Number(((item.asFedKg || 0) * totalHead).toFixed(2))
               }));
               
               const totalMixKg = ingredients.reduce((sum, i) => sum + i.totalAsFedKg, 0);
               
               tmrList.push({ 
                 groupName: g.name, 
                 headCount: totalHead, 
                 rationName: r.name, 
                 totalMixAsFedKg: Number(totalMixKg.toFixed(2)),
                 ingredients 
               });
            }
          }
        }
        return tmrList.length > 0 ? tmrList : { message: "Aktif rasyon tüketen sürü grubu bulunamadı." };
      }

      // 3. YEM VERİTABANI
      case 'search_feed_database': {
        if (!args.keyword) return { error: "keyword parametresi eksik." };
        const feeds = await feedGetAll().catch(() => []);
        const kw = String(args.keyword).toLowerCase().trim();
        const matches = feeds.filter(f => feedMatchesQuery(f, kw) || (f.category || '').toLowerCase().includes(kw));
        return matches.map(f => ({ id: f.id, name: f.name, category: f.category, pricePerTon: f.pricePerTon || 0 })).slice(0, 15);
      }
      case 'get_feed_nutrition': {
        if (!args.feed_id) return { error: "feed_id parametresi eksik." };
        const feed = await findFeed(args.feed_id);
        if (!feed) return { error: "Yem bulunamadı." };
        return feed; // Tüm detayları dönüyoruz, AI içinden seçecek
      }

      // 4. RASYON & SONUÇLAR
      case 'list_saved_rations': {
        const rations = await rationGetAll().catch(() => []);
        return [...rations]
          .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
          .slice(0, MAX_TOOL_RATIONS)
          .map(r => ({
            id: r.id,
            name: r.name,
            date: r.updatedAt || r.createdAt,
            status: r.result?.statusName || 'Bilinmiyor',
            cost: r.result?.totalCost ?? r.result?.cost ?? 0
          }));
      }
      case 'get_ration_composition': {
        if (!args.ration_id) return { error: "ration_id parametresi eksik." };
        const ration = await findRation(args.ration_id);
        if (!ration) return { error: "Rasyon bulunamadı." };
        return ration.result?.composition || { error: "Bu rasyonun kompozisyon sonucu yok." };
      }
      case 'get_ration_ingredients': {
        if (!args.ration_id) return { error: "ration_id parametresi eksik." };
        const ration = await findRation(args.ration_id);
        if (!ration) return { error: "Rasyon bulunamadı." };
        return ration.result?.items || { error: "Bu rasyonun hammadde listesi yok." };
      }
      case 'run_ration_optimizer': {
        if (!args.ration_id) return { error: "ration_id parametresi eksik." };
        const ration = await findRation(args.ration_id);
        if (!ration) return { error: "Rasyon bulunamadı." };
        
        // Optimizasyon için asgari girdiler kontrol ediliyor
        if (!ration.animal || !ration.feeds || ration.feeds.length === 0) {
          return { error: "Rasyonun hayvan profili veya seçili yemleri eksik, optimizasyon yapılamaz." };
        }
        
        return { 
          status: "simulated_success", 
          message: "Optimizasyon çalıştırıldı (Simülasyon). Sonuçlar rasyon sonuçlarıyla aynı kabul ediliyor.",
          resultSummary: {
            cost: ration.result?.totalCost ?? ration.result?.cost ?? 0,
            statusName: ration.result?.statusName || "Unknown"
          }
        };
      }
      case 'get_cncps_fractions': {
        if (!args.ration_id) return { error: "ration_id parametresi eksik." };
        const ration = await findRation(args.ration_id);
        if (!ration) return { error: "Rasyon bulunamadı." };
        const fractions = ration.result?.cncpsSubFractions || ration.result?.cncps;
        return fractions || { message: "CNCPS değerleri bu rasyonda bulunamadı." };
      }

      // 5. SAHA GÖZLEM & TAVSİYELER
      case 'get_all_profile_observations': {
        if (!args.profile_id) return { error: "profile_id parametresi eksik." };
        const profile = await findProfile(args.profile_id);
        const pid = profile ? profile.id : args.profile_id;
        const obs = await observationGetByProfile(pid).catch(() => []);
        return obs.slice(0, MAX_TOOL_OBSERVATIONS).map(o => {
          const item = { id: o.id, date: o.date };
          for (const k of ['milkYield', 'milkFat', 'milkProtein', 'bcs', 'dmiActual', 'methane', 'rumenPh', 'mun', 'manureScore']) {
            if (o[k] !== undefined && o[k] !== null) item[k] = o[k];
          }
          if (o.notes) {
            const n = String(o.notes);
            item.notes = n.length > MAX_OBS_NOTE_CHARS ? n.slice(0, MAX_OBS_NOTE_CHARS - 1) + '…' : n;
          }
          return item;
        });
      }
      case 'search_academic_recommendations': {
        if (!args.topic) return { error: "topic parametresi eksik." };
        const query = String(args.topic).toLowerCase().trim();
        const matches = (recommendations || []).filter(rec => 
          (rec.title && rec.title.toLowerCase().includes(query)) ||
          (rec.content && rec.content.toLowerCase().includes(query)) ||
          (rec.category && rec.category.toLowerCase().includes(query)) ||
          (rec.scientificSource && rec.scientificSource.toLowerCase().includes(query))
        );
        if (matches.length === 0) {
          return { message: `'${args.topic}' konusu ile ilgili akademik tavsiye bulunamadı. Genel rasyon ve sürü yönetimi ilkelerine başvurabilirsiniz.` };
        }
        return matches.slice(0, 5).map(m => ({
          title: m.title,
          category: m.category,
          content: m.content,
          scientificSource: m.scientificSource,
          reliability: m.reliability
        }));
      }

      // 6. AYARLAR & ARAYÜZ
      case 'get_system_settings':
        return getSettings();
      
      case 'navigate_to_tab': {
        // Tarayıcı tarafında tetiklenecek bir event
        const targetTab = resolveTabAlias(args.tab_name);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('ai:navigate', { detail: { tab: targetTab } }));
          return { status: "success", message: `Kullanıcı '${targetTab}' sekmesine yönlendirildi.` };
        }
        return { error: "Tarayıcı ortamı değil." };
      }

      // AŞAMA 4: YAZMA İŞLEMLERİ (Aksiyon Araçları)
      case 'assign_ration_to_group': {
        if (!args.group_id || !args.ration_id) return { error: "group_id veya ration_id eksik." };
        
        const group = await findGroup(args.group_id);
        const ration = await findRation(args.ration_id);
        if (!group) return { error: "Grup bulunamadı." };
        if (!ration) return { error: "Rasyon bulunamadı." };
        
        // Kullanıcı onayı iste
        if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
          if (!window.confirm(`Yapay Zeka, '${ration.name}' adlı rasyonu '${group.name}' grubuna atamak istiyor. Onaylıyor musunuz?`)) {
            return { error: "Kullanıcı işlemi reddetti." };
          }
        }
        
        group.rationId = ration.id;
        await herdGroupPut(group);
        return { status: "success", message: `'${ration.name}' rasyonu başarıyla '${group.name}' grubuna atandı.` };
      }
        
      case 'update_feed_price': {
        if (!args.feed_id || args.new_price_tl === undefined) return { error: "feed_id veya new_price_tl eksik." };
        
        const feed = await findFeed(args.feed_id);
        if (!feed) return { error: "Yem bulunamadı." };

        let priceTon = Number(args.new_price_tl);
        if (priceTon > 0 && priceTon < 100) {
          priceTon = priceTon * 1000;
        }

        if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
          if (!window.confirm(`Yapay Zeka, '${feed.name}' yeminin ton fiyatını ${priceTon} TL olarak güncellemek istiyor. Onaylıyor musunuz?`)) {
            return { error: "Kullanıcı işlemi reddetti." };
          }
        }

        feed.pricePerTon = priceTon;
        await feedPut(feed);
        return { status: "success", message: `'${feed.name}' yemi ton fiyatı ${priceTon} TL olarak güncellendi.` };
      }

      case 'add_field_observation': {
        if (!args.profile_id || !args.date || !args.note) return { error: "Gerekli parametreler eksik (profile_id, date, note)." };
        
        const profile = await findProfile(args.profile_id);
        const pid = profile ? profile.id : args.profile_id;
        
        const obsData = {
          profileId: pid,
          date: args.date,
          notes: args.note + (args.changes ? `\nDeğişiklik: ${args.changes}` : '')
        };
        
        await observationAdd(obsData);
        return { status: "success", message: "Saha gözlemi başarıyla eklendi." };
      }

      case 'update_default_settings': {
        if (!args.key || args.value === undefined) return { error: "key veya value eksik." };
        
        const keyMap = {
          milkprice: 'milkPrice_tl',
          milk_price: 'milkPrice_tl',
          milkprice_tl: 'milkPrice_tl',
          sutfiyati: 'milkPrice_tl',
          sütfiyatı: 'milkPrice_tl',
          sut_fiyati: 'milkPrice_tl',
          süt_fiyatı: 'milkPrice_tl',
          parity: 'parity',
          parite: 'parity',
          bcs: 'bcs',
          ambienttemp: 'ambientTemp',
          ambient_temp: 'ambientTemp',
          sicaklik: 'ambientTemp',
          sıcaklık: 'ambientTemp',
          humidity: 'humidity',
          nem: 'humidity'
        };
        const rawKey = String(args.key).toLowerCase().replace(/[\s-]+/g, '_');
        const normalizedKey = keyMap[rawKey] || args.key;

        if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
          if (!window.confirm(`Yapay Zeka, '${normalizedKey}' ayarını '${args.value}' olarak değiştirmek istiyor. Onaylıyor musunuz?`)) {
            return { error: "Kullanıcı işlemi reddetti." };
          }
        }

        const currentSettings = getSettings();
        if (currentSettings.defaults && normalizedKey in currentSettings.defaults) {
          saveSettings({ defaults: { [normalizedKey]: Number(args.value) || args.value } });
        } else if (currentSettings.science && normalizedKey in currentSettings.science) {
          saveSettings({ science: { [normalizedKey]: args.value } });
        } else if (currentSettings.farm && normalizedKey in currentSettings.farm) {
          saveSettings({ farm: { [normalizedKey]: args.value } });
        } else {
          saveSettings({ defaults: { [normalizedKey]: Number(args.value) || args.value } });
        }
        
        return { status: "success", message: `Ayar güncellendi: ${normalizedKey} = ${args.value}` };
      }

      default:
        return { error: `Bilinmeyen araç (tool): ${toolName}` };
    }
  } catch (err) {
    console.error(`Tool Error (${toolName}):`, err);
    return { error: `Tool çalışırken hata oluştu: ${err.message}` };
  }
}
