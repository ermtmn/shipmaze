# App Store yayın planı (Faz 6 + Faz 7)

Karar (ürün sahibi, 2026-12-14): **önce Faz 6, sonra yayın**. İlk sürüm iPhone + iPad, yalnız App Store; Google Play sonra.
Kararların ayrıntısı `varsayimlar-ve-riskler.md` D-30…D-35.

| Karar | Seçim |
|---|---|
| Sunucu | Firebase (anonim giriş, Firestore, Cloud Functions, App Check) — D-30 |
| Ödüllü reklam | Kaza/batma sonrası "reklam izle → hasar onarılır, kaldığın yerden devam"; bölüm başına 1 kez — D-31 |
| Cihaz değişimi | Aktarma kodu (hesap yok) — D-32 |
| Reklam kaldırma | Tek seferlik satın alma, 0,99 $; geri yükleme düğmesi — D-33 |
| Cihazlar | iPhone + iPad — D-34 |
| Para/yükseltme ekonomisi | Ertelendi (1.1+); ödüllü reklam ekonomi gerektirmiyor — D-35 |

## A. Kod — hesap gerektirmeyen kısım (Claude, hemen)
Hepsi web'de sahte (fake) servislerle çalışır ve testlenir; gerçek SDK'lar B/C'de takılır.
1. ✅ **Reklam kuralları** (REQ-034): geçiş reklamı yalnız bölüm sonu ekranında, 3–5 tamamlanan bölümde bir; seyirde asla; ilk 5 bölümde ve ilk oturumda yok; reklam kaldırılmışsa hiç. Saf fonksiyon + test.
2. ✅ **Devam et** (REQ-035, D-31): kaza/batma ekranında "Reklam izle ve devam et"; ödül yalnız "tamamlandı" geri çağrısından sonra, bölüm başına bir kez (tekil ödül testi).
3. ✅ (D-60, sahte servisle) **Reklam kaldırma + geri yükleme** (REQ-036): Ayarlar ve mağaza ekranı; satın alma durumu kayıtta.
4. ✅ (D-60; UMP/ATT C'de) **İlk açılış gizlilik ekranı + Ayarlar → Gizlilik** (REQ-037): reklam izni (UMP/ATT sırası), "Verilerimi sil", gizlilik politikası bağlantısı.
5. **Aktarma kodu ekranı** (REQ-032, D-32).
6. **Liderlik ekranı** (REQ-033): bölüm + gemi sınıfı + sürüm; günlük görev tablosu.
7. **Senkron kuyruğu** (REQ-031): işlem kimliği, zaman damgası, sürüm, idempotent gönderim, çakışma politikası; offline/online çakışma testleri.
8. **Skor doğrulama verisi**: fizik sabit 1/60 s ve belirleyici olduğundan istemci skor yerine *komut kaydını* (dümen/gaz zaman çizelgesi + seed) gönderir; sunucu aynı `core` kodu ile yeniden oynatıp skoru kendisi hesaplar (hile önleme).
9. Kayıt yapısı değişeceği için `SAVE_SCHEMA_VERSION` 5 → 6, göç + fixture testi.

## B. Firebase (ürün sahibi hesabı açar, Claude bağlar)
- Anonim giriş; Firestore kuralları (en az yetki: kullanıcı yalnız kendi belgesi, skorlar yalnız Functions yazar).
- Functions: `submitRun` (yeniden oynatma doğrulaması, oran sınırı), `createTransferCode` / `redeemTransferCode`, `deleteMyData`.
- App Check (iOS App Attest). Gizli anahtar istemcide yok.
- Analitik (REQ-049): yalnız eğitim tamamlanma, bölüm başarı/başarısızlık, reklam gösterimi, çökme (Crashlytics). Kişisel veri yok.

## C. Reklam ve satın alma SDK'ları (iOS)
- AdMob (`@capacitor-community/admob`): UMP onay formu (AB/KVKK), ardından ATT izni; `maxAdContentRating = G`, çocuklara yönelik değil.
- Info.plist: `GADApplicationIdentifier`, `NSUserTrackingUsageDescription` (TR/EN), `SKAdNetworkItems`.
- Uygulama gizlilik bildirimi `PrivacyInfo.xcprivacy`.
- Satın alma: StoreKit eklentisi, ürün `com.azaleasan.shipmaze.removeads` (tüketilmeyen), geri yükleme.

## D. Atlanmış / yarım kalmış işler (gereksinimler.md taraması)
| İş | Durum | Ne yapılacak |
|---|---|---|
| iPad yerleşimi (D-34) | ⬜ | 4:3 ekranda HUD ölçeği, dümen/gaz kolu boyu, menü; iPad simülatör görüntüleri |
| REQ-047 performans | ⬜ | Oyun içi FPS ölçer (dev), düşük kalite kademesi; TestFlight'ta cihazda ölçüm |
| REQ-001/010/012 cihaz testleri | 🟡 | TestFlight derlemesi gelince `cihaz-testi.md` listesi telefonda |
| REQ-013 erişilebilirlik | 🟡 | Büyük yazı ve renk körü şekilleri ayarlarının arayüze bağlanması |
| REQ-028 rütbe/rozet ekranı | 🟡 | XP ve rozetler kayıtta; görünür ekran eksik |
| REQ-048 eğitim uyarısı | 🟡 | Mağaza açıklamasına da eklenecek |
| REQ-027 para/yükseltme | 🟡 | Ertelendi (D-35) |
| Android / Google Play | ⬜ | v1.0 sonrası (keystore, Play Console, 14 gün kapalı test kuralı) |

## E. Mağaza kaydı (Faz 7)
- Ad: *Captain's Challenge: ShipMaze* (29 karakter) · alt başlık · açıklama TR + EN · anahtar kelimeler.
- Ekran görüntüleri: iPhone 6.9" (1320×2868) ve iPad 13" (2064×2752), TR + EN — simülatör/tarayıcıdan üretilir.
- Gizlilik politikası ve destek sayfası: `azaleasan.com/shipmaze/privacy`, `azaleasan.com/shipmaze` (destek: support@azaleasan.com).
- Yaş derecelendirmesi anketi, App Privacy formu (reklam tanımlayıcısı, kullanım verisi, çökme verisi), inceleme notu.
- TestFlight dahili beta → dış beta (isteğe bağlı) → incelemeye gönder.

## F. Ürün sahibinin yapacakları (sırayla; gizli değerler yalnız GitHub Secrets'a)
1. **Şimdi:** App Store Connect'te uygulama kaydı + API anahtarı + 4 GitHub secret'ı (`mobil-derleme.md` §iOS 1–3). Sonra Actions → Mobile → TestFlight. Bu, cihaz testlerini erkenden açar.
2. **Şimdi (günler sürebilir):** App Store Connect → *İş* (Business) → **Ücretli Uygulamalar Sözleşmesi**, vergi formu ve banka bilgisi. Satın alma ve reklam geliri için şart.
3. Firebase: yeni proje `shipmaze`, Blaze planı (bütçe uyarısı ile), iOS uygulaması ekle (`com.azaleasan.shipmaze`).
4. AdMob hesabı → iOS uygulaması ekle → *Uygulama kimliği* ve 2 reklam birimi (geçiş, ödüllü). Bu kimlikler gizli değildir, sohbete yazılabilir.
5. Satın alma ürünü (Apple ID 6847072629): App Store Connect → uygulama → Uygulama İçi Satın Alımlar → Tüketilmeyen, `com.azaleasan.shipmaze.removeads`, 0,99 $.

## G. Canlıya geçiş takvimi ve kontrol listesi (2026-12-19'da kuruldu)
Claude bu listeyi, ürün sahibi "yayına/incelemeye gönderelim" dediğinde **mutlaka hatırlatır**. App Store Connect'te şu an 90 numaralı derleme (v0.31.0, test reklamları) sürüme ekli; incelemeye gidecek olan 1.0.0 derlemesidir.

1. **Pazartesi 21 Aralık akşam — ürün sahibi:** Business → Agreements: Paid Apps Agreement kabul + Tax (W-8BEN) + Banking. Durum "Active" olana kadar birkaç saat–1 gün sürebilir. Aynı akşam: Users and Access → Sandbox → Test Accounts → kişisel Apple ID'den farklı bir e-postayla sandbox test hesabı.
2. **Sözleşme Active olunca — ürün sahibi:** TestFlight'taki son derlemede Ayarlar → Mağaza: önce "Reklamları kaldır", sonra "Kaptan Paketi"ni satın al (sandbox hesabı; paket tüm bölümleri açmalı); uygulamayı silip kur → Satın alımları geri yükle (ikisi de dönmeli). Sonucu Claude'a bildir.
3. **Test temizse, aynı gün — Claude:** sürüm 1.0.0, son `npm run check`, release derlemesi (canlı AdMob birimleri): `gh workflow run mobile.yml --ref main -f testflight=true -f release=true`; TestFlight'a düştüğünde derleme numarasını bildirir. Menü altındaki "· test" yazısı kaybolmuş olmalı.
4. **İncelemeye göndermeden — ürün sahibi:** Google Cloud → üst banttan Upgrade (deneme hesabı ~2027-03-15'te biter; geçilmezse Functions durur) + Billing → Budgets & alerts (aylık 10 $, %50/%90/%100).
5. **Gönderim — ürün sahibi:** sürüm sayfası → Build: 1.0.0 derlemesini seç (90'ın yerine) → In-App Purchases and Subscriptions: "Remove Ads" ve "Captain's Pack" ekle (Captain's Pack önce oluşturulur: magaza-metinleri.md, D-90) → ekran görüntüleri (TR + EN) ve inceleme notu kontrol → Version Release: "Manually release this version" → Add for Review → Submit.
6. **İnceleme (genelde 1–2 gün):** red gelirse metni Claude'a ilet, birlikte yanıtlanır.
7. **Onaydan sonra:** ürün sahibi "Release this version"; AdMob → uygulama → App store details → Add. Claude: Firebase App Check / skor tablosu / moderasyon kayıtlarını ilk günlerde kontrol eder. Android (Google Play) sonraki adım; öncesinde eski Android yuvarlak simgesinin kırpılması düzeltilecek (D-83).

**Ürün sahibi onayları (2026-12-19):** 7–10 ve 20–30. bölüm zorluğu, motor sesi (D-81), tam yakınlaştırma kamerası (D-82) tamam. Mağaza ekran görüntüleri yenilendi (iPhone 1206×2622 "Dynamic Island medium display", iPad 13" 2064×2752, TR + EN).

**Tamamlananlar (güvenlik, D-85):** App Check zorunlu (Functions kodda; Firestore ve Authentication konsolda, 2026-12-19 dışarıdan doğrulandı) · Firebase iOS anahtarı iOS uygulamalarına ve gerekli API'lere kısıtlı (2026-12-19).

## Kimlikler (gizli değil)
- App Store Apple ID: `6847072629` · satın alma ürünü `com.azaleasan.shipmaze.removeads`
- AdMob yayıncı: `pub-7404929487301539` (azaleasan.com/app-ads.txt yayında)
- AdMob geçiş (interstitial): `ca-app-pub-7404929487301539/5698838095`
- AdMob ödüllü (rewarded, devam et): `ca-app-pub-7404929487301539/1404369869`
- AdMob App ID: `ca-app-pub-7404929487301539~7726235635`
- Gizlilik politikası: https://azaleasan.com/shipmaze/privacy/ · tanıtım: https://azaleasan.com/shipmaze/

## Sıra
A (Claude) ∥ F1–F2 (ürün sahibi) → TestFlight + cihaz testleri → F3–F4 → B + C → D'deki iPad/performans → E → inceleme.
