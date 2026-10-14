import { describe, it, expect, beforeEach } from 'vitest';
import { buildReminders } from '../src/ui/components/dashboardPanel.js';
import { initI18n, setLanguage } from '../src/ui/i18n.js';

describe('Dashboard Observation Alerts (buildReminders)', () => {
  beforeEach(() => {
    initI18n();
    setLanguage('tr');
  });

  const profiles = [
    { id: 'prof-1', name: 'Yüksek Verimli', groupId: 'g-1' },
    { id: 'prof-2', name: 'Kuru Dönem' },
  ];

  const groups = [
    { id: 'g-1', name: '1. Sağmal Grup', animalCount: 50 },
  ];

  it('BCS düşüş trendinde profil, gözlem ve kayıt metadatalarını ve navigasyon hedeflerini içerir', () => {
    // 4 ölçüm, BCS düşüyor: 3.5 -> 3.25 -> 3.0 -> 2.75 (kronolojik ters: [2.75, 3.0, 3.25, 3.5])
    const observations = [
      { id: 'obs-4', profileId: 'prof-1', date: '2026-10-14T10:00:00Z', bcs: 2.75, milkYield: 32 },
      { id: 'obs-3', profileId: 'prof-1', date: '2026-10-07T10:00:00Z', bcs: 3.0, milkYield: 33 },
      { id: 'obs-2', profileId: 'prof-1', date: '2026-09-30T10:00:00Z', bcs: 3.25, milkYield: 34 },
      { id: 'obs-1', profileId: 'prof-1', date: '2026-09-23T10:00:00Z', bcs: 3.5, milkYield: 35 },
    ];

    const reminders = buildReminders({
      lastResult: null,
      observations,
      profiles,
      groups,
    });

    const bcsReminder = reminders.find(r => r.metric === 'bcs');
    expect(bcsReminder).toBeDefined();
    expect(bcsReminder.level).toBe('warn');
    expect(bcsReminder.nav).toBe('observations');
    expect(bcsReminder.profileId).toBe('prof-1');
    expect(bcsReminder.obsId).toBe('obs-4');
    expect(bcsReminder.metric).toBe('bcs');

    // Meta bilgileri kontrolü: Profil, Gözlem, Kayıt
    expect(bcsReminder.meta).toBeDefined();
    expect(bcsReminder.meta.profile).toBe('Yüksek Verimli (1. Sağmal Grup)');
    expect(bcsReminder.meta.observation).toContain('BCS');
    expect(bcsReminder.meta.record).toContain('2.75');
    expect(bcsReminder.meta.record).toContain('4');
  });

  it('Süt verimi düşüş trendinde ilgili profil ve milkYield metrik navigasyonu üretir', () => {
    // Süt verimi hızla düşüyor: 35 -> 32 -> 29 -> 26 (kronolojik ters: [26, 29, 32, 35])
    const observations = [
      { id: 'obs-m4', profileId: 'prof-2', date: '2026-10-14T10:00:00Z', bcs: 3.0, milkYield: 26 },
      { id: 'obs-m3', profileId: 'prof-2', date: '2026-10-07T10:00:00Z', bcs: 3.0, milkYield: 29 },
      { id: 'obs-m2', profileId: 'prof-2', date: '2026-09-30T10:00:00Z', bcs: 3.0, milkYield: 32 },
      { id: 'obs-m1', profileId: 'prof-2', date: '2026-09-23T10:00:00Z', bcs: 3.0, milkYield: 35 },
    ];

    const reminders = buildReminders({
      lastResult: null,
      observations,
      profiles,
      groups,
    });

    const myReminder = reminders.find(r => r.metric === 'milkYield');
    expect(myReminder).toBeDefined();
    expect(myReminder.profileId).toBe('prof-2');
    expect(myReminder.obsId).toBe('obs-m4');
    expect(myReminder.meta.profile).toBe('Kuru Dönem');
    expect(myReminder.meta.observation).toContain('Süt Verimi');
    expect(myReminder.meta.record).toContain('26.0 kg');
  });

  it('Birden çok profilin gözlemlerini ayrı ayrı değerlendirir', () => {
    const observations = [
      // prof-1: stabil
      { id: 'obs-1b', profileId: 'prof-1', date: '2026-10-14T10:00:00Z', bcs: 3.25, milkYield: 35 },
      { id: 'obs-1a', profileId: 'prof-1', date: '2026-10-07T10:00:00Z', bcs: 3.25, milkYield: 35 },
      // prof-2: bcs düşüş
      { id: 'obs-2b', profileId: 'prof-2', date: '2026-10-14T10:00:00Z', bcs: 2.5, milkYield: 25 },
      { id: 'obs-2a', profileId: 'prof-2', date: '2026-10-07T10:00:00Z', bcs: 3.0, milkYield: 25 },
    ];

    const reminders = buildReminders({
      lastResult: null,
      observations,
      profiles,
      groups,
    });

    const bcsReminders = reminders.filter(r => r.metric === 'bcs');
    expect(bcsReminders.length).toBe(1);
    expect(bcsReminders[0].profileId).toBe('prof-2');
  });

  it('Birden çok gecikmiş profili tek bir özet kartta birleştirir ve öncelik sırasına göre dizer', () => {
    // İki profil de 30 gündür gözlem almamış
    const pastDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const observations = [
      { id: 'o-1', profileId: 'prof-1', date: pastDate, bcs: 3.0, milkYield: 30 },
      { id: 'o-2', profileId: 'prof-2', date: pastDate, bcs: 3.0, milkYield: 30 },
    ];

    const reminders = buildReminders({
      lastResult: null,
      observations,
      profiles,
      groups,
    });

    const overdueReminders = reminders.filter(r => r.title.includes('Gözlem güncellemesi gecikmiş'));
    expect(overdueReminders.length).toBe(1);
    expect(overdueReminders[0].title).toContain('2 Profil');
  });

  it('Aynı gün girilen gözlemleri kayıt zamanı ve saatine göre sıralayarak BCS kaybı (düşüş) uyarısı üretir', () => {
    // Kullanıcı aynı gün sırayla girdi: önce 4.00, sonra 2.50, sonra 2.00
    // DB'den ekleme sırasıyla (eski ilk) gelse bile en yeni ilk sıralanmalıdır:
    const observations = [
      { id: 'obs-first', profileId: 'prof-1', date: '2026-10-14T00:00:00.000Z', _createdAt: '2026-10-14T17:10:00.000Z', bcs: 4.00, milkYield: 35 },
      { id: 'obs-second', profileId: 'prof-1', date: '2026-10-14T00:00:00.000Z', _createdAt: '2026-10-14T17:12:00.000Z', bcs: 2.50, milkYield: 30 },
      { id: 'obs-third', profileId: 'prof-1', date: '2026-10-14T00:00:00.000Z', _createdAt: '2026-10-14T17:14:00.000Z', bcs: 2.00, milkYield: 25 },
    ];

    const reminders = buildReminders({
      lastResult: null,
      observations,
      profiles,
      groups,
    });

    const bcsReminder = reminders.find(r => r.metric === 'bcs');
    expect(bcsReminder).toBeDefined();
    // BCS düşüş trendinde olmalı (4.00 -> 2.50 -> 2.00)
    expect(bcsReminder.icon).toBe('ti-trending-down');
    expect(bcsReminder.title).toContain('BCS düşüş trendinde');
    expect(bcsReminder.obsId).toBe('obs-third'); // En son eklenen en yeni hedef olmalı
    expect(bcsReminder.text).toContain('4.00 → 2.00');
  });
});

