import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DATA_CONTROLLER_NAME,
  KVKK_DISCLOSURE_SECTIONS_TR,
  KVKK_DISCLOSURE_SECTIONS_EN,
  TERMS_OF_USE_SECTIONS_TR,
  TERMS_OF_USE_SECTIONS_EN,
  LEGAL_CONSENT_STORAGE_KEY,
  LEGAL_POLICY_VERSION,
  SUPPORT_CONTACT_EMAIL,
  readLegalConsent,
  hasAcceptedLegalTerms,
  saveLegalConsent,
  clearLegalConsent,
} from '../src/data/legalConsent.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, '..');

describe('KVKK & Kullanım Koşulları Uyum Testleri', () => {
  beforeEach(() => {
    clearLegalConsent();
  });

  describe('legalConsent.js — sürüm ve onay kaydı', () => {
    it('başlangıçta onay kaydı boştur (ön işaretli değil)', () => {
      expect(readLegalConsent()).toBeNull();
      expect(hasAcceptedLegalTerms()).toBe(false);
    });

    it('saveLegalConsent sürüm ve ISO tarih damgasını saklar', () => {
      const ts = '2026-12-27T12:00:00.000Z';
      const rec = saveLegalConsent(ts);
      expect(rec).toEqual({ version: LEGAL_POLICY_VERSION, acceptedAt: ts });
      expect(readLegalConsent()).toEqual(rec);
      expect(hasAcceptedLegalTerms()).toBe(true);
    });

    it('eski sürüm kaydı geçersiz sayılır ve yeniden onay gerektirir', () => {
      const store = new Map();
      const origLs = globalThis.localStorage;
      globalThis.localStorage = {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      };
      try {
        localStorage.setItem(
          LEGAL_CONSENT_STORAGE_KEY,
          JSON.stringify({ version: '2025.0', acceptedAt: '2025-01-01T00:00:00.000Z' }),
        );
        expect(readLegalConsent()).toBeNull();
        expect(hasAcceptedLegalTerms()).toBe(false);
      } finally {
        globalThis.localStorage = origLs;
      }
    });
  });

  describe('6698 sayılı KVKK m. 10 ve Gerçek Altyapı Doğruluğu', () => {
    const kvkkAllTr = KVKK_DISCLOSURE_SECTIONS_TR.map(s => `${s.title}\n${s.items.join('\n')}`).join('\n');
    const termsAllTr = TERMS_OF_USE_SECTIONS_TR.map(s => `${s.title}\n${s.items.join('\n')}`).join('\n');

    it('KVKK Aydınlatma Metni 7 zorunlu unsuru içerir (TR ve EN)', () => {
      expect(KVKK_DISCLOSURE_SECTIONS_TR).toHaveLength(7);
      expect(KVKK_DISCLOSURE_SECTIONS_EN).toHaveLength(7);
      expect(TERMS_OF_USE_SECTIONS_TR).toHaveLength(7);
      expect(TERMS_OF_USE_SECTIONS_EN).toHaveLength(7);
    });

    it('Veri sorumlusu adı (Barış Özkan) ve iletişim e-postası (rasyometri@gmail.com) doğru', () => {
      expect(DATA_CONTROLLER_NAME).toBe('Barış Özkan');
      expect(SUPPORT_CONTACT_EMAIL).toBe('rasyometri@gmail.com');
      expect(kvkkAllTr).toContain('Barış Özkan');
      expect(kvkkAllTr).toContain('rasyometri@gmail.com');
      expect(termsAllTr).toContain('Barış Özkan');
      expect(termsAllTr).toContain('rasyometri@gmail.com');
    });

    it('KVKK m. 5 hukuki sebepleri ve m. 11 hakları ile 30 gün ücretsiz başvuru kuralı yer alır', () => {
      expect(kvkkAllTr).toContain('5/2-c');
      expect(kvkkAllTr).toContain('5/2-f');
      expect(kvkkAllTr).toContain('5/2-ç');
      expect(kvkkAllTr).toContain('KVKK m. 11');
      expect(kvkkAllTr).toContain('30 gün içinde ücretsiz');
    });

    it('yalnızca projede gerçekten kullanılan dış servisler ve depolamalar yazılır (olmayan özellikler yok)', () => {
      // Gerçekte kullanılan servisler ve depolama
      expect(kvkkAllTr).toContain('Supabase');
      expect(kvkkAllTr).toContain('DeepSeek');
      expect(kvkkAllTr).toContain('Open-Meteo');
      expect(kvkkAllTr).toContain('BigDataCloud');
      expect(kvkkAllTr).toContain('jsDelivr');
      expect(kvkkAllTr).toContain('Vercel');
      expect(kvkkAllTr).toContain('IndexedDB');
      expect(kvkkAllTr).toContain('rasyon-db');
      expect(kvkkAllTr).toContain('localStorage');

      // Bu projede OLMAYAN servisler yazılmamalı
      expect(kvkkAllTr).not.toContain('Firebase');
      expect(kvkkAllTr).not.toContain('Firestore');
      expect(kvkkAllTr).not.toContain('Cloudflare');
      expect(kvkkAllTr).not.toContain('OpenStreetMap');
      expect(kvkkAllTr).not.toContain('Esri');
      expect(kvkkAllTr).not.toContain('Sentinel-2');
      expect(kvkkAllTr).not.toContain('Android APK');
    });

    it('Kullanım Koşulları süt sığırı / veterinerlik / zootekni alanına özel sorumluluk reddi içerir', () => {
      expect(termsAllTr).toContain('Veteriner Hekim');
      expect(termsAllTr).toContain('Zooteknist');
      expect(termsAllTr).toContain('NRC 2001');
      expect(termsAllTr).toContain('NASEM 2021');
      expect(termsAllTr).toContain('CNCPS v6.5');
      expect(termsAllTr).toContain('INRA 2018');
      expect(termsAllTr).toContain('GLPK');
      expect(termsAllTr).toContain('AS-IS');
      expect(termsAllTr).toContain('Türkiye Cumhuriyeti hukukuna');
    });
  });

  describe('Statik Herkese Açık Yasal Sayfalar & Vercel Önbellek Yapılandırması', () => {
    const privacyPath = resolve(APP_ROOT, 'public/gizlilik.html');
    const termsPath = resolve(APP_ROOT, 'public/kullanim-kosullari.html');
    const vercelPath = resolve(APP_ROOT, 'vercel.json');

    it('public/gizlilik.html ve public/kullanim-kosullari.html mevcuttur ve harici script/font içermez', () => {
      expect(existsSync(privacyPath)).toBe(true);
      expect(existsSync(termsPath)).toBe(true);

      const privacyHtml = readFileSync(privacyPath, 'utf8');
      const termsHtml = readFileSync(termsPath, 'utf8');

      for (const html of [privacyHtml, termsHtml]) {
        expect(html).toContain('<!doctype html>');
        expect(html).toContain('Barış Özkan');
        expect(html).toContain('rasyometri@gmail.com');
        expect(html).toContain(`Sürüm ${LEGAL_POLICY_VERSION}`);
        expect(html).not.toMatch(/<script/i);
        expect(html).not.toMatch(/fonts\.googleapis\.com/i);
      }

      expect(privacyHtml).toContain('href="/kullanim-kosullari.html"');
      expect(privacyHtml).toContain('href="/"');
      expect(privacyHtml).toContain('Supabase');
      expect(privacyHtml).toContain('DeepSeek');
      expect(privacyHtml).not.toContain('Firebase');

      expect(termsHtml).toContain('href="/gizlilik.html"');
      expect(termsHtml).toContain('href="/"');
      expect(termsHtml).toContain('Veteriner Hekim');
    });

    it('vercel.json statik yasal sayfalar için no-cache başlığı tanımlar', () => {
      expect(existsSync(vercelPath)).toBe(true);
      const vercelCfg = JSON.parse(readFileSync(vercelPath, 'utf8'));
      const headerEntry = vercelCfg.headers.find(h =>
        h.source.includes('gizlilik') && h.source.includes('kullanim-kosullari')
      );
      expect(headerEntry).toBeDefined();
      const cacheControl = headerEntry.headers.find(h => h.key === 'Cache-Control');
      expect(cacheControl?.value).toBe('no-cache, no-store, must-revalidate');
    });
  });

  describe('UI Kuralları: Auth, Ayarlar ve Çerez Pop-up Kontrolü', () => {
    it('authPanel.js Aydınlatma Metni ile Kullanım Koşulları onay kutusunu ayırır ve kutu başlangıçta boştur', () => {
      const authSrc = readFileSync(resolve(APP_ROOT, 'src/ui/components/authPanel.js'), 'utf8');
      expect(authSrc).toContain('data-testid="kvkk-disclosure-notice"');
      expect(authSrc).toContain('data-testid="terms-consent-box"');
      expect(authSrc).toContain('let termsChecked = false;');
      expect(authSrc).toContain('id="auth-terms-checkbox"');
      // Kayıtsız devam butonu onay kutusuna kilitlenmez
      const guestBtnLine = authSrc.match(/id="auth-continue-guest"[^>]*/)?.[0] || '';
      expect(guestBtnLine).not.toContain('disabled');
    });

    it('settingsPanel.js İletişim kartında kişisel ad yerine yalnızca e-posta gösterir ve ayrı KVKK/Koşullar butonları sunar', () => {
      const settingsSrc = readFileSync(resolve(APP_ROOT, 'src/ui/components/settingsPanel.js'), 'utf8');
      expect(settingsSrc).toContain('id="contact-settings-card"');
      expect(settingsSrc).toContain('SUPPORT_CONTACT_EMAIL');
      expect(settingsSrc).not.toContain('Barış Özkan');
      expect(settingsSrc).not.toContain('DATA_CONTROLLER_NAME');
      expect(settingsSrc).toContain('id="set-open-kvkk"');
      expect(settingsSrc).toContain('id="set-open-terms"');
      expect(settingsSrc).toContain("openLegalModal('kvkk')");
      expect(settingsSrc).toContain("openLegalModal('terms')");
    });

    it('app.js analitik/reklam çerezi olmadığı için açılışta çerez onay pop-up çağırmaz', () => {
      const appSrc = readFileSync(resolve(APP_ROOT, 'src/ui/app.js'), 'utf8');
      expect(appSrc).not.toContain('initCookieBanner(');
    });
  });
});
