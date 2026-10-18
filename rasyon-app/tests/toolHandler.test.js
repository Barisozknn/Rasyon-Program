import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resolveTabAlias, handleToolCall } from '../src/core/toolHandler.js';
import { toolsSchema } from '../src/core/aiToolsSchema.js';
import {
  animalProfileAdd,
  animalProfileGetAll,
  animalProfileDelete,
  herdGroupAdd,
  herdGroupGetAll,
  herdGroupDelete,
  feedAdd,
  feedGetAll,
  feedDelete,
  rationAdd,
  rationGetAll,
  rationDelete,
  observationAdd,
} from '../src/data/db.js';

describe('toolHandler & AI Tools Integrity', () => {
  it('toolsSchema contains exactly 22 defined tools', () => {
    expect(toolsSchema.length).toBe(22);
    const names = toolsSchema.map(t => t.function.name);
    expect(names).toContain('get_dashboard_summary');
    expect(names).toContain('get_efficiency_and_cost_metrics');
    expect(names).toContain('list_animal_profiles');
    expect(names).toContain('get_profile_details');
    expect(names).toContain('calc_animal_requirements');
    expect(names).toContain('get_group_active_rations');
    expect(names).toContain('assign_ration_to_group');
    expect(names).toContain('get_tmr_loading_needs');
    expect(names).toContain('search_feed_database');
    expect(names).toContain('get_feed_nutrition');
    expect(names).toContain('update_feed_price');
    expect(names).toContain('list_saved_rations');
    expect(names).toContain('get_ration_composition');
    expect(names).toContain('get_ration_ingredients');
    expect(names).toContain('run_ration_optimizer');
    expect(names).toContain('get_cncps_fractions');
    expect(names).toContain('get_all_profile_observations');
    expect(names).toContain('add_field_observation');
    expect(names).toContain('search_academic_recommendations');
    expect(names).toContain('get_system_settings');
    expect(names).toContain('update_default_settings');
    expect(names).toContain('navigate_to_tab');
  });

  it('normalizes tab aliases properly', () => {
    expect(resolveTabAlias('rations')).toBe('ration');
    expect(resolveTabAlias('rasyon')).toBe('ration');
    expect(resolveTabAlias('rasyon kurucu')).toBe('ration');
    expect(resolveTabAlias('rasyon_kurucu')).toBe('ration');
    expect(resolveTabAlias('yemler')).toBe('feeds');
    expect(resolveTabAlias('hayvan profili')).toBe('animal');
    expect(resolveTabAlias('sonuçlar')).toBe('results');
    expect(resolveTabAlias('ayarlar')).toBe('settings');
    expect(resolveTabAlias('dashboard')).toBe('dashboard');
  });

  describe('All 22 Tools Execution Test', () => {
    let originalWindow;
    let originalConfirm;

    beforeEach(async () => {
      originalWindow = globalThis.window;
      originalConfirm = globalThis.confirm;

      const listeners = {};
      globalThis.window = {
        addEventListener: (event, cb) => {
          listeners[event] = listeners[event] || [];
          listeners[event].push(cb);
        },
        removeEventListener: (event, cb) => {
          if (listeners[event]) {
            listeners[event] = listeners[event].filter(fn => fn !== cb);
          }
        },
        dispatchEvent: (event) => {
          const list = listeners[event.type] || [];
          list.forEach(cb => cb(event));
        },
        confirm: () => true
      };

      globalThis.CustomEvent = class CustomEvent {
        constructor(type, options = {}) {
          this.type = type;
          this.detail = options.detail;
        }
      };

      // Clear test tables
      const profs = await animalProfileGetAll();
      for (const p of profs) await animalProfileDelete(p.id);
      const grps = await herdGroupGetAll();
      for (const g of grps) await herdGroupDelete(g.id);
      const feeds = await feedGetAll();
      for (const f of feeds) await feedDelete(f.id);
      const rations = await rationGetAll();
      for (const r of rations) await rationDelete(r.id);
    });

    afterEach(() => {
      globalThis.window = originalWindow;
      globalThis.confirm = originalConfirm;
    });

    it('1. get_dashboard_summary works', async () => {
      const res = await handleToolCall('get_dashboard_summary', {});
      expect(res).toHaveProperty('farmName');
      expect(res).toHaveProperty('totalProfiles');
      expect(res).toHaveProperty('totalRations');
      expect(res).toHaveProperty('totalGroups');
      expect(res).toHaveProperty('milkPrice');
    });

    it('2. get_efficiency_and_cost_metrics works', async () => {
      await rationAdd({
        id: 'r_eff_1',
        name: 'Test Rasyon',
        animal: { milkYield: 30 },
        result: {
          dmi: { achieved_kg: 22.5 },
          totalCost: 150
        }
      });
      const res = await handleToolCall('get_efficiency_and_cost_metrics', {});
      expect(res).toHaveProperty('rationName', 'Test Rasyon');
      expect(res).toHaveProperty('feedEfficiency');
      expect(res.feedEfficiency).toBeGreaterThan(0);
      expect(res.totalCost).toBe(150);
    });

    it('3. list_animal_profiles works', async () => {
      await animalProfileAdd({ id: 'p_1', name: 'Sarıkız', breed: 'Holstein' });
      const res = await handleToolCall('list_animal_profiles', {});
      expect(Array.isArray(res)).toBe(true);
      expect(res.length).toBe(1);
      expect(res[0].name).toBe('Sarıkız');
    });

    it('4. get_profile_details works with id and name', async () => {
      await animalProfileAdd({ id: 'p_det', name: 'Alakız', bw: 650, milkYield: 35 });
      const resById = await handleToolCall('get_profile_details', { profile_id: 'p_det' });
      expect(resById.name).toBe('Alakız');

      const resByName = await handleToolCall('get_profile_details', { profile_id: 'Alakız' });
      expect(resByName.id).toBe('p_det');
    });

    it('5. calc_animal_requirements works', async () => {
      await animalProfileAdd({
        id: 'p_req',
        name: 'Sağmal 1',
        bw: 600,
        milkYield: 30,
        milkFat: 3.8,
        milkProtein: 3.2,
        dim: 90,
        parity: 2,
        bcs: 3.0
      });
      const res = await handleToolCall('calc_animal_requirements', { profile_id: 'p_req' });
      expect(res).toHaveProperty('dmi');
      expect(res).toHaveProperty('nel');
      expect(res).toHaveProperty('mp');
    });

    it('6. get_group_active_rations works', async () => {
      await herdGroupAdd({ id: 'g_1', name: '1. Grup', headCount: 50, rationId: 'r_1' });
      const res = await handleToolCall('get_group_active_rations', {});
      expect(Array.isArray(res)).toBe(true);
      expect(res[0].groupName).toBe('1. Grup');
      expect(res[0].headCount).toBe(50);
    });

    it('7. assign_ration_to_group works with confirmation', async () => {
      await herdGroupAdd({ id: 'g_assign', name: 'Grup A', headCount: 20 });
      await rationAdd({ id: 'r_assign', name: 'Rasyon A' });
      const res = await handleToolCall('assign_ration_to_group', { group_id: 'g_assign', ration_id: 'r_assign' });
      expect(res.status).toBe('success');
      const updated = await herdGroupGetAll();
      expect(updated.find(g => g.id === 'g_assign')?.rationId).toBe('r_assign');
    });

    it('8. get_tmr_loading_needs works', async () => {
      await rationAdd({
        id: 'r_tmr',
        name: 'TMR Rasyon',
        result: {
          items: [
            { name: 'Mısır Silajı', asFedKg: 20 },
            { name: 'Yonca', asFedKg: 5 }
          ]
        }
      });
      await herdGroupAdd({ id: 'g_tmr', name: 'Grup TMR', headCount: 10, rationId: 'r_tmr' });
      const res = await handleToolCall('get_tmr_loading_needs', {});
      expect(Array.isArray(res)).toBe(true);
      expect(res[0].totalMixAsFedKg).toBe(250);
    });

    it('9. search_feed_database works with fuzzy match', async () => {
      await feedAdd({ id: 'f_corn', name: 'Mısır Silajı', category: 'Kaba Yem', pricePerTon: 2500 });
      const res = await handleToolCall('search_feed_database', { keyword: 'misir' });
      expect(Array.isArray(res)).toBe(true);
      expect(res.length).toBeGreaterThan(0);
      expect(res[0].name).toBe('Mısır Silajı');
    });

    it('10. get_feed_nutrition works', async () => {
      await feedAdd({ id: 'f_nutr', name: 'Soya Küspesi', dm: 90, cp: 48 });
      const res = await handleToolCall('get_feed_nutrition', { feed_id: 'f_nutr' });
      expect(res.name).toBe('Soya Küspesi');
      expect(res.cp).toBe(48);
    });

    it('11. update_feed_price works', async () => {
      await feedAdd({ id: 'f_price', name: 'Arpa', pricePerTon: 5000 });
      const res = await handleToolCall('update_feed_price', { feed_id: 'f_price', new_price_tl: 7500 });
      expect(res.status).toBe('success');
      const updated = await feedGetAll();
      expect(updated.find(f => f.id === 'f_price')?.pricePerTon).toBe(7500);
    });

    it('12. list_saved_rations works', async () => {
      await rationAdd({ id: 'r_save_1', name: 'Besi Rasyonu 1', result: { totalCost: 120, statusName: 'Optimal' } });
      const res = await handleToolCall('list_saved_rations', {});
      expect(Array.isArray(res)).toBe(true);
      expect(res[0].name).toBe('Besi Rasyonu 1');
      expect(res[0].cost).toBe(120);
    });

    it('13. get_ration_composition works', async () => {
      await rationAdd({
        id: 'r_comp',
        name: 'Rasyon Comp',
        result: { composition: { dm: 23, nel: 1.65, cp: 16.5 } }
      });
      const res = await handleToolCall('get_ration_composition', { ration_id: 'r_comp' });
      expect(res).toEqual({ dm: 23, nel: 1.65, cp: 16.5 });
    });

    it('14. get_ration_ingredients works', async () => {
      await rationAdd({
        id: 'r_ing',
        name: 'Rasyon Ing',
        result: { items: [{ name: 'Yonca', asFedKg: 4 }] }
      });
      const res = await handleToolCall('get_ration_ingredients', { ration_id: 'r_ing' });
      expect(Array.isArray(res)).toBe(true);
      expect(res[0].name).toBe('Yonca');
    });

    it('15. run_ration_optimizer works', async () => {
      await rationAdd({
        id: 'r_opt',
        name: 'Rasyon Opt',
        animal: { bw: 600 },
        feeds: [{ id: 'f1' }],
        result: { totalCost: 180, statusName: 'Optimal' }
      });
      const res = await handleToolCall('run_ration_optimizer', { ration_id: 'r_opt' });
      expect(res.status).toBe('simulated_success');
      expect(res.resultSummary.cost).toBe(180);
    });

    it('16. get_cncps_fractions works', async () => {
      await rationAdd({
        id: 'r_cncps',
        name: 'Rasyon CNCPS',
        result: { cncpsSubFractions: { cho_A: 5.2, pro_B1: 3.1 } }
      });
      const res = await handleToolCall('get_cncps_fractions', { ration_id: 'r_cncps' });
      expect(res).toEqual({ cho_A: 5.2, pro_B1: 3.1 });
    });

    it('17. get_all_profile_observations works', async () => {
      await observationAdd({ profileId: 'p_obs', date: '2026-10-18', milkYield: 32 });
      const res = await handleToolCall('get_all_profile_observations', { profile_id: 'p_obs' });
      expect(Array.isArray(res)).toBe(true);
      expect(res.length).toBeGreaterThan(0);
    });

    it('18. add_field_observation works', async () => {
      const res = await handleToolCall('add_field_observation', {
        profile_id: 'p_add_obs',
        date: '2026-10-18',
        note: 'Dışkı kıvamı normal'
      });
      expect(res.status).toBe('success');
    });

    it('19. search_academic_recommendations works and searches scientific database', async () => {
      const res = await handleToolCall('search_academic_recommendations', { topic: 'ketozis' });
      expect(Array.isArray(res)).toBe(true);
      expect(res.length).toBeGreaterThan(0);
      expect(res[0]).toHaveProperty('title');
      expect(res[0]).toHaveProperty('scientificSource');
    });

    it('20. get_system_settings works', async () => {
      const res = await handleToolCall('get_system_settings', {});
      expect(res).toHaveProperty('science');
      expect(res).toHaveProperty('defaults');
    });

    it('21. update_default_settings works with confirmation and normalized keys', async () => {
      const res = await handleToolCall('update_default_settings', { key: 'milkPrice', value: 20 });
      expect(res.status).toBe('success');
      expect(res.message).toContain('milkPrice_tl = 20');
    });

    it('22. navigate_to_tab dispatches event properly', async () => {
      let dispatched = null;
      globalThis.window.addEventListener('ai:navigate', (e) => {
        dispatched = e.detail;
      });
      const res = await handleToolCall('navigate_to_tab', { tab_name: 'rasyon kurucu' });
      expect(res.status).toBe('success');
      expect(dispatched).toEqual({ tab: 'ration' });
    });
  });
});
