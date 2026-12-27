/**
 * RasyoMetri — Yasal Metinler, KVKK Aydınlatma ve Kullanım Koşulları Onay Deposu
 *
 * 6698 sayılı KVKK m. 10'a uygun Aydınlatma Metni (Çerez/Yerel Depolama dâhil)
 * ve süt sığırcılığı / hayvan besleme alanına özel Kullanım Koşulları &
 * Sorumluluk Reddi metinlerinin tek kaynağıdır.
 *
 * Not: Veri sorumlusu adı (Barış Özkan) yalnızca KVKK ve yasal metinlerde yer alır;
 * Ayarlar > İletişim & Destek kartında yalnızca destek e-postası gösterilir.
 */

export const LEGAL_CONSENT_STORAGE_KEY = 'rasyometri_terms_consent_v1';
export const LEGAL_POLICY_VERSION = '2026.1';

export const DATA_CONTROLLER_NAME = 'Barış Özkan';
export const DATA_CONTROLLER_TITLE =
  'Barış Özkan (RasyoMetri Bireysel Geliştiricisi — Türkiye)';
export const DATA_CONTROLLER_TITLE_EN =
  'Barış Özkan (RasyoMetri Individual Developer — Turkey)';
export const SUPPORT_CONTACT_EMAIL = 'rasyometri@gmail.com';
export const PUBLIC_SITE_URL = 'https://rasyometri.com';
export const LEGAL_PUBLIC_PRIVACY_PATH = '/gizlilik.html';
export const LEGAL_PUBLIC_TERMS_PATH = '/kullanim-kosullari.html';

// Test/Node ortamında localStorage erişilemezse bellek içi yedek
const _memoryConsent = new Map();

