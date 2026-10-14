import { describe, it, expect } from 'vitest';
import { compareObservationsDesc, compareObservationsAsc } from '../src/data/db.js';

describe('compareObservationsDesc & compareObservationsAsc', () => {
  it('Farklı günlerdeki gözlemleri tarihe göre doğru sıralar (azalan)', () => {
    const a = { id: '1', date: '2026-10-10T10:00:00Z' };
    const b = { id: '2', date: '2026-10-14T10:00:00Z' };

    expect(compareObservationsDesc(a, b)).toBeGreaterThan(0); // b daha yeni, önce gelmeli
    expect(compareObservationsDesc(b, a)).toBeLessThan(0);
    expect([a, b].sort(compareObservationsDesc)).toEqual([b, a]);
  });

  it('Aynı gün fakat farklı saatlerdeki gözlemleri saat/dakika/saniyeye göre sıralar', () => {
    const o1 = { id: '1', date: '2026-10-14T10:00:00Z' };
    const o2 = { id: '2', date: '2026-10-14T14:30:15Z' };
    const o3 = { id: '3', date: '2026-10-14T14:30:45Z' };

    const sorted = [o1, o3, o2].sort(compareObservationsDesc);
    expect(sorted.map(x => x.id)).toEqual(['3', '2', '1']);
  });

  it('Aynı date (saatsiz veya eşit) durumunda kayıt zamanı (_createdAt) tie-breaker olarak kullanılır', () => {
    const first = { id: '1', date: '2026-10-14T00:00:00Z', _createdAt: '2026-10-14T17:00:01.100Z', bcs: 4.0 };
    const second = { id: '2', date: '2026-10-14T00:00:00Z', _createdAt: '2026-10-14T17:01:25.200Z', bcs: 2.5 };
    const third = { id: '3', date: '2026-10-14T00:00:00Z', _createdAt: '2026-10-14T17:02:40.500Z', bcs: 2.0 };

    // DB'den ekleme sırasında (eski ilk) gelse dahi, en yeni ilk sıralanmalıdır:
    const desc = [first, second, third].sort(compareObservationsDesc);
    expect(desc.map(x => x.id)).toEqual(['3', '2', '1']);

    // Kronolojik (eski ilk) için compareObservationsAsc:
    const asc = [third, first, second].sort(compareObservationsAsc);
    expect(asc.map(x => x.id)).toEqual(['1', '2', '3']);
  });
});
