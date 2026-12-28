# CLAUDE.md — çalışma kuralları

Proje: **Captain's Challenge: ShipMaze** (bundle id önerisi `com.azaleasan.shipmaze`). Ürün sahibi: Erman Taman. İletişim dili: Türkçe.

- Tek gerçek gereksinim kaynağı `docs/spec/sartname-v1.0.md`. §2'deki ürün kararları sessizce değiştirilmez; belirsizlikte sor.
- Görsel yön (D-01, ürün sahibi onaylı): 3D gerçekçi, eğik kamera, varsayılan kuzey yukarı (D-06: oyuncu 180° çevirip çapraz döndürebilir); Three.js. Makine kumandası: sürüklenebilir krom ikiz kollu yat gaz kolu (D-27; eski pirinç telgrafın yerine), dümen maun/paslanmaz yat dümeni.
- Kariyer 99 bölüm, sırayla açılır (D-07); geçilmiş bölümler haritadan yeniden oynanabilir, açılmamış olanlar kilitli (D-80). Oyun tamamen ücretsiz: reklam ve satın alma yok (D-110, D-111). Metinler i18n'de TR + EN; yeni anahtar iki dile birden eklenir (`en` sözlüğü eksik anahtarda derleme hatası verir).
- Dümen ekrandaki çevrilebilir dümen tekerleğiyle (D-02, ürün sahibi onaylı). Telefon eğimi kaldırıldı; geri ekleme. Sanal joystick ekleme. Klavye yalnızca geliştirici modunda (`?dev=1`).
- Katmanlar: `core/ships/world/rules` → `ui/audio/services` import edemez (ESLint kuralı var).
- Fizik sabit 1/60 s adımla çalışır; sonuçlar FPS'ten bağımsız olmalı.
- Yeni veri alanı: önce `src/data/types.ts` + ilgili `schemas/*.schema.json` + test.
- Kayıt yapısı değişirse `SAVE_SCHEMA_VERSION` artır, göç adımı ve fixture testi ekle.
- Varsayımları `docs/varsayimlar-ve-riskler.md`'ye, gereksinim durumlarını `docs/gereksinimler.md`'ye işle.
- Teslimden önce: `npm run check` (lint + tip + test + build) geçmeli. Çalıştırılmayan testi geçti diye raporlama.
- Teslim raporu biçimi şartname §21: kapsam (REQ-ID), dosya ağacı, kurulum, test sonuçları, kabul listesi, bilinen eksikler.