export const KVKK_DISCLOSURE_SECTIONS_TR = [
  {
    title: '1. Veri Sorumlusunun Kimliği ve İletişim',
    items: [
      `6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında veri sorumlusu: ${DATA_CONTROLLER_TITLE}.`,
      `KVKK kapsamındaki tüm başvurularınız, bilgi talepleriniz ve teknik destek için iletişim e-posta adresi: ${SUPPORT_CONTACT_EMAIL}.`,
      'RasyoMetri; süt sığırı yetiştiricileri, zooteknistler ve veteriner hekimlerin rasyon optimizasyonu, sürü yönetimi ve besleme analizi yapabilmesi amacıyla geliştirilmiş, ticari amaç gütmeyen ücretsiz bir web ve PWA (Aşamalı Web Uygulaması) yazılımıdır.',
    ],
  },
  {
    title: '2. İşlenen Kişisel Veriler ve Toplama Yöntemi',
    items: [
      'Hesap ve Kimlik Doğrulama Verileri: Yalnızca isteğe bağlı hesap oluşturmanız veya giriş yapmanız hâlinde e-posta adresiniz, tek yönlü şifrelenmiş parola kaydınız, e-posta doğrulama (6 haneli OTP) işlem kaydınız ve günlük yapay zekâ asistanı soru kota sayacınız (kullanıcı başına 10 soru/gün) işlenir. Kayıt sırasında ad-soyad, telefon numarası, T.C. kimlik numarası veya ödeme/kart bilgisi talep edilmez.',
      'Çiftlik, Sürü ve Rasyon Kayıtları: Kendi girdiğiniz çiftlik adı, isteğe bağlı danışman adı, isteğe bağlı çiftlik adresi ve enlem/boylam koordinatları, hayvan profilleri, sürü grupları, rasyon formülleri, özel yemler, yem fiyat geçmişi, saha gözlem kayıtları (süt verimi, BCS, idrar pH ve notlar), uygulama ayarları ve Yapay Zekâ Asistanı sohbet geçmişi.',
      'İsteğe Bağlı Konum ve Sesli Giriş: Ayarlar ekranında yalnızca "Konumumu Bul" düğmesine bastığınızda tarayıcınızdan alınan enlem/boylam koordinatları çiftlik profiline doldurulur (hava durumu / THI ısı stresi hesabı ve yaklaşık yer adı gösterimi için). Yapay Zekâ Asistanı ekranında mikrofon düğmesine bastığınızda ses-metin dönüşümü yalnızca tarayıcınızın konuşma tanıma servisi aracılığıyla metin kutusunu doldurmak için kullanılır; RasyoMetri ses kaydı tutmaz.',
      'Toplama Yöntemi: Veriler, rasyometri.com web sitesi ve PWA arayüzündeki formlar, cihaz içinde işlenen CSV/Excel/JSON dosya aktarımları ve isteğe bağlı bulut senkronizasyonu aracılığıyla elektronik ortamda ve otomatik yollarla toplanır.',
    ],
  },
  {
    title: '3. İşleme Amaçları ve Hukuki Sebepler (KVKK m. 5)',
    items: [
      'İsteğe bağlı kullanıcı hesabının oluşturulması, e-posta doğrulama ve oturum güvenliğinin sağlanması, cihazlar arası bulut senkronizasyonunun yürütülmesi ve günlük yapay zekâ asistanı soru kotasının takibi (KVKK m. 5/2-c: bir sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olması).',
      'Uygulamanın teknik güvenliğinin sağlanması, hata giderimi, kötüye kullanımın önlenmesi ve destek taleplerinin yanıtlanması (KVKK m. 5/2-f: ilgili kişinin temel hak ve özgürlüklerine zarar vermemek kaydıyla veri sorumlusunun meşru menfaati).',
      'Yetkili kamu kurum ve kuruluşlarından gelebilecek bağlayıcı yasal taleplerin karşılanması (KVKK m. 5/2-ç: veri sorumlusunun hukuki yükümlülüğünü yerine getirebilmesi).',
      'Bulut hesabı tamamen isteğe bağlıdır; "Kaydolmadan Devam Et" seçeneği ile tüm rasyon optimizasyonu (GLPK), bilimsel hesaplama ve PDF/Excel raporlama özelliklerini %100 kendi cihazınızda (buluta veri aktarmadan) kullanabilirsiniz.',
    ],
  },
  {
    title: '4. Saklanma Yeri, Alıcı Grupları ve Yurt Dışı Hizmet Sağlayıcıları (KVKK m. 8 & m. 9)',
    items: [
      'Kayıt Olmadan (Yerel) Kullanım: Tüm çiftlik, hayvan profili, rasyon, fiyat ve saha gözlemi kayıtlarınız yalnızca kendi cihazınızdaki tarayıcı IndexedDB (rasyon-db) ve localStorage deposunda saklanır; geliştiriciye veya yurt dışı bulut veritabanlarına aktarılmaz.',
      'Web Barındırma: Uygulama dosyaları Vercel Inc. (ABD / küresel CDN) altyapısı üzerinden sunulur.',
      'İsteğe Bağlı Bulut Hesabı ve Senkronizasyon: Hesap oluşturup giriş yaptığınızda kimlik doğrulama bilgileriniz, senkronize edilen çiftlik/sürü/rasyon/gözlem/özel yem/ayar kayıtlarınız (Row-Level Security ile yalnızca kendi hesabınıza izole edilerek) ve günlük AI kota sayacınız Supabase, Inc. (ABD / AB bulut altyapısı) üzerinde HTTPS/TLS şifrelemesiyle saklanır.',
      'İsteğe Bağlı Yapay Zekâ (AI) Asistanı: Yalnızca giriş yapmış kullanıcılar AI Asistan ekranında soru gönderdiğinde; mesaj metniniz, son sohbet geçmişiniz (en fazla 10 mesaj), aktif çiftlik/rasyon/profil özet fihristi ve soruyu yanıtlamak için çağrılan teknik rasyon/gözlem verileri Supabase Edge Function (ask-ai) üzerinden DeepSeek (api.deepseek.com — yurt dışı yapay zekâ hizmet sağlayıcısı) servisine iletilir. Hesap e-posta adresiniz, parolanız ve oturum belirteciniz DeepSeek servisine gönderilmez.',
      'Anonim Yardımcı Servisler (Yalnızca İlgili İşlemde): Hayvan Profili ekranında "Hava Durumunu Getir" butonuna bastığınızda yalnızca çiftlik enlem/boylam koordinatları kimlik bilginiz olmadan Open-Meteo (AB/İsviçre) servisine; Ayarlar ekranında koordinat bulunduğunda yaklaşık şehir/ülke adı çözümlemesi için yalnızca koordinatlar BigDataCloud servisine gönderilir. PDF raporu ilk kez çevrimiçi oluşturulduğunda Türkçe karakter destekli açık kaynak DejaVuSans yazı tipleri jsDelivr CDN üzerinden indirilir; PDF oluşturma işlemi tamamen cihazınızda gerçekleşir ve jsDelivr sunucularına kullanıcı verisi gönderilmez.',
      'Veri Minimizasyonu Uyarısı: Çiftlik adı, danışman adı, adres, saha gözlem notları ve Yapay Zekâ Asistanı mesajlarına üçüncü kişilere ait T.C. kimlik numarası, telefon numarası, kimlik belgesi veya özel nitelikli kişisel veriler eklememeniz gerekir.',
    ],
  },
  {
    title: '5. Çerezler (Cookies) ve Zorunlu Yerel Depolama Bilgilendirmesi',
    items: [
      'RasyoMetri reklam, pazarlama, profilleme veya üçüncü taraf izleme/analitik çerezi (Google Analytics, Meta Pixel vb.) kullanmaz.',
      'Yalnızca uygulamanın çevrimdışı çalışabilmesi, bilimsel/görünüm tercihlerinizin (dil, koyu/açık tema, birim sistemi, bilim modeli, aktif çiftlik, kullanım koşulları onay sürümü) hatırlanması ve isteğe bağlı hesap oturumunuzun açık kalması için zorunlu teknik tarayıcı depolaması kullanılır: IndexedDB (rasyon-db), localStorage ve PWA Service Worker önbelleği (Cache Storage).',
      'KVKK Çerez Uygulamaları Rehberi uyarınca yalnızca hizmetin çalışması için kesinlikle gerekli teknik depolama kullanıldığından ayrıca pazarlama veya analitik çerez rızası istenmemektedir; bu kayıtları dilediğiniz zaman Ayarlar ekranından veya tarayıcı ayarlarından temizleyebilirsiniz.',
    ],
  },
  {
    title: '6. Veri Saklama Süresi ve İmha',
    items: [
      'Cihaz içi yerel verileriniz siz silene, Ayarlar ekranındaki "Tüm Verileri Temizle" seçeneğini kullanana veya tarayıcı site verilerini temizleyene kadar cihazınızda kalır.',
      'Bulut hesabınızdaki veriler hesabınız aktif olduğu sürece saklanır. Hesap & Bulut penceresindeki "Bulut Verilerini Temizle" seçeneği Supabase üzerindeki tüm çiftlik/rasyon/gözlem kayıtlarınızı siler; "Hesabı Sil" seçeneği ise kullanıcı hesabınızı, Supabase veritabanındaki tüm ilişkili kayıtlarınızı (günlük AI kota kayıtları dâhil) ve bu cihazdaki yerel kayıtlarınızı kalıcı olarak imha eder.',
    ],
  },
  {
    title: '7. KVKK Madde 11 Kapsamındaki Haklarınız ve Başvuru Usulü',
    items: [
      '6698 sayılı KVKK m. 11 uyarınca; kişisel verilerinizin işlenip işlenmediğini öğrenme, işlenmişse buna ilişkin bilgi talep etme, işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme, yurt içinde veya yurt dışında aktarıldığı üçüncü kişileri bilme, eksik veya yanlış işlenmişse düzeltilmesini isteme, silinmesini veya yok edilmesini talep etme, yapılan işlemlerin aktarıldığı üçüncü kişilere bildirilmesini isteme, münhasıran otomatik sistemler vasıtasıyla analiz edilmesi suretiyle aleyhinize bir sonucun ortaya çıkmasına itiraz etme ve kanuna aykırı işleme sebebiyle zarara uğramanız hâlinde zararın giderilmesini talep etme haklarına sahipsiniz.',
      'Verilerinize doğrudan erişmek ve JSON formatında dışa aktarmak için Ayarlar → "Yedek İndir (JSON)", PDF/Excel raporları için Sonuçlar/Çiftlik ekranlarını; bulut verilerinizi veya hesabınızı anında silmek için Hesap & Bulut penceresini kullanabilirsiniz.',
      `Diğer tüm KVKK m. 11 başvurularınızı Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ'e uygun şekilde ${SUPPORT_CONTACT_EMAIL} adresine e-posta göndererek iletebilirsiniz; başvurularınız en geç 30 gün içinde ücretsiz olarak yanıtlanır.`,
    ],
  },
];

