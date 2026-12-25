/**
 * Ekonomik analiz modülü testleri
 */

import { describe, it, expect } from 'vitest';
import {
  calcEconomics,
  interpretFeedEfficiency,
  interpretFeedCostPerLiter,
} from '../src/core/economics.js';
import { renderEconomicsPanel, attachEconomicsHandlers } from '../src/ui/components/results/economicsPanel.js';

describe('calcEconomics — temel hesaplamalar', () => {
  it('günlük IOFC = gelir − yem maliyeti', () => {
    const r = calcEconomics({
      milkYield_kg: 30, milkPrice_tl: 15, feedCost_tl_day: 200, dmi_kg: 22,
    });
    expect(r.daily.revenue_tl).toBe(450);
    expect(r.daily.feedCost_tl).toBe(200);
    expect(r.daily.iofc_tl).toBe(250);
  });

  it('feedCostPerLiter doğru hesaplanır', () => {
    const r = calcEconomics({
      milkYield_kg: 25, milkPrice_tl: 14, feedCost_tl_day: 150, dmi_kg: 20,
    });
    expect(r.daily.feedCostPerLiter_tl).toBe(6);
  });

  it('feedEfficiency = ECM / kg KMT (FAZ 9 — NASEM 2021 standardı)', () => {
    const r = calcEconomics({
      milkYield_kg: 35, milkFat_pct: 3.5, milkProtein_pct: 3.1,
      milkPrice_tl: 14, feedCost_tl_day: 200, dmi_kg: 23,
    });
    // ECM = 35 × (0.327 + 0.1276×3.5 + 0.0978×3.1) = 35 × 1.0758 ≈ 37.65
    // FE = 37.65 / 23 ≈ 1.64
    const expectedECM = 35 * (0.327 + 0.1276 * 3.5 + 0.0978 * 3.1);
    expect(r.daily.feedEfficiency).toBeCloseTo(expectedECM / 23, 2);
    expect(r.daily.ecm_kg).toBeCloseTo(expectedECM, 1);
  });

  it('rawFeedEfficiency = kg süt / kg KMT (geriye uyumluluk)', () => {
    const r = calcEconomics({
      milkYield_kg: 35, milkPrice_tl: 14, feedCost_tl_day: 200, dmi_kg: 23,
    });
    expect(r.daily.rawFeedEfficiency).toBeCloseTo(35 / 23, 2);
  });

  it('yıllık projeksiyon 305 gün laktasyon ile çarpar', () => {
    const r = calcEconomics({
      milkYield_kg: 30, milkPrice_tl: 14, feedCost_tl_day: 180, dmi_kg: 22,
    });
    expect(r.annual.milkRevenue_tl).toBe(30 * 14 * 305);
    expect(r.annual.lactationDays).toBe(305);
  });

  it('herdSize toplam IOFC çarpar', () => {
    const r = calcEconomics({
      milkYield_kg: 30, milkPrice_tl: 14, feedCost_tl_day: 200, dmi_kg: 22, herdSize: 100,
    });
    expect(r.herd.size).toBe(100);
    expect(r.herd.dailyIOFC_tl).toBe(r.daily.iofc_tl * 100);
  });

  it('milkPrice 0 ise IOFC negatif', () => {
    const r = calcEconomics({
      milkYield_kg: 30, milkPrice_tl: 0, feedCost_tl_day: 200, dmi_kg: 22,
    });
    expect(r.daily.iofc_tl).toBe(-200);
    expect(r.status.level).toBe('loss');
  });

  it('dmi_kg 0 ise sıfıra bölme hatası vermez', () => {
    const r = calcEconomics({
      milkYield_kg: 30, milkPrice_tl: 14, feedCost_tl_day: 200, dmi_kg: 0,
    });
    expect(r.daily.feedEfficiency).toBe(0);
    expect(r.daily.revenuePerKgFeed_tl).toBe(0);
  });

  it('milkYield 0 ise feedCostPerLiter 0 (NaN değil)', () => {
    const r = calcEconomics({
      milkYield_kg: 0, milkPrice_tl: 14, feedCost_tl_day: 50, dmi_kg: 10,
    });
    expect(r.daily.feedCostPerLiter_tl).toBe(0);
  });
});

describe('IOFC yorumu', () => {
  it('IOFC negatif → loss', () => {
    const r = calcEconomics({
      milkYield_kg: 25, milkPrice_tl: 10, feedCost_tl_day: 300, dmi_kg: 22,
    });
    expect(r.status.level).toBe('loss');
  });

  it('IOFC çok yüksek → excellent', () => {
    const r = calcEconomics({
      milkYield_kg: 30, milkPrice_tl: 20, feedCost_tl_day: 100, dmi_kg: 22,
    });
    expect(r.status.level).toBe('excellent');
  });

  it('orta IOFC → good veya medium', () => {
    const r = calcEconomics({
      milkYield_kg: 30, milkPrice_tl: 14, feedCost_tl_day: 250, dmi_kg: 22,
    });
    expect(['good', 'medium']).toContain(r.status.level);
  });
});

