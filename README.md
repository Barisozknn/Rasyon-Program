<div align="center">

# 🐄 RasyoMetri

### Gelişmiş Rasyon Optimizasyon ve Çiftlik Yönetim Sistemi

**Süt sığırları için NRC 2001, NASEM 2021, CNCPS v6.5 ve INRA 2018 tabanlı,  
Supabase Edge Functions ve GLPK doğrusal programlama motoru ile çalışan,  
bulut tabanlı modern rasyon ve sürü yönetim sistemi.**

[![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend%20%26%20RLS-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)
[![Tests](https://img.shields.io/badge/Vitest-1222%20Passed-green?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)
[![PWA](https://img.shields.io/badge/PWA-Ready-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)](https://web.dev/progressive-web-apps)
[![Vercel](https://img.shields.io/badge/Vercel-Deployed-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://rasyometri.com)
[![Domain](https://img.shields.io/badge/Domain-rasyometri.com-0284c7?style=for-the-badge&logo=googlechrome&logoColor=white)](https://rasyometri.com)

**[🌐 Canlı Kullanım: rasyometri.com →](https://rasyometri.com)**

</div>

---

## 📸 Ekran Görüntüleri

<table>
  <tr>
    <td align="center"><b>🏠 Ana Sayfa & Özet Paneller</b></td>
    <td align="center"><b>⚖️ Rasyon Kurucu (LP Optimizasyon)</b></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/01_anasayfa.png" alt="Ana Sayfa" width="480"/></td>
    <td><img src="docs/screenshots/02_rasyon.png" alt="Rasyon Kurucu" width="480"/></td>
  </tr>
  <tr>
    <td align="center"><b>🌾 Yem Veritabanı & Fiyat Takibi</b></td>
    <td align="center"><b>📊 Analiz, Raporlar & Grafikler</b></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/03_yemler.png" alt="Yem Veritabanı" width="480"/></td>
    <td><img src="docs/screenshots/04_sonuclar.png" alt="Sonuçlar" width="480"/></td>
  </tr>
</table>

---

## ✨ Temel Özellikler

### 🧬 Bilimsel Besleme & Optimizasyon Motoru
- **4 Büyük Besleme Standardı:** NRC 2001, NASEM 2021, CNCPS v6.5 ve INRA 2018 (Fransa) gereksinim, sindirim dinamikleri ve rumen doluluk (UEL) modelleri.
- **INRA 2018 Avrupa Standardı:** Doğrudan UFL (enerji), PDIE/PDIN (bağırsakta sindirilebilir gerçek protein) ve UEL (rumen doluluk kapasitesi) kısıtlarıyla LP rasyon optimizasyonu ve detaylı Avrupa besleme raporu.
- **GLPK.js Web Worker:** Ana tarayıcı iş parçacığını (UI) dondurmadan arka planda çalışan yüksek performanslı doğrusal programlama (Linear Programming) çözücüsü.
- **Kapsamlı Besin Maddesi Analizi:**
  - Kuru Madde Tüketimi (DMI) tahmin algoritmaları,
  - Net Enerji Laktasyon (NEL) ve Metabolize Olabilir Protein (MP),
  - RDP / RUP dengesi ve mikrobiyal protein sentezi,
  - Rumen sağlığı, peNDF (fiziksel etkili NDF) ve asidoz riski değerlendirmesi,
  - DCAD (Diyet Katyon-Anyon Farkı) hesaplamaları,
  - Amino asit dengesi (Lizin ve Metiyonin hedefleri),
  - Enterik metan ($CH_4$) emisyon tahmini ve Sıcaklık-Nem İndeksi (THI) ısı stresi düzeltmeleri.
- **Esnek Kısıtlar & Hata Teşhisi:** Çözümsüz kalan rasyonlar için otomatik gevşetme ve kök neden analiz motoru (Infeasibility Diagnosis).

### 💎 Freemium & PRO Lisans Yönetimi (PostgreSQL RLS & Trigger Güvenceli)
- **Ücretsiz Plan (Free):**
  - En fazla 3 Hayvan Profili ve 3 Sürü Grubu (PostgreSQL trigger seviyesinde %100 backend kontrollü kota).
  - Günlük 3 optimizasyon çözümü (Backend RPC limit denetimi).
  - Standart PDF ve Excel rapor dışa aktarımı.
- **PRO Plan:**
  - Sınırsız hayvan profili ve sınırsız sürü grubu.
  - Sınırsız rasyon optimizasyon çözümü.
  - Çiftlik bazlı detaylı stok takibi ve günlük TMR mikser yükleme ihtiyacı planlaması.
  - PRO rozetli, tam detaylı ve profesyonel PDF / Excel dışa aktarımları.
  - Yapay Zeka (AI) besleme asistanı ile sınırsız etkileşim.

### 🔒 Güvenli Kimlik Doğrulama & Katı Giriş Kapısı (Strict Auth Gate)
- Supabase Auth altyapısı ile güvenli e-posta, şifre ve 6 haneli OTP doğrulama sistemi.
- Oturum açılmadığında veya hesaptan çıkış yapıldığında yetkisiz kullanımı önleyen kapatılamaz zorunlu giriş ekranı.
- İlk kez üye olan veya giriş yapan kullanıcılar için oturum tamamlandıktan sonra devreye giren 8 adımlı interaktif Tanıtım Turu (Onboarding Wizard).

### 🚜 Çiftlik & Sürü Yönetimi
- **Çoklu Çiftlik Desteği:** Farklı çiftlikler arasında tek tıkla geçiş yapabilme.
- **Sürü Hesaplama Kapsamı:** Dashboard üzerinde sadece sağmallar veya kuru dönemler dahil hesaplama filtreleme seçenekleri.
- **Sürü Grupları:** Sağmal, kuru dönem (far-off / close-up) ve düve gruplarının ayrı ayrı yönetimi.
- **Saha Gözlem Modülü:** Dışkı puanlama ve Vücut Kondisyon Skoru (BCS) kayıt ve trend takibi.
- **Ekonomik Değerlendirme:** Günlük yem maliyeti, litre süt başına yem gideri ve IOFC (Yem Maliyeti Sonrası Gelir) analizi.

### 💡 Uzman Bilimsel Tavsiyeler (Recommendations)
- NASEM 2021 ve NRC 2001 kılavuzluğunda kategorize edilmiş akademik uzman tavsiyeleri:
  - Kuru Dönem ve Geçiş Beslemesi stratejileri,
  - Laktasyon rasyonu ve pik süt optimizasyonu,
  - Rumen sağlığı, peNDF dengesi ve asidoz koruması,
  - Barınak refahı, su tüketimi, buzağı ve düve yetiştirme prensipleri.

### ✨ Yapay Zeka (AI) Asistanı
- Rasyondaki besin maddesi açıklarını tespit eden ve alternatif yem önerileri sunan yapay zeka danışmanı.
- Çiftlik verimliliğini artırmaya yönelik akıllı yemleme stratejileri ve 22 sistem fonksiyonunu tetikleme yeteneği.

### 📈 Profesyonel Raporlama & Dışa Aktarma
- **Gelişmiş Excel (`xlsx-js-style`):** Renkli başlıklar, zebra satır stilleri, otomatik sütun genişlikleri ve formüllü tablolar.
- **Vektörel PDF (`jspdf` + `jspdf-autotable`):** Rasyon reçetesi, besin maddesi yeterlilik yüzdeleri, sürü dağılımı ve çiftlik özetlerini içeren baskıya hazır raporlar.

### 🌐 Bulut Mimarisi & Supabase Edge Functions
- **Edge Functions ile Güvenli İşlemler:**
  - Rasyon optimizasyonu (`solve-ration`),
  - PDF ve Excel rapor derleme motorları (`export-pdf`, `export-excel`),
  - Yapay Zeka besleme danışmanı (`ask-ai`),
  doğrudan Supabase Edge Functions üzerinde sunucu tarafında çalıştırılır ve lisans/kota kontrolü yapılır.
- **PWA Hibrit Altyapısı (Hızlı Önbellek):** Uygulama arayüzü (app shell), yazı tipleri ve statik varlıklar Service Worker tarafından önbelleğe alınarak tarayıcıda ultra hızlı açılır.
- **Yerel Taslak & Veri Eşitleme:** Hayvan profilleri, yem kütüphanesi ve rasyon taslakları tarayıcıda (`IndexedDB`) hızlı yerel erişim için tutulurken, değişiklikler arka planda Supabase veritabanıyla otomatik senkronize edilir.

### ⚖️ Hukuki Uyumluluk, KVKK & Çerez Şeffaflığı
- **Zorunlu Teknik Depolama Bildirimi:** Reklam veya izleme çerezi barındırmayan, sadece oturum ve çevrimdışı çalışma için gerekli depolama araçlarını açıklayan modern çerez bandı.
- **4 Sekmeli Hukuki Metinler:** Kullanım Koşulları (Veterinerlik Karar Destek Sorumluluk Reddi), Gizlilik & KVKK Aydınlatma Metni (Yapay Zeka veri güvencesiyle), Çerez Politikası ve PRO Lisans Satış & İade Koşulları (6502 Sayılı Tüketici Kanunu uyumlu).
- **Entegre Erişim Noktaları:** Giriş/kayıt formu, PRO lisans modalı ve ayarlar paneli üzerinden tek tıkla incelenebilen şeffaf yasal bağlantılar.

### 🌍 Çoklu Dil Desteği (i18n)
- Türkçe ve İngilizce (TR/EN) dillerine tam uyumlu, dinamik yerelleştirme altyapısı.

---

## 🏗️ Sistem Mimarisi

```text
RasyoMetri
├── UI Katmanı (PWA Shell / Vanilla JS Components)
│   ├── Dashboard, AnimalForm, FeedDatabase, RationBuilder, ResultsPanel
│   ├── HerdBatchPanel, FarmSwitcher, PriceManager, ObservationsPanel
│   └── AiAssistantPanel, RecommendationsPanel, SettingsPanel, AuthPanel, Onboarding, CookieBanner, LegalModal
├── Sunucu & Edge Functions Motoru (Supabase Backend)
│   ├── solve-ration (Yetki, kota ve sunucu tabanlı rasyon optimizasyon servisi)
│   ├── export-pdf & export-excel (Lisanslı ve stilize rapor derleyiciler)
│   └── ask-ai (Yapay Zeka besleme danışmanı servisi)
├── Besleme & Matematik Kütüphanesi
│   ├── CNCPS v6.5, NRC 2001, NASEM 2021 ve INRA 2018 Kütüphaneleri
│   ├── Rumen Sağlığı, DMI, peNDF, DCAD, Amino Asit ve Metan Hesaplayıcıları
│   └── Infeasibility Diagnosis (Çözümsüzlük Analizi)
├── Veri & Senkronizasyon Katmanı
│   ├── Supabase Backend (PostgreSQL, Auth, RLS Güvenlik Kuralları & Trigger'lar)
│   ├── SyncManager (Çift yönlü senkronizasyon ve veri uzlaştırma)
│   └── IndexedDB / idb (Yerel taslak önbelleği ve anlık arayüz hızı)
```

---

## 🛠️ Teknoloji Yığını

| Alan | Kullanılan Teknolojiler |
|------|-------------------------|
| **Frontend Çekirdeği** | Vanilla JavaScript (ES6+ Modules), HTML5, Modern CSS (Design Tokens) |
| **Derleme & Paketleme** | [Vite 5](https://vitejs.dev/) & [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) |
| **Sunucu & Edge Functions** | [Supabase Edge Functions](https://supabase.com/docs/guides/functions) (Deno / TypeScript) |
| **Veritabanı & Bulut** | [Supabase](https://supabase.com/) (PostgreSQL, Row Level Security, RPC & Triggers) |
| **Matematik & Optimizasyon** | [glpk.js](https://github.com/jvail/glpk.js/) (LP Simplex Motoru) |
| **Yerel Önbellek** | IndexedDB via [`idb`](https://github.com/jakearchibald/idb) |
| **Grafikler & İkonlar** | [Chart.js 4](https://www.chartjs.org/) & [Tabler Icons](https://tabler-icons.io/) |
| **Yazı Tipleri** | `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` |
| **Raporlama Çıktıları** | [jsPDF](https://github.com/parallax/jsPDF), [jspdf-autotable](https://github.com/simonbengtsson/jsPDF-AutoTable), [xlsx-js-style](https://github.com/SheetJSDev/xlsx-js-style) |
| **Metin & Güvenlik** | [marked](https://github.com/markedjs/marked), [DOMPurify](https://github.com/cure53/DOMPurify) |
| **Test Çerçevesi** | [Vitest](https://vitest.dev/) (64 test dosyası, 1222 test senaryosu) |

---

## 🚀 Hızlı Başlangıç

### Gereksinimler
- **Node.js:** v18.0.0 veya üzeri
- **npm:** v9.0.0 veya üzeri

### 1. Projeyi Klonlayın
```bash
git clone https://github.com/Barisozknn/Rasyon-Program.git
cd Rasyon-Program/rasyon-app
```

### 2. Bağımlılıkları Yükleyin
```bash
npm install
```

### 3. Çevre Değişkenlerini Tanımlayın
`rasyon-app` dizininde bir `.env` dosyası oluşturun (`.env.example` dosyasını referans alabilirsiniz):
```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_AI_API_KEY=your-gemini-or-openai-api-key
```

### 4. Geliştirme Sunucusunu Başlatın
```bash
npm run dev
```
Tarayıcınızda `http://localhost:5173` adresine giderek uygulamayı kullanmaya başlayabilirsiniz.

### 5. Üretim Derlemesi (Production Build)
```bash
npm run build
npm run preview
```

### 6. Testleri Çalıştırma
Tüm algoritmaları, optimizasyon modellerini ve veri bütünlüğünü doğrulamak için:
```bash
npm test
```
*İzleme modunda çalıştırmak için:* `npm run test:watch`  
*Kapsam raporu almak için:* `npm run test:coverage`

---

## 📱 PWA (Aşamalı Web Uygulaması) Olarak Kurulum

RasyoMetri, internet tarayıcısı üzerinden masaüstü ve mobil cihazlara yerel bir uygulama gibi yüklenebilir:

- **Hızlı Başlatma & Önbellek:** Arayüz kabuğu (app shell), yazı tipleri ve statik varlıklar Service Worker tarafından önbelleğe alınarak ultra hızlı açılış sağlar.
- **Bulut & Edge Functions Gereksinimi:** Rasyon optimizasyonu, PRO PDF/Excel dışa aktarımı ve AI asistanı; lisans doğrulaması, kota takibi ve sunucu güvenliği nedeniyle internet bağlantısı ile Supabase Edge Functions üzerinden yürütülür.

- **Windows / macOS / Linux:** Chrome / Edge adres çubuğunun sağındaki **"Yükle"** simgesine tıklayın.
- **Android:** Chrome → Menü (üç nokta) → **"Ana Ekrana Ekle"** veya **"Uygulamayı Yükle"**.
- **iOS (iPhone / iPad):** Safari → Paylaş butonu → **"Ana Ekrana Ekle"**.

---

## 🧪 Test Kapsamı ve Kalite Güvencesi

RasyoMetri, hayvan besleme biliminde kritik olan hesaplama doğruluğunu garanti altına almak amacıyla **64 test dosyasında toplam 1222 adet birim ve entegrasyon testi** ile sürekli denetlenir:
- NRC 2001, NASEM 2021, CNCPS v6.5 ve INRA 2018 (UFL/PDIE/PDIN/UEL) matematik modelleri ve LP optimizasyon entegrasyonu
- Rasyon çözücü optimizasyon kısıtları, duyarlılık analizi ve soft constraints
- IndexedDB CRUD işlemleri, veri göçleri (UUID migration) ve yedekleme mekanizmaları
- Supabase adaptörü, RLS kural uyumu ve çift yönlü senkronizasyon motoru
- Çerez bilgilendirme bandı, 4 sekmeli yasal metinler modalı ve giriş/PRO entegrasyon testleri
- Türkçe ve İngilizce sözlük eksiksizlik ve i18n entegrasyon doğrulaması

---

## 📄 Lisans & Katkı

Bu proje lisanslıdır. Tüm hakları saklıdır.  
Öneri, geri bildirim ve hata bildirimleriniz için GitHub üzerinden [Issue](https://github.com/Barisozknn/Rasyon-Program/issues) açabilirsiniz.

---

<div align="center">
  <sub>🐄 RasyoMetri — Bilimsel Besleme, Akıllı Optimizasyon ve Sürü Yönetimi</sub>
</div>