export const KVKK_DISCLOSURE_SECTIONS_EN = [
  {
    title: '1. Data Controller Identity & Contact',
    items: [
      `Data Controller under Turkish Personal Data Protection Law No. 6698 (KVKK): ${DATA_CONTROLLER_TITLE_EN}.`,
      `Contact email for all data protection (KVKK) requests and technical support: ${SUPPORT_CONTACT_EMAIL}.`,
      'RasyoMetri is a free, non-commercial web and PWA application developed for dairy farmers, animal nutritionists, and veterinarians to perform ration optimization, herd management, and nutritional analysis.',
    ],
  },
  {
    title: '2. Personal Data Processed & Collection Method',
    items: [
      'Account & Authentication Data: Only if you optionally create an account or sign in, your email address, one-way hashed password record, 6-digit email verification (OTP) log, and daily AI Assistant usage counter (10 questions/day per user) are processed. Full name, national ID, phone number, or payment details are never requested.',
      'Farm, Herd & Ration Records: User-entered farm name, optional advisor name, optional farm address and coordinates (latitude/longitude), animal profiles, herd groups, ration formulas, custom feeds, feed price history, field observations (milk yield, BCS, urine pH, notes), app preferences, and AI Assistant chat history.',
      'Optional Location & Voice Input: Only when you explicitly click "Find My Location" in Settings does the browser provide latitude/longitude coordinates to populate the farm profile (used for weather/THI calculation and approximate place name lookup). Clicking the microphone button in AI Assistant uses your browser speech recognition solely to fill the text input; RasyoMetri does not store audio recordings.',
      'Collection Method: Data is collected electronically and automatically through forms on rasyometri.com (web/PWA), local browser-side CSV/Excel/JSON imports, and optional cloud synchronization.',
    ],
  },
  {
    title: '3. Processing Purposes & Legal Grounds (KVKK Art. 5)',
    items: [
      'Creating optional accounts, managing OTP verification and session security, synchronizing records across devices, and enforcing the daily AI Assistant quota (KVKK Art. 5/2-c: directly necessary for entering into or performing a contract).',
      'Ensuring technical security, troubleshooting, abuse prevention, and responding to support requests (KVKK Art. 5/2-f: legitimate interest of the data controller without harming fundamental rights and freedoms).',
      'Fulfilling binding legal requests from competent public authorities (KVKK Art. 5/2-ç: legal obligation).',
      'Cloud sign-in is completely optional; using "Continue Without Signing Up", you can run all ration optimization (GLPK), nutritional calculations, and PDF/Excel exports 100% locally on your device without cloud data transfer.',
    ],
  },
  {
    title: '4. Storage Location, Recipients & Cross-Border Service Providers (KVKK Art. 8 & 9)',
    items: [
      'Local-Only Usage (Guest Mode): All farm, profile, ration, price, and observation records stay strictly on your own device in browser IndexedDB (rasyon-db) and localStorage; nothing is sent to the developer or cloud databases.',
      'Web Hosting: Static application assets are delivered via Vercel Inc. (US / global CDN).',
      'Optional Cloud Account & Sync: When signed in, your authentication records, synced farm/herd/ration/observation/custom feed/settings data (isolated to your user ID via Row-Level Security), and daily AI quota counter are stored on Supabase, Inc. (US / EU cloud infrastructure) over HTTPS/TLS.',
      'Optional AI Assistant: Only when a signed-in user sends a message in AI Assistant, your prompt, recent conversation history (up to 10 messages), active farm/ration/profile index context, and technical tool results are sent via Supabase Edge Function (ask-ai) to DeepSeek (api.deepseek.com — external AI provider) solely to generate a reply. Your account email, password, and session token are NOT sent to DeepSeek.',
      'Anonymous Utility Services (On Action Only): Clicking "Fetch Weather" sends only farm latitude/longitude anonymously to Open-Meteo (EU/Switzerland); resolving a farm location label in Settings sends only coordinates anonymously to BigDataCloud; first-time online PDF generation downloads open-source DejaVuSans Turkish font files from jsDelivr CDN without sending any user/ration data (PDFs are generated 100% in your browser).',
      'Data Minimization Notice: Do not enter third-party personal identifiers (national ID numbers, phone numbers, identity documents, or special-category personal data) into farm/advisor/address fields, field notes, or AI Assistant prompts.',
    ],
  },
  {
    title: '5. Cookies & Strictly Necessary Local Storage',
    items: [
      'RasyoMetri does NOT use advertising, marketing, profiling, or third-party analytics/tracking cookies (such as Google Analytics or Meta Pixel).',
      'Only strictly necessary technical browser storage is used for offline capability, remembering preferences (language, light/dark theme, units, science system, active farm, terms acceptance version), and keeping optional sessions signed in: IndexedDB (rasyon-db), localStorage, and PWA Service Worker Cache Storage.',
      'Because only strictly necessary technical storage is used, no marketing or analytics cookie consent banner is required; you can clear local storage or cache anytime from Settings or your browser settings.',
    ],
  },
  {
    title: '6. Data Retention & Deletion',
    items: [
      'Local device data remains on your device until you delete it, use Settings → "Clear All Data", or clear browser site data.',
      'Cloud account data is retained while your account remains active. "Clear Cloud Data" in Account & Cloud deletes all your synced records in Supabase; "Delete Account" permanently deletes your user account, cascades deletion across all cloud database tables (including daily AI quota counters), and clears local records on this device.',
    ],
  },
  {
    title: '7. Your Rights Under KVKK Art. 11 & How to Apply',
    items: [
      'Under Article 11 of Law No. 6698 (KVKK), you have the right to learn whether your personal data is processed, request information if processed, learn the purpose and whether it is used accordingly, know domestic/foreign third parties to whom data is transferred, request rectification of incomplete/inaccurate data, request erasure/destruction, request notification of third parties, object to unfavorable outcomes of exclusively automated analysis, and claim compensation for unlawful processing.',
      'You can directly export all your data via Settings → "Download Backup (JSON)" (plus PDF/Excel reports) and delete your cloud data or account immediately from the Account & Cloud modal.',
      `For all other KVKK Art. 11 requests, email ${SUPPORT_CONTACT_EMAIL}; requests are answered free of charge within 30 days at the latest.`,
    ],
  },
];

