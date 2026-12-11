# Varsayımlar, açık noktalar ve riskler

Şartname §25 gereği: ürün kararları değiştirilmedi. Aşağıdakiler **uygulama varsayımı / öneri** olarak etiketlidir ve test veya teknik keşifle kesinleşecektir.

## Varsayımlar

| ID | Varsayım | Neden | Ne zaman kesinleşir |
|---|---|---|---|
| A-01 | İç hesaplar SI biriminde (m, m/s, s, derece); arayüzde hız knot | Fizik formülleri ve testler tek birimle sade kalır | Faz 1 |
| A-02 | Dünya koordinatı: +x doğu, +y güney; heading 0° = kuzey, saat yönünde | Ekran koordinatıyla aynı, denizcilik heading'i ile uyumlu | Faz 1 |
| A-03 | Tarayıcı prototipi: Vite + TypeScript + düz Canvas 2D (Phaser yok) | Fizik/kural kodu motor bağımsız kalır, Faz 3'te taşınması kolay | Faz 1 sonu |
| A-04 | Prototip GitHub Pages'te yayınlanır (HTTPS) | Eğim sensörü yalnızca güvenli bağlamda açılır | Faz 1 |
| A-05 | Uygulama kimliği `com.azaleasan.shipmaze` | Geliştiricinin diğer uygulamalarıyla aynı düzen | Faz 3 |
| A-06 | Motorlu tekne değerleri (8 m, 0.7 m draft, 11 m/s ≈ 21 kn) başlangıç tahmini | Gerçek sertifika hedeflenmez (§4) | Faz 1-2 oynanış testi |
| A-07 | Yükseltme çarpanı en fazla 1.15, kademe en fazla 5 | "Pay-to-win yok" kararını veri düzeyinde korumak | Faz 5 ekonomi testi |
| A-08 | Varsayılan dil Türkçe; arayüz metinleri tr + en | Şartnamede dil listesi açık (§25) | Ürün sahibi kararı |
| A-09 | Varsayılan asistan modu "Temel" | Yeni oyuncuya yardım, ama dümene karışmaz | Faz 4 kullanıcı testi |
| A-10 | Seviye kimliği öneki: `career_`, `endless_`, `daily_`, `proto_` | Mod ayrımı ve sıralama tablosu anahtarı | Faz 5 |
| A-11 | Şemaya uymayan kayıt sessizce silinmez; yedeklenip yeni kayıt açılır | Oyuncu ilerlemesi kaybolmasın | — |

## Açık noktalar (uydurulmadı, ürün sahibine sorulacak)

İlk yayın tarihi · bütçe · ekip büyüklüğü · minimum iOS/Android sürümü · dil listesi · 100 seviyenin tek tek tasarımı · görsel varlık kaynağı/lisansı · bulut sağlayıcısı · analitik aracı.

## Riskler

| Risk | Etki | Önlem | Durum |
|---|---|---|---|
| iOS derlemesi için Mac yok | Faz 3'te Unity/Godot ile iOS derlenemeyebilir | Motor kararında bulut derleme (Codemagic, Unity Build Automation vb.) ölçüt olarak değerlendirilecek | Açık |
| Mobil tarayıcı sensör kısıtları | Prototip bazı cihazda çalışmayabilir | HTTPS, iOS izin akışı, erken gerçek cihaz testi (T01, T02) | Faz 1 |
| 100 bölüm ve geniş ilk sürüm | Takvim uzar | Faz kapıları, otomatik içerik doğrulayıcı, şablonlu seviye üretim hattı | İzleniyor |
| Fizik çok zor veya sıkıcı | Oyuncu kaybı | Veri tabanlı parametre, erken oynanış testi, kısa eğitim bölümleri | Faz 1-2 |
| COLREG yanlış yorum | Eğitim değeri zarar görür | Senaryo bazlı kural motoru, uzman incelemesi, "eğitim amaçlı" uyarısı | Faz 4 |
| Offline hile ve çift ödül | Ekonomi bozulur | Sunucu doğrulama, eventId idempotency, skor sürümleme | Faz 6 |
| Reklam oyuncu kaybı | Retention düşer | Seyir içinde reklam yasak, frekans sınırı, ölçüm | Faz 6 |
| Tarayıcı → mobil motor geçişinde tekrar iş | Zaman kaybı | Paylaşılan JSON şemaları, motor bağımsız test vektörleri | Faz 3 |
