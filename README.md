# Captain's Challenge: ShipMaze

Gerçekçi deniz haritalarında, yukarıdan görünümlü 2D seyir, labirent ve manevra oyunu.
Telefonu sağa/sola eğerek dümen kullanılır; hız ekrandaki makine telgrafıyla ayarlanır.
Hedef platform iOS ve Android'dir. Bu depo önce **tarayıcı prototipini** içerir (şartname Faz 0-2).

> Eğitim amaçlı bir oyundur. Haritalar gerçek coğrafyadan esinlenir ama gerçek seyir için kullanılamaz.

- Şartname: [docs/spec/sartname-v1.0.md](docs/spec/sartname-v1.0.md)
- Gereksinim matrisi: [docs/gereksinimler.md](docs/gereksinimler.md)
- Varsayımlar ve riskler: [docs/varsayimlar-ve-riskler.md](docs/varsayimlar-ve-riskler.md)
- Canlı prototip (Pages açıldıktan sonra): https://ermtmn.github.io/shipmaze/

## Durum

| Faz | Kapsam | Durum |
|---|---|---|
| 0 | İskelet, veri şemaları, testler, CI | ✅ |
| 1 | Tarayıcı oynanabilir prototip (eğim, makine, fizik, harita, kamera) | ⏳ sıradaki |
| 2-7 | Dikey kesit → mobil motor → denizcilik sistemleri → içerik → online → yayın | ⬜ |

## Kurulum

Gerekenler: [Node.js](https://nodejs.org) 20 veya üstü (önerilen 22), Git.

```bash
git clone https://github.com/ermtmn/shipmaze.git
cd shipmaze
npm ci          # bağımlılıklar
npm run dev     # geliştirme sunucusu → http://localhost:5173
```

## Komutlar

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusu (aynı Wi-Fi'deki telefondan da açılır, ama eğim için HTTPS gerekir) |
| `npm test` | Tüm birim testleri (Vitest) |
| `npm run validate` | Yalnızca oyun içeriği doğrulayıcı (gemi + seviye JSON'ları) |
| `npm run lint` | ESLint (katman kuralları dahil) |
| `npm run typecheck` | TypeScript tip kontrolü |
| `npm run build` | Üretim derlemesi → `dist/` |
| `npm run check` | lint + tip + test + build, sırayla |

## Telefonda test (HTTPS)

Telefon eğim sensörü yalnızca HTTPS sayfalarda açılır. En kolay yol:

1. GitHub'da **Settings → Pages → Source: GitHub Actions** seçeneğini bir kez açın.
2. `main` dalına her gönderimde prototip otomatik yayınlanır: https://ermtmn.github.io/shipmaze/
3. iPhone'da Safari, Android'de Chrome ile açın. iPhone, eğim için bir dokunuşla izin ister.

## Klasör yapısı

```
src/
  core/       sabit zaman adımı, sürüm, ortak matematik
  input/      eğim izni, kalibrasyon, filtre; makine telgrafı
  world/      harita, derinlik, çarpışma
  ships/      gemi fiziği ve hasar
  rules/      görev, puan, COLREG, ekonomi
  ui/         HUD, menüler, stil
  audio/      müzik ve efektler
  services/   bulut, sıralama, reklam, satın alma (simülasyondan ayrı)
  data/
    types.ts      veri sözleşmeleri (TypeScript)
    schemas/      JSON Schema dosyaları
    ships/        gemi JSON'ları (dosya adı = id)
    levels/       seviye JSON'ları (dosya adı = id)
    save/         yerel kayıt, sürüm göçü
    validate.ts   şema doğrulama (Ajv)
    content.ts    içerik yükleme + çapraz kontroller
tests/        birim testleri
assets/       görsel/ses varlıkları
docs/         şartname, gereksinimler, riskler
```

## Yeni içerik eklemek

- **Gemi:** `src/data/ships/<id>.json`. Alanlar `schemas/ship.schema.json` ile aynı olmalı.
- **Seviye:** `src/data/levels/<id>.json`. `order` numarası her modda tekil olmalı.
- Ardından `npm run validate` çalıştırın. Hatalar dosya adı ve alan yoluyla listelenir.

## Kayıt sürümleri

Kayıt yapısı değiştiğinde `src/data/save/save.ts` içinde `SAVE_SCHEMA_VERSION` bir artırılır, eski → yeni göç adımı eklenir ve `tests/save.test.ts` içine eski sürüm örneği konur. Bozuk kayıtlar silinmez, `shipmaze.save.corrupt.<zaman>` anahtarıyla yedeklenir.

## Lisans

Tüm hakları saklıdır © Erman Taman / Azaleasan.