export const TERMS_OF_USE_SECTIONS_TR = [
  {
    title: '1. Taraflar ve Hizmetin Niteliği',
    items: [
      `RasyoMetri web sitesi ve PWA uygulaması (${PUBLIC_SITE_URL}), ${DATA_CONTROLLER_TITLE} tarafından süt sığırı rasyon optimizasyonu, besin gereksinimi hesaplaması ve sürü takibi amacıyla ücretsiz sunulan dijital bir karar destek aracıdır.`,
      'Uygulamayı kullanarak veya isteğe bağlı hesap oluşturarak işbu Kullanım Koşulları ve Veterinerlik/Zootekni Sorumluluk Reddi metnini kabul etmiş sayılırsınız.',
    ],
  },
  {
    title: '2. Veteriner Hekimlik ve Zootekni Danışmanlığı Yerine Geçmez (Sorumluluk Reddi)',
    items: [
      'Uygulamadaki NRC 2001, NASEM 2021, CNCPS v6.5 ve INRA 2018 besin gereksinimi modelleri, GLPK doğrusal programlama rasyon formülleri, kuru dönem / geçiş (DCAD) hedefleri, rumen sağlığı / asidoz / ketozis / süt humması risk uyarıları, mikotoksin ve silaj kalite göstergeleri, ısı stresi (THI) ve enterik metan (CH₄) tahminleri akademik literatüre dayalı yalnızca karar destek ve bilgilendirme amaçlı hesaplamalardır.',
      'Hiçbir çıktı; yetkili bir Veteriner Hekimin klinik muayenesi, teşhisi, reçetesi veya bir Zooteknist / Hayvan Besleme Uzmanının saha değerlendirmesi ve laboratuvar yem analizi yerine geçmez.',
      'Sahada kullanılan yemlerin gerçek kuru madde ve besin içerikleri, küf/mikotoksin durumu ve hayvanların klinik sağlık durumu değişiklik gösterebilir. Yalnızca uygulama çıktılarına dayanılarak uygulanan rasyonlardan doğabilecek süt verimi kaybı, metabolik hastalık (asidoz, ketozis, hipokalsemi vb.), hayvan sağlığı zararı veya doğrudan/dolaylı maddi zararlardan geliştirici sorumlu tutulamaz.',
    ],
  },
  {
    title: '3. Yapay Zekâ (AI) Asistanı ve Ekonomik Hesaplamalar',
    items: [
      'İsteğe bağlı Yapay Zekâ Asistanı (günlük 10 soru limiti) büyük dil modeli çıktıları üretir; yapay zekâ yanıtları zaman zaman hatalı, eksik veya saha koşullarına uygun olmayan öneriler içerebilir. Yapay zekâ yanıtlarının doğrulanması ve uygulanması tamamen kullanıcının sorumluluğundadır.',
      'Günlük yem maliyeti, süt geliri ve IOFC (Yem Maliyeti Sonrası Gelir) analizleri tahmini işletme takip araçlarıdır; resmi muhasebe kaydı, mali müşavirlik beyanı veya ticari/finansal garanti niteliği taşımaz.',
    ],
  },
  {
    title: '4. "Olduğu Gibi" (AS-IS) Sunum ve Yedekleme Sorumluluğu',
    items: [
      'RasyoMetri ücretsiz olarak "olduğu gibi" (AS-IS) sunulur; kesintisiz çalışma, hatasızlık veya üçüncü taraf servislerin (Supabase, DeepSeek, Open-Meteo, BigDataCloud, jsDelivr, Vercel) sürekli erişilebilirliği garanti edilmez.',
      'Cihaz arızası, tarayıcı verilerinin/önbelleğinin silinmesi veya olası teknik kesintilere karşı verilerinizi Ayarlar → "Yedek İndir (JSON)" üzerinden düzenli aralıklarla yedeklemek kullanıcının kendi sorumluluğundadır.',
    ],
  },
  {
    title: '5. Kullanıcı İçerikleri, Hesap Güvenliği ve Yasaklı Kullanım',
    items: [
      'Uygulamaya girilen çiftlik, sürü, yem analizi, fiyat ve saha gözlemi kayıtlarının doğruluğundan ve hukuka uygunluğundan yalnızca kullanıcı sorumludur.',
      'Üçüncü kişilere ait kişisel verilerin (T.C. kimlik numarası, telefon vb.) veya hukuka aykırı/telif ihlalli içeriklerin sisteme ya da AI Asistan sohbetine girilmesi; otomatik tarama, günlük AI kota aşımı denemesi ve yetkisiz erişim girişimleri yasaktır.',
      'Hesap e-posta ve şifre gizliliğini korumak kullanıcının sorumluluğundadır.',
    ],
  },
  {
    title: '6. Fikri Mülkiyet ve Bilimsel / Açık Kaynak Atıfları',
    items: [
      'RasyoMetri arayüz tasarımı, marka adı ve özgün yazılım kodları geliştiricisine aittir.',
      'Bilimsel referanslar ve açık kaynak/veri sağlayıcı atıfları: NRC (2001) Nutrient Requirements of Dairy Cattle, NASEM (2021) Nutrient Requirements of Dairy Cattle (8th rev. ed.), INRA (2018) Feeding System for Ruminants, CNCPS v6.5 (Cornell University), GLPK (GNU Linear Programming Kit), Open-Meteo, BigDataCloud ve DejaVu Fonts.',
    ],
  },
  {
    title: '7. Koşulların Güncellenmesi, İletişim ve Uygulanacak Hukuk',
    items: [
      `Geliştirici, işbu Kullanım Koşulları metnini mevzuat veya teknik gereksinimler doğrultusunda güncelleyebilir; önemli değişikliklerde güncel sürüm numarasıyla yeniden bilgilendirme yapılır. Güncel sürüme Ayarlar ekranından ve ${PUBLIC_SITE_URL}${LEGAL_PUBLIC_TERMS_PATH} adresinden her zaman erişilebilir.`,
      `İşbu koşullar Türkiye Cumhuriyeti hukukuna tabidir. Her türlü soru, teknik destek, hata bildirimi ve hukuki iletişim için: ${SUPPORT_CONTACT_EMAIL}.`,
    ],
  },
];

