# Gereksinim İzlenebilirlik Matrisi

Kaynak: [docs/spec/sartname-v1.0.md](spec/sartname-v1.0.md) (Sürüm 1.0, 10 Aralık 2026).
Öncelik: **P0** = ilk yayın için zorunlu, onaylı ürün kararı · **P1** = ilk yayın kapsamında · **P2** = kalite/iyileştirme.
Durum: ✅ tamamlandı (test geçti) · 🟡 kısmen · ⬜ başlamadı.

| REQ-ID | Açıklama | Şartname | Öncelik | Faz | Test | Durum |
|---|---|---|---|---|---|---|
| REQ-001 | Dikey (portrait) ekran zorunlu; yatayda oyun gizlenir | §1, §6 | P0 | 0-1 | Manuel: telefonu yan çevir | 🟡 (CSS uyarısı + orientation.lock denemesi; cihazda doğrulanacak) |
| REQ-002 | ~~Dümen yalnızca telefon eğimiyle~~ → **Dümen ekranda çevrilen dümen tekerleğiyle** (D-02) | §1, §2, D-02 | P0 | 1 | helm.test.ts, D1–D4 | ✅ (SVG pirinç göbekli tahta dümen; çift dokunuş ortalar; gerçek cihaz testi bekliyor)
| REQ-003 | Ekranda makine telgrafı: Stop, Dead Slow, Slow, Half, Full | §5 | P0 | 1-2 | Tarayıcı testi (sürükle/dokun) | ✅ (pirinç telgraf, cevap ibresi, zil; D-01) |
| REQ-004 | ~~Eğim izni, kalibrasyon~~ | §5 | — | — | — | ⛔ Geçersiz (D-02)
| REQ-005 | Klavye yalnızca geliştirici modunda (←→ dümen tekerleği, ↑↓/1–5 makine) | §5 | P0 | 1 | Tarayıcı testi | ✅ (sensör hatası ekranları D-02 ile kaldırıldı)
| REQ-006 | Dümen saat yönü = sancak (+), tersi = iskele (−) | §5, D-02 | P0 | 1 | helm.test.ts, D2 | ✅ (birim; gerçek cihaz bekliyor)
| REQ-007 | Sabit 1/60 s simülasyon adımı, FPS'ten bağımsız | §5 | P0 | 1 | T03 (physics.test.ts) | ✅ |
| REQ-008 | Yarı gerçekçi fizik: atalet, hıza bağlı dümen, durma mesafesi, rüzgâr/akıntı | §2, §5 | P0 | 1 | T04, physics.test.ts | ✅ (motorlu tekne; diğer gemiler Faz 2/4) |
| REQ-009 | Hibrit kamera: küçük haritada tam görünüm, büyükte takip + mini harita | §1, §6, D-06 | P0 | 1-2 | scene3d.test.ts + tarayıcı | ✅ (3D eğik kamera; 180° çevirme düğmesi, iki parmakla çapraz döndürme, zoom 0,3–1,8×; tek parça arazi, uzaklaştırmada dikiş yok) |
| REQ-010 | İki parmak yakınlaştırma yalnızca harita incelemede | §6 | P1 | 2 | scene3d.test.ts (sınırlar) | 🟡 (kod ✅; gerçek dokunmatik cihaz testi bekliyor) |
| REQ-011 | HUD: görev, mesafe, pusula, hava, hasar (üst); telgraf + hız (alt) | §6 | P0 | 1-2 | Tarayıcı | ✅ (pusula şeridi, dümen açısı göstergesi, gövde/su/sistem paneli) |
| REQ-012 | 320 px ve notch/home bar güvenli alan desteği | §6 | P0 | 0-1 | Tarayıcı 320×568 | 🟡 (320 px ✅; notch'lu cihaz bekliyor) |
| REQ-013 | Erişilebilirlik: renk körlüğü şekilleri, titreşim kapatma, büyük yazı, sesli uyarı metni, kalibrasyon tekrarı | §6 | P1 | 2, 7 | Manuel | ✅ Büyük yazı + renk körü şekilleri (D-70) |
| REQ-014 | 6 gemi tipi, parametreleri veri dosyasında | §2, §4 | P0 | 1, 2, 4 | Şema + damage.test.ts (T04) | 🟡 (3/6: motorlu tekne, balıkçı, feribot) |
| REQ-015 | Gerçekçi coğrafya: ada, liman, kanal, kaya, sığlık, şamandıra | §1, §7 | P0 | 1, 5 | content.test.ts | 🟡 (3 prototip harita; 100 bölüm Faz 5) |
| REQ-016 | Karaya oturma: derinlik < draft + güvenlik payı | §10 | P0 | 1-2 | T05 (mission.test.ts) | ✅ (hız-açı ayrıntısı Faz 2) |
| REQ-017 | Bölgesel hasar (baş/kıç/iskele/sancak), su alma, batma | §10 | P0 | 2 | damage.test.ts | ✅ |
| REQ-018 | Makine ve dümen arızası | §10 | P0 | 2 | T06 (damage.test.ts) | ✅ |
| REQ-019 | Dinamik hava: açık, yağmur, sis, rüzgâr, dalga, fırtına; bölüm içinde değişebilir | §9 | P0 | 2, 4 | mission.test.ts + tarayıcı | 🟡 (zaman çizelgesi, rüzgâr/akıntı, yağmur, sis, dalga görseli ✅; fırtına senaryosu Faz 4; dalga alanı gemiyi sallar ve küçük teknede dümeni zorlar ✅) |
| REQ-020 | COLREG kademeli müfredat, CPA/TCPA risk, açıklanabilir puan | §11, D-03 | P0 | 4 | colreg.test.ts, faz4.test.ts (T07) | 🟡 (Kural 13/14/15/17/19, CPA/TCPA, NPC trafik, gece fenerleri, kısıtlı görüş, müfredat 99 bölüme dağıtıldı; uzman incelemesi bekliyor) |
| REQ-021 | Kaptan asistanı: Kapalı/Temel/Tam; dümene müdahale etmez | §11 | P0 | 4 | Tarayıcı | ✅ (Kapalı / Temel: COLREG önerisi / Tam: + CPA-TCPA ve rotadaki engel–durma mesafesi; ayarlardan seçilir) |
| REQ-022 | 100 puan / 1-3 yıldız; COLREG'siz görevde normalizasyon | §12 | P0 | 2 | damage.test.ts (puanlama) | ✅ |
| REQ-023 | Kariyer bölümleri, müfredata uygun (ürün sahibi: 99 bölüm, D-07) | §2, §8, D-07 | P0 | 5 | career.test.ts (T11) | 🟡 (99 bölüm: 1–6 elle, 7–99 deterministik üretici; tamamı doğrulayıcıdan geçer; örnek bölümler otopilotla bitirildi; elle ince ayar ve oynanış testi bekliyor) |
| REQ-024 | Sonsuz mod: seed tabanlı, çözülebilirlik doğrulaması | §7, §14 | P0 | 5 | career.test.ts (T11) | ✅ (Sonsuz Deniz: her etap yeni tohum, zorluk etapla artar, açılmış gemilerden; her etap doğrulayıcıdan geçer; en iyi seri/puan kayıtta) |
| REQ-025 | Günlük görev: tarih+sürüm seed, çevrimiçi doğrulama | §7, §14 | P0 | 5-6 | career.test.ts | 🟡 (tarih + ana.ara sürüm tohumu, herkes için aynı gemi/hava/harita; günün en iyisi kayıtta; çevrimiçi doğrulama Faz 6) |
| REQ-026 | Her seviyede en az bir ulaşılabilir rota; çözümsüz harita yayınlanmaz | §7 | P0 | 1, 5 | content.test.ts + otopilot | ✅ (BFS doğrulayıcı + gerçek fizikle otopilot bitirme testi) |
| REQ-027 | Ekonomi: para, yükseltme, kilit; pay-to-win yok | §2, §13 | P0 | 5 | Şema testi | 🟡 (bölüm kilidi + gemi açılması ✅; Gemi Hangarı ekranı: 3D önizleme, özellikler, açılma koşulu ✅; para/yükseltme Faz 5) |
| REQ-028 | XP ve 7 rütbe; seyir defteri, rozet, sertifika | §13 | P0 | 5 | Birim | ✅ Rütbe sayfası + 16 rozet (D-69) |
| REQ-029 | Offline kariyer ve sonsuz mod | §2, §14 | P0 | 2, 5 | T08 | 🟡 (yerel kayıt: tamamlanan, yıldız, en iyi puan, gemiler ✅) |
| REQ-030 | Yerel kayıt: şema sürümü, migration, bozuk kayıt yedeği | §14, §18 | P0 | 0 | save.test.ts | ✅ |
| REQ-031 | Senkron: işlem kimliği, zaman damgası, sürüm, idempotent ödül, çakışma politikası | §14 | P0 | 6 | T09 | 🟡 (SyncEvent şeması) |
| REQ-032 | Bulut kayıt ve cihaz değişimi | §2 | P0 | 6 | T12 | 🟡 Aktarma kodu ekranı + sunucu (D-66); cihazda test bekliyor |
| REQ-033 | Liderlik tablosu: görev + gemi sınıfı + sürüm + doğrulanmış skor | §12, §14 | P0 | 6 | Birim | ⬜ |
| REQ-034 | AdMob geçiş reklamı 3-5 bölümde bir, seyir sırasında asla | §2, §15 | P0 | 6 | T10 | 🟡 (kurallar + sahte servis, ads.test.ts T10; gerçek AdMob Faz 6-C) |
| REQ-035 | Ödüllü reklam: isteğe bağlı, doğrulanmış callback sonrası tek ödül | §15 | P0 | 6 | T09 | 🟡 (devam et akışı, tekil ödül, ads.test.ts T09; gerçek AdMob Faz 6-C) |
| REQ-036 | Reklam kaldırma satın alımı + geri yükleme | §15 | P0 | 6 | Manuel | 🟡 Ayarlar → Reklamlar (satın al / geri yükle), sahte mağaza servisi; StoreKit Faz 6-C (D-60) |
| REQ-037 | Gizlilik: GDPR/KVKK, izinler, hesap/veri silme, gizli anahtar istemcide yok | §15 | P0 | 6-7 | Manuel + inceleme | 🟡 İlk açılış gizlilik ekranı, Ayarlar → Gizlilik (politika, reklam izinleri yer tutucu, Verilerimi sil — yerel); UMP/ATT ve sunucu silme Faz 6-B/C (D-60) |
| REQ-038 | Dinamik müzik, gemi/motor/çevre sesleri, yönlü stereo, ayrı ses düzeyleri | §16 | P0 | 2 | Tarayıcı | 🟡 (WebAudio: motor, dalga, yağmur, zil, çarpma, alarm, sakin/tehlike/başarı müziği, 4 ayrı düzey ✅; yönlü stereo Faz 4) |
| REQ-039 | Ses kapalıyken kritik uyarıların görsel karşılığı | §16 | P0 | 2 | Tarayıcı (T14) | ✅ (su alma, dümen/makine arızası, sığ su, hız uyarıları görsel) |
| REQ-040 | Görsel: gerçekçi 3D, eğik kamera, turkuaz/koyu mavi deniz, gece ışıkları | §2 (D-01), §16 | P0 | 1-4 | Tarayıcı | ✅ (gündüz, alacakaranlık, gece: ay ışığı, seyir fenerleri ve çakarlı şamandıra fenerleri; yağmur, sis) |
| REQ-041 | Varlık adlandırma ve lisans envanteri | §16 | P1 | 2+ | İnceleme | ✅ (tüm görsel ve sesler kodla üretiliyor; dış varlık yok — docs/varlik-lisanslari.md) |
| REQ-042 | Katmanlı mimari; reklam/ağ kodu simülasyona bağlanmaz | §17 | P0 | 0 | ESLint kuralı | ✅ |
| REQ-043 | Veri şemaları (Ship, Level, Save, EventLog) + JSON Schema doğrulaması | §18 | P0 | 0 | schemas.test.ts | ✅ |
| REQ-044 | CI: lint, tip, test, build her push'ta | §19 Faz 0, §23 | P0 | 0 | GitHub Actions | ✅ (yerelde doğrulandı) |
| REQ-045 | HTTPS üzerinde telefon tarayıcısı prototipi | §1, §19 Faz 1 | P0 | 1 | Manuel cihaz | 🟡 (Pages iş akışı hazır; cihaz testi bekliyor) |
| REQ-048 | Makine telgrafında geri yol (ASTERN 4 kademe): ileriden tornistan hızlı durdurur, geri yolda dümen ters ve zayıf | §5 ("ileride geri yol"), D-09 | P0 | 4 | astern.test.ts | ✅ |
| REQ-049 | Ana menüden geri bildirim: e-posta uygulaması support@azaleasan.com adresine hazır konu + teknik bilgiyle açılır | D-10 | P1 | 5 | feedback.test.ts + cihaz D22 | ✅ (sunucu gerekmez; adres kopyalanabilir) |
| REQ-050 | Tek seferlik puanlama isteği: ilk bölüm bitince; mağazanın kendi penceresi; ödül yok | D-10, mağaza kuralları | P1 | 5 | save.test.ts + cihaz D23 | ✅ ("Pek değil" geri bildirime yönlendirir) |
| REQ-055 | 10 oyuncu teknesi (18–30,5 kn, D-57), bölümle açılır; eski gemiler yalnız trafikte | D-16 | P0 | 5 | faz4.test.ts (D-16), mission.test.ts (6 bölüm kendi teknesiyle) | ✅ |
| REQ-056 | Trafikte tanker, yük, konteyner, feribot, balıkçı, yelkenli; her üretilen bölümde geçitten geçen gemi; Kural 18 | D-17 | P0 | 5 | colreg.test.ts (Kural 18), career.test.ts | ✅ |
| REQ-057 | Hangar adı Filo/Fleet; yalnız oyuncu tekneleri | D-18 | P1 | 5 | görsel | ✅ |
| REQ-058 | Kokpit (iç) kamera: dümen simidi ve ön konsol görünür | D-19 | P1 | 5 | görsel (cihaz testi D29) | ✅ |
| REQ-065 | Yat dümeni (maun/paslanmaz) ve krom ikiz kollu gaz kolu (yukarı ileri, N, aşağı geri); 3D konsolda da | D-27 | P0 | 5 | yachts.test.ts + görsel (cihaz testi D34) | ✅ |
| REQ-064 | 10 oyuncu teknesi Catch & Capital tarzı ayrıntılı modellerle (boya bantlı gövde, PBR dokular, yansıma) | D-26 | P1 | 5 | yachts.test.ts + görsel (cihaz testi D33) | ✅ |
| REQ-063 | Yunus/balina teknenin gövdesinin içinden geçmez | D-25 | P1 | 5 | marine.test.ts | ✅ |
| REQ-061 | Mesajlar dış görünümde de üstte; zoom ipucu; dümende kaptan | D-23 | P1 | 5 | görsel (cihaz testi D32) | ✅ |
| REQ-062 | Menü: logo solda, modlar sağda + açıklama; keskin harita; @azaleasan sürüm etiketi | D-24 | P1 | 5 | görsel (cihaz testi D28) | ✅ |
| REQ-060 | Kokpitte tam ekran iç görünüm; mesajlar üstte | D-21 | P1 | 5 | görsel (cihaz testi D29) | ✅ |
| REQ-059 | Ana menü: büyük harita, küçük logo, ikonlu alt bar, vurgulu Oyna; keskin harita zemini | D-20 | P1 | 5 | görsel (cihaz testi D28) | ✅ |
| REQ-054 | Harita sınırı 3D'de sarı şamandıra sırası, mini haritada sarı kesik çizgiyle görünür | D-15 | P1 | 5 | görsel (cihaz testi D27) | ✅ |
| REQ-053 | Gemi hiçbir engel/sınırda kalıcı olarak sıkışmaz: yumuşak harita sınırı + römorkör kurtarması | D-14 | P0 | 5 | mission.test.ts (D-14) | ✅ |
| REQ-051 | Engel çeşitliliği: yolda kalmış tekne, deniz feneri adacığı, ayrık tehlike şamandırası; bölüm 1'den kademeli | D-12 | P0 | 5 | career/content/mission testleri | ✅ |
| REQ-052 | Yanaşma: daireye ok yönünde girmek yeterli, hız şartı yok | D-11 | P0 | 5 | mission.test.ts | ✅ |
| REQ-046 | Mobil motor kararı, aynı fizik testleri | §17, §19 Faz 3, D-05 | P0 | 3 | Kabul testleri + mobile.yml | 🟡 (Capacitor seçildi; Android APK ve iOS simülatör derlemesi CI'da; aynı kod → aynı 126 test; TestFlight için Apple secret'ları ve cihaz testi bekliyor) |
| REQ-047 | Performans: 60 FPS hedef, 30 FPS alt sınır, ölçümle | §23 | P1 | 3, 7 | T13 | ⬜ |
| REQ-048 | "Eğitim amaçlıdır, gerçek seyirde kullanılmaz" uyarısı; gerçek harita iddiası yok | §7, §11 | P0 | 0+ | İnceleme | 🟡 (açılış ekranından kaldırıldı, D-56; mağaza açıklamasında yer alacak) |
| REQ-049 | Analitik: tutorial, bölüm başarısı, retention, reklam, çökme, izin reddi | §15 | P1 | 6 | İnceleme | ⬜ |
| REQ-050 | Olay günlüğü (EventLog) deterministik replay için | §11, §18 | P0 | 1-4 | mission.test.ts | ✅ (çarpışma/oturma/hedef olayları; deterministik tekrar testi) |

## Kritik test matrisi eşlemesi (şartname §22)

| Test | REQ | Faz | Otomatik mi |
|---|---|---|---|
| T01 iOS izin reddi | REQ-004, 005 | 1 | Tarayıcıda reddetme yolu ✅ (çökme yok, açıklama var); gerçek iPhone bekliyor |
| T02 Android kalibrasyon | REQ-004, 006 | 1 | Birim ✅ + emüle sensör ✅ + gerçek cihaz bekliyor |
| T03 30/60/120 FPS | REQ-007 | 1 | ✅ physics.test.ts |
| T04 Büyük gemi durma mesafesi | REQ-008, 014 | 2 | ✅ feribot > balıkçı > motorlu tekne (gerçek veri) |
| T05 Sığlıkta karaya oturma | REQ-016 | 1 | ✅ mission.test.ts |
| T06 Dümen hasarı | REQ-018 | 2 | ✅ damage.test.ts |
| T07 COLREG kesişme | REQ-020 | COLREG kademeli müfredat, CPA/TCPA risk, açıklanabilir puan | §11, D-03 | P0 | 2→ | colreg.test.ts (T07) | 🟡 (Kural 13/14/15/17, CPA/TCPA, NPC trafik, puan ve sonuç ekranı ✅; Kural 19 kısıtlı görüş ve müfredat Faz 4; uzman incelemesi bekliyor)
| T08 Offline oynanış | REQ-029 | 2 | E2E |
| T09 Offline→online eşitleme | REQ-031, 035 | 6 | Entegrasyon |
| T10 Reklam akışı | REQ-034 | 6 | Birim + manuel |
| T11 100 harita doğrulama | REQ-023, 024, 026 | 5 | `npm run validate` |
| T12 Cihaz değişimi | REQ-032 | 6 | Manuel |
| T13 Düşük bellek / uzun oturum | REQ-047 | 7 | Manuel cihaz |
| T14 Sesler kapalı | REQ-039 | 2 | Görsel uyarılar ✅; cihazda sessiz modda doğrulanacak |
