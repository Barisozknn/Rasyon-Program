<div align="center">

# 🐄 RasyoMetri

### Gelişmiş Rasyon Optimizasyon ve Çiftlik Yönetim Sistemi

**Süt sığırları için NRC 2001, NASEM 2021, CNCPS v6.5 ve INRA 2018 tabanlı,  
GLPK doğrusal programlama motoru, çevrimdışı PWA desteği ve isteğe bağlı bulut senkronizasyonu ile çalışan,  
tamamen ücretsiz modern rasyon ve sürü yönetim sistemi.**

[![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Backend%20%26%20RLS-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com)
[![Tests](https://img.shields.io/badge/Vitest-1288%20Passed-green?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)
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

### 🆓 Tamamen Ücretsiz ve Sınırsız Kullanım
- **Sınırsız Bilimsel Motorlar & Optimizasyon:** NRC 2001, NASEM 2021, CNCPS v6.5 ve INRA 2018 modelleri ile sınırsız doğrusal rasyon optimizasyonu.
- **Sınırsız Çiftlik, Sürü ve Kayıt:** Çoklu çiftlik (danışman modu), sınırsız hayvan profili, sürü grubu, kayıtlı rasyon, özel yem, toplu CSV/Excel yem içe aktarma ve saha gözlem geçmişi.
- **Filigransız Profesyonel Raporlar:** Tam Türkçe font destekli (`DejaVuSans`) PDF ve renkli/zebra desenli çok sekmeli Excel raporları doğrudan tarayıcıda ve çevrimdışı olarak üretilir.
- **İsteğe Bağlı Bulut Hesabı & Misafir Modu:** Uygulama **Kaydolmadan Devam Et** seçeneğiyle giriş gerektirmeden cihazınızda yerel ve çevrimdışı olarak tam kapasite çalışır; dileyen kullanıcılar Supabase Auth (e-posta + şifre + 6 haneli OTP) ile ücretsiz hesap açıp verilerini cihazlar arasında senkronize edebilir.
- **8 Adımlı Tanıtım Turu (Onboarding Wizard):** İlk ziyarette uygulamayı hızlıca tanıtan interaktif rehber.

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
- Aktivasyon kodu gerektirmeden ücretsiz bulut hesabıyla **kullanıcı başına günlük 20 soru** hakkı (Supabase `ask-ai` Edge Function üzerinden güvenli takip).

### 📈 Profesyonel Raporlama & Dışa Aktarma
- **Gelişmiş Excel (`xlsx-js-style`):** Renkli başlıklar, zebra satır stilleri, otomatik sütun genişlikleri ve formüllü tablolar.
- **Vektörel PDF (`jspdf` + `jspdf-autotable`):** Rasyon reçetesi, besin maddesi yeterlilik yüzdeleri, sürü dağılımı ve çiftlik özetlerini içeren baskıya hazır raporlar.

### 🌐 Çevrimdışı Öncelikli (Local-First) PWA & Bulut Mimarisi
- **Yerel Çalışma & Hız:** Rasyon optimizasyonu (`glpk.js` Web Worker), PDF/Excel raporlama (`jsPDF`, `xlsx-js-style`) ve tüm veri yönetimi tarayıcıda yerel olarak ve internet olmadan da çalışır.
- **İsteğe Bağlı Bulut Senkronizasyonu:** Hesabıyla giriş yapan kullanıcıların çiftlik, profil, rasyon ve gözlem kayıtları arka planda Supabase PostgreSQL (RLS korumalı) ile otomatik senkronize edilir.
- **AI Asistan Sunucu Servisi:** Yapay zeka danışmanı (`ask-ai`), API anahtarı güvenliği ve kullanıcı başına günlük 20 soru limitinin takibi için Supabase Edge Function üzerinde çalıştırılır.

### ⚖️ Hukuki Uyumluluk, KVKK & Çerez Şeffaflığı
- **Zorunlu Teknik Depolama Bildirimi:** Reklam veya izleme çerezi barındırmayan, sadece oturum ve çevrimdışı çalışma için gerekli depolama araçlarını açıklayan modern çerez bandı.
- **3 Sekmeli Hukuki Metinler:** Kullanım Koşulları (Veterinerlik Karar Destek Sorumluluk Reddi), Gizlilik & KVKK Aydınlatma Metni (Yapay Zeka veri güvencesiyle) ve Çerez Politikası.
- **Entegre Erişim Noktaları:** Giriş/kayıt formu, çerez bandı ve ayarlar paneli üzerinden tek tıkla incelenebilen şeffaf yasal bağlantılar.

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
│   └── ask-ai (Yapay Zeka besleme danışmanı ve kullanıcı başına günlük 20 soru kota servisi)
├── Besleme, Optimizasyon & Raporlama Kütüphanesi (Yerel / Offline)
│   ├── CNCPS v6.5, NRC 2001, NASEM 2021 ve INRA 2018 Kütüphaneleri
│   ├── GLPK.js Web Worker, Rumen Sağlığı, DMI, peNDF, DCAD, Amino Asit ve Metan Hesaplayıcıları
│   └── Infeasibility Diagnosis + Filigransız PDF & Renkli Excel Üreteçleri
├── Veri & Senkronizasyon Katmanı
│   ├── IndexedDB / idb (Yerel öncelikli veritabanı — girişsiz ve çevrimdışı tam çalışma)
│   └── Supabase Backend (İsteğe bağlı Auth, PostgreSQL RLS ve çift yönlü SyncManager)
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
| **Test Çerçevesi** | [Vitest](https://vitest.dev/) (68 test dosyası, 1288 test senaryosu) |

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

- **Tam Çevrimdışı Çalışma & Önbellek:** Uygulama kabuğu (app shell), yazı tipleri, GLPK optimizasyon motoru ve PDF/Excel rapor üreteçleri yerel olarak çalışır; internetsiz ortamda bile rasyon hesaplayıp rapor alabilirsiniz.
- **Bulut & AI Asistan:** Cihazlar arası senkronizasyon ve günlük 20 soru haklı AI Asistan özellikleri internet bağlantısı ve ücretsiz Supabase hesabıyla kullanılır.

- **Windows / macOS / Linux:** Chrome / Edge adres çubuğunun sağındaki **"Yükle"** simgesine tıklayın.
- **Android:** Chrome → Menü (üç nokta) → **"Ana Ekrana Ekle"** veya **"Uygulamayı Yükle"**.
- **iOS (iPhone / iPad):** Safari → Paylaş butonu → **"Ana Ekrana Ekle"**.

---

## 🧪 Test Kapsamı ve Kalite Güvencesi

RasyoMetri, hayvan besleme biliminde kritik olan hesaplama doğruluğunu garanti altına almak amacıyla **68 test dosyasında toplam 1288 adet birim ve entegrasyon testi** ile sürekli denetlenir:
- NRC 2001, NASEM 2021, CNCPS v6.5 ve INRA 2018 (UFL/PDIE/PDIN/UEL) matematik modelleri ve LP optimizasyon entegrasyonu
- Rasyon çözücü optimizasyon kısıtları, duyarlılık analizi ve soft constraints
- IndexedDB CRUD işlemleri, veri göçleri (UUID migration) ve yedekleme mekanizmaları
- Supabase adaptörü, RLS kural uyumu ve çift yönlü senkronizasyon motoru
- Çerez bilgilendirme bandı, 3 sekmeli yasal metinler modalı ve AI günlük 20 soru kotası doğrulaması
- Türkçe ve İngilizce sözlük eksiksizlik ve i18n entegrasyon doğrulaması

---

## 📄 Lisans & Katkı

Bu proje lisanslıdır. Tüm hakları saklıdır.  
Öneri, geri bildirim ve hata bildirimleriniz için GitHub üzerinden [Issue](https://github.com/Barisozknn/Rasyon-Program/issues) açabilirsiniz.

---

<div align="center">
  <sub>🐄 RasyoMetri — Bilimsel Besleme, Akıllı Optimizasyon ve Sürü Yönetimi</sub>
</div>