export const TERMS_OF_USE_SECTIONS_EN = [
  {
    title: '1. Parties & Nature of Service',
    items: [
      `The RasyoMetri web and PWA application (${PUBLIC_SITE_URL}) is a free digital decision-support tool provided by ${DATA_CONTROLLER_TITLE_EN} for dairy cattle ration optimization, nutrient requirement estimation, and herd tracking.`,
      'By using the application or creating an optional account, you accept these Terms of Use and Veterinary/Nutritional Disclaimer.',
    ],
  },
  {
    title: '2. Not Veterinary or Nutritional Consulting (Disclaimer)',
    items: [
      'NRC 2001, NASEM 2021, CNCPS v6.5, and INRA 2018 requirement calculations, GLPK linear programming ration formulas, dry/transition DCAD targets, rumen health/acidosis/ketosis/milk fever alerts, mycotoxin and silage quality indicators, heat stress (THI), and enteric methane (CH₄) estimates are academic decision-support calculations for informational purposes only.',
      'No output substitutes for clinical examination, diagnosis, or prescription by a licensed Veterinarian, nor field evaluation and laboratory feed analysis by an Animal Nutritionist.',
      'Actual on-farm feed dry matter, nutrient values, mold/mycotoxin levels, and clinical herd health vary. The developer cannot be held liable for milk yield drops, metabolic disorders (acidosis, ketosis, hypocalcemia, etc.), animal health loss, or direct/indirect financial damages arising from relying solely on app outputs.',
    ],
  },
  {
    title: '3. AI Assistant & Economic Estimates',
    items: [
      'The optional AI Assistant (10 questions/day limit) generates large language model outputs that may occasionally be inaccurate, incomplete, or unsuitable for specific farm conditions. Verifying and applying any AI suggestion is solely the user’s responsibility.',
      'Feed cost, milk revenue, and IOFC (Income Over Feed Cost) metrics are estimation tools and do not constitute official accounting records, tax filings, or financial guarantees.',
    ],
  },
  {
    title: '4. "As-Is" Provision & Backup Responsibility',
    items: [
      'RasyoMetri is provided free of charge on an "AS-IS" basis without warranty of uninterrupted uptime, error-free operation, or continuous availability of third-party services (Supabase, DeepSeek, Open-Meteo, BigDataCloud, jsDelivr, Vercel).',
      'Regularly backing up your data via Settings → "Download Backup (JSON)" against device failure, cleared browser data, or service interruptions is the user’s own responsibility.',
    ],
  },
  {
    title: '5. User Content, Account Security & Prohibited Use',
    items: [
      'You are solely responsible for the accuracy and lawfulness of farm, herd, feed, price, and observation records you enter.',
      'Entering third-party personal data (national ID numbers, phone numbers, etc.) or unlawful/infringing content into the app or AI chat, as well as automated scraping, quota-bypass attempts, or unauthorized access attempts, is strictly prohibited.',
      'Protecting the confidentiality of your account email and password is your responsibility.',
    ],
  },
  {
    title: '6. Intellectual Property & Scientific / Open-Source Attributions',
    items: [
      'RasyoMetri’s interface design, brand name, and original source code belong to its developer.',
      'Scientific references and open-source/data attributions: NRC (2001) Nutrient Requirements of Dairy Cattle, NASEM (2021) Nutrient Requirements of Dairy Cattle (8th rev. ed.), INRA (2018) Feeding System for Ruminants, CNCPS v6.5 (Cornell University), GLPK (GNU Linear Programming Kit), Open-Meteo, BigDataCloud, and DejaVu Fonts.',
    ],
  },
  {
    title: '7. Updates, Contact & Governing Law',
    items: [
      `The developer may update these Terms due to legal or technical changes; material updates bump the policy version and notify users. The latest version is always accessible from Settings and ${PUBLIC_SITE_URL}${LEGAL_PUBLIC_TERMS_PATH}.`,
      `These Terms are governed by the laws of the Republic of Turkey. For questions, technical support, bug reports, or legal inquiries: ${SUPPORT_CONTACT_EMAIL}.`,
    ],
  },
];

