# Captain's Challenge: ShipMaze

Gerçekçi deniz haritalarında, yukarıdan görünümlü 2D seyir, labirent ve manevra oyunu.
Ekrandaki yat dümeni parmakla çevrilir; hız krom ikiz kollu gaz koluyla ayarlanır (yukarı ileri, aşağı geri). Bölgede COLREG'e uyan başka gemiler seyreder.
Hedef platform iOS ve Android'dir. Aynı kod tarayıcıda (GitHub Pages) ve Capacitor ile mobil uygulama olarak (`android/`, `ios/`) çalışır.

> Eğitim amaçlı bir oyundur. Haritalar gerçek coğrafyadan esinlenir ama gerçek seyir için kullanılamaz.

- Şartname: [docs/spec/sartname-v1.0.md](docs/spec/sartname-v1.0.md)
- Gereksinim matrisi: [docs/gereksinimler.md](docs/gereksinimler.md)
- Varsayımlar, karar kaydı ve riskler: [docs/varsayimlar-ve-riskler.md](docs/varsayimlar-ve-riskler.md)
- Görsel yön taslakları: [design/gorsel-yonler.html](design/gorsel-yonler.html) (seçilen: B)
- Varlık/lisans envanteri: [docs/varlik-lisanslari.md](docs/varlik-lisanslari.md)
- Canlı prototip (Pages açıldıktan sonra): https://ermtmn.github.io/shipmaze/

## Durum

| Faz | Kapsam | Durum |
|---|---|---|
| 0 | İskelet, veri şemaları, testler, CI | ✅ |
| 1 | Tarayıcı oynanabilir prototip: dümen, makine telgrafı, fizik, 3 harita/görev, hibrit kamera | ✅ |
| 2 | Dikey kesit: 3D görünüm (karar D-01), pirinç telgraf, 3 gemi, su alma/batma/arıza, hava, ses, 100 puan/yıldız, kayıt, 5 bölüm | ✅ kod + testler · ⏳ gerçek cihaz testi ([docs/cihaz-testi.md](docs/cihaz-testi.md)) |
| 2+ | Dümen tekerleği (D-02), dalga etkisi, Ege tipi gemiler, COLREG trafik + puan (D-03), Adalar Labirenti, yunus/balina | ✅ kod + testler · ⏳ cihaz testi |
| 3 | Mobil uygulama: Capacitor (D-05), Android APK + iOS derlemesi GitHub Actions'ta ([docs/mobil-derleme.md](docs/mobil-derleme.md)) | 🟡 derleme hazır · ⏳ TestFlight secret'ları ve cihaz testi |
| 4 | Denizcilik sistemleri: 6 gemi, gece/fenerler, Kural 19, asistan Kapalı/Temel/Tam, 99 bölümlük kariyer (D-07), yeni menü + İngilizce (D-08), kamera döndürme (D-06) | ✅ kod + testler · ⏳ uzman COLREG incelemesi, cihaz testi |
| 5 | Sonsuz Deniz, Günlük Görev, geri yol, oyun görünümlü kariyer haritası, COLREG inceleme paketi, yeni engeller, sıkışma güvenlik ağı, 10 hızlı tekne + Filo (D-16/18), tanker/yük/yelkenli trafiği + Kural 18 (D-17), kokpit kamerası (D-19), yeni menü (D-20) | 🟡 kod + testler · ⏳ rütbe/rozet, ekonomi |
| 6-7 | Çevrimiçi sıralama + reklam + bulut kayıt → mağaza yayını | ⬜ |

## Kurulum

Gerekenler: [Node.js](https://nodejs.org) 24 veya üstü, Git.

```bash
git clone https://github.com/ermtmn/shipmaze.git
cd shipmaze
npm ci          # bağımlılıklar
npm run dev     # geliştirme sunucusu → http://localhost:5173
```

## Komutlar

| Komut | Ne yapar |
|---|---|
| `npm run dev` | Geliştirme sunucusu (aynı Wi-Fi'deki telefondan da açılır) |
| `npm test` | Tüm birim testleri (Vitest) |
| `npm run validate` | Yalnızca oyun içeriği doğrulayıcı (gemi + seviye JSON'ları) |
| `npm run lint` | ESLint (katman kuralları dahil) |
| `npm run typecheck` | TypeScript tip kontrolü |
| `npm run build` | Üretim derlemesi → `dist/` |
| `npm run check` | lint + tip + test + build, sırayla |

## Telefonda test

En kolay yol:

1. GitHub'da **Settings → Pages → Source: GitHub Actions** seçeneğini bir kez açın.
2. `main` dalına her gönderimde prototip otomatik yayınlanır: https://ermtmn.github.io/shipmaze/
3. iPhone'da Safari, Android'de Chrome ile açın. İzin gerekmez.
4. Kontrol listesi: [docs/cihaz-testi.md](docs/cihaz-testi.md)

Bilgisayarda denemek için geliştirici modu: `?dev=1` (klavye: ← → dümen, ↑ ↓ / 1–5 makine). Bu mod oyunculara sunulmaz.

## Klasör yapısı

```
src/
  main.ts     ekran akışı (açılış, bölümler, sonuç)
  game.ts     bölüm oturumu: döngü + giriş + çizim + HUD
  core/       sabit zaman adımı (loop.ts), matematik, dalga alanı (waves.ts), sürüm
  input/      dümen tekerleği matematiği (helm.ts), geliştirici klavyesi
  world/      harita derinlik/çarpışma (map.ts), geçilebilirlik (reachability.ts), 3D yükseklik alanı (terrain.ts)
  ships/      gemi fiziği ve gövde noktaları (physics.ts)
  rules/      görev kuralları + hasar/su alma (mission.ts), puanlama (scoring.ts), hava/akıntı (weather.ts),
              COLREG hakemi (colreg.ts), COLREG'e uyan trafik gemileri (traffic.ts)
  ui/         3D sahne (scene3d, ships3d), hibrit 3D kamera, HUD, yat dümeni ve gaz kolu, C&C tarzı tekneler (pbr, yachts3d), metinler, stil
  audio/      WebAudio ile üretilen motor, ortam, zil ve müzik
  audio/      müzik ve efektler
  services/   bulut, sıralama, reklam, satın alma (simülasyondan ayrı)
  data/
    types.ts      veri sözleşmeleri (TypeScript)
    schemas/      JSON Schema dosyaları
    ships/        gemi JSON'ları (dosya adı = id)
    maps/         harita JSON'ları: kara/iskele/kaya/sığlık poligonları, şamandıralar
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
- **Harita:** `src/data/maps/<id>.json`. Koordinatlar metre; +x doğu, +y güney. `land` kıyısı eğimli (shoreSlope), `pier` ve `rock` dik kenarlı, `shoal` sabit derinlikli.
- Ardından `npm run validate` çalıştırın. Şema, çapraz kontroller ve **her gemi için başlangıçtan hedefe güvenli rota** (BFS) doğrulanır. Hatalar dosya adı ve alan yoluyla listelenir.

## Kayıt sürümleri

Kayıt yapısı değiştiğinde `src/data/save/save.ts` içinde `SAVE_SCHEMA_VERSION` bir artırılır, eski → yeni göç adımı eklenir ve `tests/save.test.ts` içine eski sürüm örneği konur. Bozuk kayıtlar silinmez, `shipmaze.save.corrupt.<zaman>` anahtarıyla yedeklenir.

## Lisans

Tüm hakları saklıdır © Erman Taman / Azaleasan.
