import { describe, it, expect } from 'vitest';
import { renderINRAPanel } from '../src/ui/components/results/inraPanel.js';

describe('INRA Panel Component (Aşama 6)', () => {
  const mockResultINRA = {
    system: 'INRA2018',
    inra: {
      supply: {
        ufl: 18.5,
        pdie_g: 1720,
        pdin_g: 1680,
        uel: 14.2,
        hasDerivedFeeds: true,
        perKgDM: {
          ufl: 0.95,
          pdie: 88.2,
          pdin: 86.1,
          uel: 0.73,
        },
        feedBreakdown: [
          {
            id: 'corn_silage',
            name: 'Mısır Silajı',
            dmKg: 8.5,
            ufl: 0.84,
            pdie: 55.0,
            pdin: 51.0,
            uel: 1.05,
            isVerified: true,
          },
          {
            id: 'custom_feed',
            name: 'Özel Çiftlik Karışımı',
            dmKg: 2.0,
            ufl: 0.90,
            pdie: 75.0,
            pdin: 80.0,
            uel: 0.80,
            isVerified: false,
          },
        ],
      },
      requirements: {
        ufl: {
          total: 18.0,
          maintenance: 6.2,
          lactation: 11.0,
          pregnancy: 0,
          growth: 1.3,
          bcsMobilization: 0.5,
        },
        pdi: {
          total: 1650,
          maintenance: 420,
          lactation: 1150,
          pregnancy: 0,
          growth: 80,
        },
        uelCapacity: 15.0,
      },
      balance: {
        effectivePDI_g: 1680,
        uflBalance_pct: 102.8,
        pdiBalance_pct: 101.8,
        uelUsage_pct: 94.7,
        messages: [
          { level: 'ok', text: 'Enerji dengesi iyi (%102.8).' },
          { level: 'info', text: 'Sınırlayıcı: AZOT (PDIN < PDIE, fark 40 g/gün).' },
        ],
      },
    },
  };

  it('boş veya geçersiz girdi durumunda boş string döner', () => {
    expect(renderINRAPanel(null)).toBe('');
    expect(renderINRAPanel({})).toBe('');
    expect(renderINRAPanel({ inra: null })).toBe('');
    expect(renderINRAPanel({ inra: {} })).toBe('');
  });

  it('INRA2018 optimizasyonu aktifken LP Aktif rozetini render eder', () => {
    const html = renderINRAPanel(mockResultINRA);
    expect(html).toContain('badge bg-success text-white');
    expect(html).toContain('ti-circle-check');
  });

  it('INRA2018 harici sistemlerde gösterim rozetini (badge-display) render eder', () => {
    const nonInraResult = {
      ...mockResultINRA,
      system: 'NASEM2021',
      requirements: { system: 'NASEM2021' },
    };
    const html = renderINRAPanel(nonInraResult);
    expect(html).toContain('badge-display');
    expect(html).not.toContain('badge bg-success text-white');
  });

  it('Büyüme (growth) ve BCS mobilizasyonu bileşenlerini doğru gösterir', () => {
    const html = renderINRAPanel(mockResultINRA);
    // Büyüme satırı
    expect(html).toContain('+1.30 UFL');
    expect(html).toContain('+80 g PDI');
    // BCS mobilizasyon satırı
    expect(html).toContain('-0.50 UFL');
  });

  it('Gereksinim bileşenleri özet kartını (İdame, Süt, Büyüme vb.) içerir', () => {
    const html = renderINRAPanel(mockResultINRA);
    expect(html).toContain('6.20 UFL');
    expect(html).toContain('420 g PDI');
    expect(html).toContain('11.00 UFL');
    expect(html).toContain('1150 g PDI');
  });

  it('Yem bazında döküm tablosunu ve kalite rozetlerini (Standart vs Türetilmiş) doğru render eder', () => {
    const html = renderINRAPanel(mockResultINRA);
    // Standart yem rozeti
    expect(html).toContain('Mısır Silajı');
    expect(html).toContain('ti-certificate');
    // Türetilmiş yem rozeti
    expect(html).toContain('Özel Çiftlik Karışımı');
    expect(html).toContain('ti-calculator');
    // Türetilmiş yem uyarı notu
    expect(html).toContain('ti-info-circle');
  });

  it('Tüm yemler doğrulanmış olduğunda türetilmiş uyarısını göstermez', () => {
    const allVerifiedResult = {
      ...mockResultINRA,
      inra: {
        ...mockResultINRA.inra,
        supply: {
          ...mockResultINRA.inra.supply,
          hasDerivedFeeds: false,
          feedBreakdown: [
            {
              id: 'corn_silage',
              name: 'Mısır Silajı',
              dmKg: 8.5,
              ufl: 0.84,
              pdie: 55.0,
              pdin: 51.0,
              uel: 1.05,
              isVerified: true,
            },
          ],
        },
      },
    };
    const html = renderINRAPanel(allVerifiedResult);
    expect(html).toContain('ti-certificate');
    expect(html).not.toContain('ti-calculator');
  });
});