// Geriye dönük / doğrudan TR dışa aktarımlar
export const KVKK_DISCLOSURE_SECTIONS = KVKK_DISCLOSURE_SECTIONS_TR;
export const TERMS_OF_USE_SECTIONS = TERMS_OF_USE_SECTIONS_TR;

/** Aktif dile göre KVKK Aydınlatma bölümlerini döndürür. */
export function getKvkkDisclosureSections(lang = 'tr') {
  return lang === 'en' ? KVKK_DISCLOSURE_SECTIONS_EN : KVKK_DISCLOSURE_SECTIONS_TR;
}

/** Aktif dile göre Kullanım Koşulları bölümlerini döndürür. */
export function getTermsOfUseSections(lang = 'tr') {
  return lang === 'en' ? TERMS_OF_USE_SECTIONS_EN : TERMS_OF_USE_SECTIONS_TR;
}

/**
 * Kayıtlı Kullanım Koşulları onay kaydını okur.
 * Sürüm mevcut LEGAL_POLICY_VERSION ile eşleşmiyorsa null döner (yeniden onay gerekir).
 * @returns {{ version: string, acceptedAt: string } | null}
 */
export function readLegalConsent() {
  let raw = null;
  try {
    if (typeof localStorage !== 'undefined') {
      raw = localStorage.getItem(LEGAL_CONSENT_STORAGE_KEY);
    } else {
      raw = _memoryConsent.get(LEGAL_CONSENT_STORAGE_KEY) ?? null;
    }
  } catch {
    raw = _memoryConsent.get(LEGAL_CONSENT_STORAGE_KEY) ?? null;
  }

  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.version === LEGAL_POLICY_VERSION &&
      typeof parsed.acceptedAt === 'string' &&
      parsed.acceptedAt.length > 0
    ) {
      return {
        version: parsed.version,
        acceptedAt: parsed.acceptedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** Güncel Kullanım Koşulları sürümü kabul edilmiş mi? */
export function hasAcceptedLegalTerms() {
  return readLegalConsent() !== null;
}

/**
 * Kullanım Koşulları kabulünü sürüm ve ISO tarih damgası ile kaydeder.
 * @param {string} [acceptedAt]
 * @returns {{ version: string, acceptedAt: string }}
 */
export function saveLegalConsent(acceptedAt = new Date().toISOString()) {
  const record = {
    version: LEGAL_POLICY_VERSION,
    acceptedAt,
  };
  const serialized = JSON.stringify(record);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LEGAL_CONSENT_STORAGE_KEY, serialized);
    } else {
      _memoryConsent.set(LEGAL_CONSENT_STORAGE_KEY, serialized);
    }
  } catch {
    _memoryConsent.set(LEGAL_CONSENT_STORAGE_KEY, serialized);
  }
  return record;
}

/** Kayıtlı onayı temizler (test/sıfırlama amaçlı). */
export function clearLegalConsent() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGAL_CONSENT_STORAGE_KEY);
    }
  } catch {
    // Sessiz geç
  }
  _memoryConsent.delete(LEGAL_CONSENT_STORAGE_KEY);
}