describe('interpretFeedEfficiency', () => {
  it('1.8 → excellent', () => {
    expect(interpretFeedEfficiency(1.8).level).toBe('excellent');
  });
  it('1.5 → good', () => {
    expect(interpretFeedEfficiency(1.5).level).toBe('good');
  });
  it('1.3 → medium', () => {
    expect(interpretFeedEfficiency(1.3).level).toBe('medium');
  });
  it('1.0 → low', () => {
    expect(interpretFeedEfficiency(1.0).level).toBe('low');
  });
});

describe('interpretFeedCostPerLiter', () => {
  it('5 ₺ → excellent', () => {
    expect(interpretFeedCostPerLiter(5).level).toBe('excellent');
  });
  it('8 ₺ → good', () => {
    expect(interpretFeedCostPerLiter(8).level).toBe('good');
  });
  it('11 ₺ → medium', () => {
    expect(interpretFeedCostPerLiter(11).level).toBe('medium');
  });
  it('15 ₺ → high', () => {
    expect(interpretFeedCostPerLiter(15).level).toBe('high');
  });
  it('0 → na', () => {
    expect(interpretFeedCostPerLiter(0).level).toBe('na');
  });
});

describe('economicsPanel — input odak ve silme/sıfır girişi korunumu', () => {
  const mkInput = (initial) => {
    const listeners = {};
    return {
      value: String(initial),
      addEventListener(ev, fn) { (listeners[ev] ??= []).push(fn); },
      dispatch(ev) { (listeners[ev] || []).forEach(fn => fn()); },
    };
  };

  it('boşaltma, 0 girme ve çok haneli girişte input yeniden yaratılmaz ve değer geri zıplamaz', () => {
    const result = { totalCost: 260, dmi: { achieved_kg: 20 } };
    const state = {
      animal: { milkYield: 25, milkFat: 3.5, milkProtein: 3.1, lactationStage: 'mid' },
      economics: { milkPrice_tl: 18, herdSize: 1 },
    };

    const html = renderEconomicsPanel(result, state);
    expect(html).toContain('class="econ-results-body"');
    expect(html).toContain('inputmode="decimal"');
    expect(html).toContain('inputmode="numeric"');

    const priceInput = mkInput(18);
    const herdInput = mkInput(1);
    const bodyEl = { innerHTML: '' };
    let onChangeCount = 0;
    const econCard = {
      querySelector: (sel) => {
        if (sel === '#econ-milk-price') return priceInput;
        if (sel === '#econ-herd-size') return herdInput;
        if (sel === '.econ-results-body') return bodyEl;
        return null;
      },
    };
    const container = {
      querySelector: (sel) => (sel === '.card[data-card="econ"]' ? econCard : null),
    };

    attachEconomicsHandlers(container, result, state, () => { onChangeCount++; });

    // 1. Kullanıcı 18'i tamamen siler ("") → input boş kalır, 18'e geri zıplamaz
    priceInput.value = '';
    priceInput.dispatch('input');
    expect(priceInput.value).toBe('');
    expect(bodyEl.innerHTML).toContain('0.00');

    // 2. Kullanıcı 0 girer → 0 kabul edilir (18'e dönmez)
    priceInput.value = '0';
    priceInput.dispatch('input');
    expect(state.economics.milkPrice_tl).toBe(0);
    expect(priceInput.value).toBe('0');

    // 3. Kullanıcı 22.5 yazar → geçerli güncellenir
    priceInput.value = '22.5';
    priceInput.dispatch('input');
    expect(state.economics.milkPrice_tl).toBe(22.5);
    expect(bodyEl.innerHTML).toContain('562.50');

    // 4. Sürü boyutunu silip 50 yazar → 1'e geri zıplamaz, 50 olur
    herdInput.value = '';
    herdInput.dispatch('input');
    expect(herdInput.value).toBe('');
    herdInput.value = '50';
    herdInput.dispatch('input');
    expect(state.economics.herdSize).toBe(50);
    expect(onChangeCount).toBeGreaterThanOrEqual(3);

    // 5. Boş bırakıp blur yapınca en son geçerli / min değere normalize olur
    herdInput.value = '0';
    herdInput.dispatch('blur');
    expect(herdInput.value).toBe('1');
    expect(state.economics.herdSize).toBe(1);
  });
});
