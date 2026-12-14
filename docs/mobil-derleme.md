# Mobil derleme (Faz 3, karar D-05: Capacitor)

Oyunun kendisi değişmedi: aynı TypeScript + Three.js kodu, Capacitor ile iOS ve Android uygulamasının içine konur.
Derleme GitHub Actions'ta yapılır (`.github/workflows/mobile.yml`). **Mac gerekmez.**

- Uygulama kimliği: `com.azaleasan.shipmaze`
- Ana ekrandaki ad: **ShipMaze**
- Sürüm: `package.json` sürümü; derleme numarası: GitHub çalışma numarası

## Android: telefona kurulabilir APK (hazır, ek ayar gerekmez)

1. GitHub → depo → **Actions** → **Mobile** → en son yeşil çalışma.
2. Sayfanın altında **Artifacts** → `shipmaze-android-…` dosyasını indir (zip).
3. Zip içindeki `app-debug.apk` dosyasını Android telefona at ve aç. "Bilinmeyen kaynaklardan yükleme" izni istenirse ver.

Play Store için imzalı paket (AAB) ileride gerekir; bunun için bir keystore oluşturulup şu secret'lar eklenir:
`ANDROID_KEYSTORE_B64` (keystore dosyasının base64 hali), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
Keystore dosyası ve şifreleri **kaybedilmemeli** (Play Store'da aynı uygulamayı güncellemek için şart).

## iOS: TestFlight ile iPhone'a kurulum

Her çalışmada iOS simülatör derlemesi yapılır (kodun iOS'ta derlendiğini doğrular). iPhone'a kurmak için bir kez şu ayarlar gerekir:

### 1. App Store Connect'te uygulama kaydı
1. https://appstoreconnect.apple.com → **Uygulamalar** → **+** → **Yeni Uygulama**
2. Platform: iOS · Ad: *Captain's Challenge: ShipMaze* · Birincil dil: Türkçe
3. Paket kimliği (Bundle ID): listede yoksa önce https://developer.apple.com/account/resources/identifiers → **+** → App IDs → `com.azaleasan.shipmaze` oluştur, sonra seç.
4. SKU: `shipmaze` (herhangi bir benzersiz metin)

### 2. API anahtarı (bulutta imzalama için)
1. App Store Connect → **Kullanıcılar ve Erişim** → **Entegrasyonlar** → **App Store Connect API** → **Ekip Anahtarları** → **+**
2. Ad: `GitHub Actions` · Erişim: **Admin** (sertifika ve profilleri bulutta otomatik oluşturabilmesi için)
3. **.p8 dosyasını indir** (yalnızca bir kez indirilebilir). Sayfadaki **Key ID** ve **Issuer ID** değerlerini not al.
4. Team ID: https://developer.apple.com/account → **Membership details** → *Team ID* (10 karakter).

### 3. GitHub secret'ları
GitHub → depo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:

| Ad | Değer |
|---|---|
| `APPSTORE_API_KEY_ID` | Key ID |
| `APPSTORE_ISSUER_ID` | Issuer ID |
| `APPSTORE_API_KEY_P8` | .p8 dosyasının **tüm metni** (Not Defteri ile açıp kopyala, `-----BEGIN PRIVATE KEY-----` satırları dahil) |
| `APPLE_TEAM_ID` | Team ID |

Bu bilgiler gizlidir: depoya dosya olarak eklenmez, sohbete yazılmaz.

### 4. Derleme ve TestFlight
Not: iOS işi `macos-26-intel` sunucusunda Xcode 26 ile derlenir. Arşiv imzasız alınır; App Store dağıtım imzası yükleme sırasında API anahtarıyla bulutta atılır, bu yüzden hesaba iPhone kaydetmek gerekmez. İlk başarılı yükleme: 2026-12-14, v0.11.2 (derleme 24).

1. GitHub → **Actions** → **Mobile** → **Run workflow** → *TestFlight'a yükle* kutusunu işaretle → **Run**.
2. ~15 dk sonra derleme App Store Connect → uygulama → **TestFlight** sekmesinde görünür (Apple'ın işlemesi 5–30 dk sürebilir).
3. İlk seferde "Export Compliance" sorusu çıkarsa: şifreleme yok (Info.plist'te `ITSAppUsesNonExemptEncryption = NO` ayarlı, genelde sorulmaz).
4. TestFlight → **Dahili Test** → kendi Apple hesabını test edici olarak ekle.
5. iPhone'a App Store'dan **TestFlight** uygulamasını kur → davet e-postasındaki bağlantı → **Yükle**.

## Yerelde (isteğe bağlı)
```bash
npm run build && npx cap sync      # web derlemesini yerel projelere kopyala (Node 24 gerekir)
npx cap open android               # Android Studio (Windows'ta çalışır)
```
İkon ve açılış görselleri `resources/` klasöründen üretilir:
`npx @capacitor/assets generate --assetPath resources --ios --android --iconBackgroundColor '#0d2e42' --splashBackgroundColor '#0b2a3a'`

## Uygulamaya özel davranış (`src/services/native.ts`)
- Durum çubuğu gizli, ekran yalnızca dikey (iOS Info.plist, Android manifest).
- Seyir sırasında ekran kararmaz (KeepAwake eklentisi).
- Titreşim: iOS'ta tarayıcı titreşimi yok; uygulamada Haptics kullanılır (her zaman açık; ayar D-38'de kaldırıldı).
- Android geri tuşu: seyirde duraklat → menüde ana ekrana dön → ana ekranda çık.
