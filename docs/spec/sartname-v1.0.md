CAPTAIN'S CHALLENGE \| Oyun Tasarım Belgesi + Claude Uygulama
Talimatları

Sürüm 1.0 • 10 Aralık 2026 • Proje sahibi: Erman Taman

Amaç: Bu belge, görüşmelerde onaylanan kararların eksiksiz gereksinim
kaydıdır. Claude'un projeyi aşamalı, doğrulanabilir, çalışan çıktılarla
geliştirebilmesi için uygulama sırası, teknik sözleşmeler ve hazır görev
komutları içerir.

# 0. Claude için başlangıç talimatı

Bu Word dosyasının tamamını Claude'a yükle. Aşağıdaki ana komutu ver.
Claude'un tüm sistemi tek yanıtta yazmasını değil, bütün gereksinimleri
tek seferde anlamasını ve kontrollü teslimatlar üretmesini hedefle.

ANA KOMUT: "Ekli SHIP MAZE proje şartnamesini tek gerçek gereksinim
kaynağı kabul et. Önce şartnameyi okuyup kesin kararları, varsayımları,
bağımlılıkları ve riskleri çıkar. Kullanıcı kararlarını değiştirme.
Çalışan bir tarayıcı prototipiyle başla, ardından mobil uygulamaya geç.
Her aşamada kod, dosya ağacı, çalıştırma komutu, test ve kabul kriteri
ver. Çalışmayan örnekleri tamamlandı diye sunma. Eksik bilgi varsa
güvenli ve makul varsayımı açıkça kaydet; ürün kararını değiştiren
konularda sor. İlk yanıtında yalnızca uygulama yol haritasını ve Faz
0/Faz 1 için somut görev listesini ver; sonraki yanıtlarda aşamaları tek
tek uygula."

# 1. Projenin kapsamı ve ürün hedefi

-   Tür: gerçekçi deniz haritalarında yukarıdan görünümlü 2D seyir,
    labirent, manevra ve strateji oyunu.

-   Hedef platform: iOS ve Android; önce HTTPS üzerinde çalışan telefon
    tarayıcısı prototipi.

-   Dikey ekran (portrait) zorunlu. Ana kontrol yalnızca telefonun
    sağa/sola eğimiyle dümen; ekranda hız/makine kontrolü. Sanal
    joystick ve sanal dümen yok.

-   Hibrit kamera: küçük haritalarda tamamı görünür, büyük haritalarda
    gemi takip edilir; büyük haritada mini harita ve yakınlaştırma.

-   Gerçekçi adalar, limanlar, dar kanallar, kayalıklar, sığlıklar,
    şamandıralar; klasik yapay duvarlı labirent tercih edilmiyor.

-   Yarı gerçekçi gemi fiziği; gerçekçi bölgesel hasar; dinamik hava;
    kademeli COLREG öğretimi; akıllı kaptan asistanı.

-   Ücretsiz ve dengeli reklamlı, çevrimdışı oynanabilen, çevrimiçi
    sıralama ve bulut kaydı sunan oyun.

# 2. Değiştirilemez ürün kararları

  -----------------------------------------------------------------------
  Alan                                Onaylı karar
  ----------------------------------- -----------------------------------
  Kontrol                             Telefon eğimi = dümen açısı;
                                      dokunmatik makine/hız; başlangıç
                                      kalibrasyonu.

  Görsel                              Yarı gerçekçi modern 2D;
                                      turkuaz/koyu mavi deniz, doğal
                                      kıyı, köpük, gece ışıkları.

  Gemi                                6 tür: motorlu tekne, balıkçı,
                                      feribot, yük gemisi, konteyner
                                      gemisi, tanker.

  Fizik                               Yarı gerçekçi; atalet, hızla
                                      değişen dümen etkisi, durma
                                      mesafesi, akıntı/rüzgâr.

  Hasar                               Baş/kıç/iskele/sancak; makine/dümen
                                      arızası; su alma, batma, karaya
                                      oturma.

  Haritalar                           Gerçekçi deniz coğrafyası;
                                      kariyerde elle tasarlanmış, sonsuz
                                      modda prosedürel.

  İlk yayın                           100 bölüm, 6 gemi, kariyer, sonsuz,
                                      günlük görev, asistan, liderlik
                                      tabloları.

  İlerleme                            Seviye + oyun içi para +
                                      yükseltme + etkinlik ödülleri;
                                      pay-to-win yok.

  İnternet                            Kariyer ve sonsuz mod offline;
                                      bulut, günlük çevrimiçi içerik,
                                      reklam ve sıralama online.

  Gelir                               AdMob; 3-5 tamamlanan bölümde bir
                                      geçiş reklamı, ödüllü reklam,
                                      reklam kaldırma.

  Ses                                 Dinamik müzik, gemi/motor/çevre
                                      sesleri, yönlü stereo, ayrı ses
                                      kontrolleri.

  Kariyer                             XP, kaptan rütbeleri, seyir
                                      defteri, rozetler, istatistikler,
                                      sertifikalar.
  -----------------------------------------------------------------------

# 3. Oyun döngüsü ve kullanıcı yolculuğu

1.  Oyuncu ilk açılışta dili, gizlilik/izin tercihlerini ve eğim
    kalibrasyonunu seçer; kısa güvenli eğitim alır.

2.  Ana menüden Kariyer / Sonsuz Deniz / Günlük Görev / Gemi Hangarı /
    Kaptan Profili seçilir.

3.  Bölüm öncesi görev brifingi: başlangıç, varış, rota hedefi, hava,
    gemi, riskler ve puan hedefi.

4.  Oyuncu telefonu eğerek dümeni, ekrandaki makine koluyla hızı kontrol
    eder; harita, uyarılar ve asistan yardımcı olur.

5.  Başarı: varış bölgesine istenen koşullarda ulaşma; başarısızlık:
    batma, kritik hasar, görev kuralı ihlali veya süre şartı (göreve
    göre).

6.  Sonuç ekranı: 100 puan, 1-3 yıldız, olay dökümü, COLREG açıklaması,
    XP, para, gemi gelişimi ve tekrar dene.

7.  Çevrimiçi olduğunda geçerli skorlar ve kayıtlar doğrulanarak
    senkronize edilir.

# 4. Gemi tipleri ve denge parametreleri

  -----------------------------------------------------------------------
  Gemi                    Oynanış kimliği         Örnek açılma
  ----------------------- ----------------------- -----------------------
  Motorlu tekne           Çevik; kısa durma       Başlangıç
                          mesafesi; hava etkisine 
                          hassas                  

  Balıkçı                 Orta hız; belirgin      Erken kariyer
                          atalet                  

  Feribot                 Büyük gövde; liman      Orta kariyer
                          yaklaşması              

  Yük gemisi              Yavaş dönüş; uzun       Orta/ileri kariyer
                          frenleme                

  Konteyner gemisi        Rüzgâra duyarlı yüksek  İleri kariyer
                          üst yapı                

  Tanker                  Çok yüksek atalet; dar  İleri kariyer
                          suda hassas             
  -----------------------------------------------------------------------

Teknik parametreler veri dosyasında tutulmalı: length, beam, draft,
massClass, maxSpeed, acceleration, deceleration, rudderLimitDeg,
rudderRateDegSec, yawGain, yawDamping, windArea, currentFactor, hullHP,
engineHP, rudderHP, cargoType. Gerçek gemi sertifikasyonu hedeflenmez;
değerler oynanış testleriyle kalibre edilir.

# 5. Kontrol ve fizik sözleşmesi

-   Eğim sensörü: DeviceOrientation/DeviceMotion destek kontrolü, HTTPS,
    iOS izin akışı, nötr açı kalibrasyonu, düşük geçiren filtre, dead
    zone, açı sınırı ve ekran yönü sabitleme.

-   Sensör erişimi yoksa sahte başarı gösterme; kullanıcıya
    desteklenmediğini söyle ve prototip geliştirme/testi için klavye
    emülasyonunu yalnızca geliştirici modunda aç. Nihai mobil oynanış
    eğimle sınırlıdır.

-   Telefon sağa eğilince sancak (+), sola eğilince iskele (-); cihazın
    gerçek eksenini testle eşleştir, ters kontrol hatasını engelle.

-   Önerilen güncelleme: sabit zaman adımı 1/60 s, frame-rate bağımsız
    hareket. RudderTarget = clamp((tilt-neutral)\*sensitivity,
    -maxRudder, +maxRudder).

-   RudderActual, hedefe rudderRate ile yaklaşır. HeadingRate, ileri hız
    ve dümen açısına bağlıdır; yaw inertia/damping içerir. Position =
    forward velocity + current drift + wind drift.

-   Hız/makine: Stop, Dead Slow, Slow, Half, Full; ileride geri yol ayrı
    kontrol olarak tasarlanabilir. Çarpışma çözümlemesi
    kıyı/sığlık/diğer gemi türüne göre yapılır.

-   Yarı gerçekçi yaklaşım: oyuncu sezgisel kontrol hissini korumalı;
    doğrusal olmayan dümen ve düşük hızdaki dönüş kısıtı test
    edilmelidir.

# 6. Kamera, ekran ve arayüz

-   Portrait güvenli alan (notch/home bar) ve 320 px dar ekran dahil
    responsive düzen.

-   HUD üst: görev, kalan mesafe, pusula/rota, hava, hasar göstergesi;
    sağ üst: mini harita (büyük seviyelerde).

-   HUD alt: makine telgrafı ve hız; eğim kontrolü için ekranı kaplayan
    joystick yok.

-   Küçük haritada tüm seviye görünür; büyük haritada kamera yumuşak
    takip eder. Kamera modunu harita boyutu/zoom eşiklerine göre
    otomatik seç.

-   İki parmakla yakınlaştırma harita inceleme için; oyun sırasında
    kontrolleri bozmasın.

-   Erişilebilirlik: renk körlüğü için şekil/etiket, titreşim kapatma,
    büyük yazı, sesli uyarı metni ve kalibrasyon tekrarı.

# 7. Harita ve görev üretimi

-   Elle tasarlanan 100 kariyer seviyesi: kıyı poligonları, derinlik
    katmanı, navigasyon işaretleri, başlangıç ve hedef, tehlike
    bölgeleri, trafik spawn noktaları, hava senaryosu, hedef süre.

-   Sonsuz mod: seed tabanlı prosedürel üretim; güvenli geçiş koridoru,
    su çekimi uygunluğu, rota erişilebilirliği ve zorluk bütçesi
    otomatik doğrulanır.

-   Günlük görev: tarih + sürümle sabit seed; tüm oyuncular için aynı
    gemi, hava ve başlangıç; çevrimdışı önbellek varsa oynanabilir ancak
    çevrimiçi doğrulama gerekir.

-   Gerçekçi coğrafya esinli özgün haritalar kullanılabilir; gerçek
    navigasyon haritası doğruluğu iddiası ve gerçek seyir amaçlı
    kullanım yasak.

-   Her seviyede minimum bir ulaşılabilir rota; deniz derinliği ile gemi
    draft kıyaslaması; rastgele üretimde çözümsüz harita yayınlama.

# 8. 100 seviyelik kariyer taslağı

  -----------------------------------------------------------------------
  Seviyeler               Süre hedefi             Öğrenme ve meydan okuma
  ----------------------- ----------------------- -----------------------
  1-10                    30-60 sn                Kalibrasyon, makine,
                                                  dönüş, temel kıyı
                                                  güvenliği

  11-20                   1-2 dk                  Dar kanal, karşılıklı
                                                  yaklaşma, ilk trafik

  21-30                   2-3 dk                  Kesişen rota, yol
                                                  verme, akıntı

  31-40                   3-5 dk                  Yetişme, gemi ataleti,
                                                  düşük görüş başlangıcı

  41-50                   3-5 dk                  Çoklu trafik, karmaşık
                                                  liman

  51-70                   3-5 dk                  Gece seyri, seyir
                                                  fenerleri, sis

  71-90                   3-5 dk                  Karmaşık COLREG,
                                                  hasar/arıza, zor hava

  91-100                  3-5 dk                  Uzman görevler, çok
                                                  aşamalı rotalar
  -----------------------------------------------------------------------

Özel görevler 5 dakikadan uzun olabilir. Her seviye için ayrı JSON
tanımı, hedef süre, altın/başarı koşulu, kullanılabilir gemiler ve kabul
testi oluştur.

# 9. Hava, akıntı ve görüş

-   Açık, yağmur, sis, kuvvetli rüzgâr, dalgalı deniz, fırtına; hava
    bölüm sırasında değişebilir.

-   Rüzgâr vektörü gövde profiline göre drift üretir; akıntı dünya
    koordinatında hız vektörüne eklenir.

-   Dalga durumu oynanışta kontrol güçlüğü ve görsel/ses etkisi üretir;
    tam 3D hidrodinamik simülasyon hedeflenmez.

-   Görüş azaldığında görünürlük ve uyarı menzili sınırlanır; adil
    oynanış için kritik tehlikeler anlaşılır kalır.

-   Her hava olayı veri odaklıdır: intensity, direction,
    transitionDuration, visibilityMeters, waveState.

# 10. Hasar, arıza ve başarısızlık

-   Gövde bölgeleri: bow, stern, port, starboard; her bölge HP ve su
    alma katsayısı içerir.

-   Ayrı alt sistemler: engine, rudder; hasar motor itişini, dümen tepki
    süresini ve maksimum açıyı düşürür.

-   Su alma zamanla artar; onarım/yardım yalnızca görev tasarımı izin
    veriyorsa uygulanır; batma kritik eşiğinde görev sonlanır.

-   Karaya oturma: waterDepth \< shipDraft + safetyMargin; hız ve temas
    açısına göre hasar.

-   Hasar modeli deterministik ve test edilebilir olmalı; görsel patlama
    efektleri değil, oyuncunun kararlarını etkileyen anlaşılır sonuçlar
    önceliklidir.

# 11. COLREG eğitim ve trafik yapay zekâsı

-   Kademeli müfredat: baş başa, kesişen, yetişen, çoklu trafik, gece
    fenerleri, kısıtlı görüş.

-   NPC gemileri rota ve hız planına sahip; çarpışma riskini CPA/TCPA
    benzeri göreli hareket ölçümleriyle tespit et.

-   Kural motoru karşılaşma sınıfı, görüş durumu, gemi niteliği ve
    mevcut koşullara göre karar üretir; tek bir sağ-sol kuralına
    indirgenmez.

-   Oyun puanı ve uyarıların gerekçesi kaydedilir: olay zamanı, iki
    geminin durumu, ilgili kural ailesi, beklenen davranış, gerçekleşen
    davranış.

-   Gerçek COLREG metni/yorumları uzman denetiminden geçirilmeli; oyun
    eğitim amaçlıdır, gerçek deniz seyrinde kullanılmaz.

-   Kaptan asistanı: Kapalı, Temel, Tam; sesli/ekran uyarıları, tehlike
    analizi, hız azaltma ve manevra önerisi; oyuncunun yerine dümen
    kullanmaz.

# 12. Puanlama, yıldız ve sıralama

  -----------------------------------------------------------------------
  Kriter                              Azami puan
  ----------------------------------- -----------------------------------
  Güvenli seyir                       25

  COLREG uyumu                        25

  Hasar durumu                        20

  Manevra kalitesi                    15

  Süre                                10

  Yakıt tüketimi                      5

  TOPLAM                              100
  -----------------------------------------------------------------------

COLREG içermeyen görevlerde 25 puan, diğer uygun ölçütlere normalize
edilerek dağıtılır. Önerilen yıldız eşiği (testle ayarlanacak): 1 yıldız
50+, 2 yıldız 75+, 3 yıldız 90+ ve kritik ihlal yok. Sıralama: görev
ID + gemi sınıfı + oyun sürümü + doğrulanmış skor; hile önleme ve
çevrimdışı skor doğrulama zorunlu.

# 13. Ekonomi, gemi kilidi ve kaptan kariyeri

-   Gemiler bir kısmı seviye ile, bir kısmı oyun parasıyla açılır; özel
    gemiler etkinlik ödülü olabilir.

-   Yükseltmeler: motor, dümen, gövde, bakım; zorluğu anlamsızlaştıracak
    güç artışından kaçın.

-   Oyun parası: bölüm/başarı ödülleri; ödüllü reklam isteğe bağlı ek
    kaynak verir. Tüm ana içerik ödeme yapmadan erişilebilir.

-   XP ve rütbeler: Güverte Stajyeri, Vardiya Zabiti, İkinci Kaptan,
    Birinci Zabit, Kaptan, Uzakyol Kaptanı, Efsanevi Kaptan. Bunlar oyun
    rütbeleridir.

-   Seyir defteri: mesafe, görevler, gemiler, COLREG başarı oranı, kaza
    geçmişi, rozetler, rekorlar, yıldızlar ve sertifikalar.

# 14. Oyun modları ve veri bütünlüğü

-   Kariyer: elle tasarlanmış seviyeler, görev kilidi, yıldızlar, yeni
    gemiler.

-   Sonsuz Deniz: prosedürel ve tekrar oynanabilir; seed ve zorluk
    artışı kayıt altına alınır.

-   Günlük görev: ortak seed, adil rekabet, çevrimiçi doğrulama.

-   Rekabet: aynı haritada süre, hasar ve puan; gemi türüne göre ayrı
    liderlik tabloları.

-   Offline kayıtlar yerel veritabanında tutulur; çevrimiçi eşitlemede
    işlem kimliği, zaman damgası, sürüm, idempotent ödül işlemleri ve
    çakışma politikası uygulanır.

# 15. Reklam, gizlilik ve güvenlik

-   AdMob geçiş reklamı yalnızca bölüm bitişi gibi doğal aralarda, hedef
    sıklık 3-5 tamamlanan bölüm; aktif seyirde asla gösterme.

-   Ödüllü reklam kullanıcı açıkça seçtiğinde gösterilir; ödül yalnızca
    doğrulanmış tamamlanma callback/uygun sunucu doğrulaması sonrası bir
    kez verilir.

-   Tek seferlik reklam kaldırma satın alımı; ödüllü reklamın isteğe
    bağlı kalıp kalmayacağı ürün ayarında açık tanımlanır.

-   Çocuklara yönelik pazarlama/yaş derecesi, GDPR/KVKK ve platform
    gizlilik/izin gereklilikleri yayın öncesinde güncel resmî
    kaynaklarla doğrulanır.

-   Sunucuda en az yetki, erişim kuralları, giriş doğrulama, oran
    sınırlama, gizli anahtarların istemciye gömülmemesi, güvenli ödeme
    doğrulama, veri silme/hesap silme akışı.

-   Analitik: tutorial tamamlanma, bölüm başarısı, retention, reklam
    gösterimi, çökme, sensör izin reddi; gereksiz kişisel veri toplama.

# 16. Ses ve sanat üretim şartnamesi

-   Yarı gerçekçi modern 2D; 6 gemi üstten görünüş, ölçek tutarlılığı,
    gemi başı net seçilebilir, gece ve gündüz varyantları.

-   Çevre katmanları: su, sığlık, kıyı, kaya, liman, navigasyon işareti,
    köpük izi, yağmur, sis, ışık.

-   Dinamik müzik: sakin/tehlike/başarı; gemiye özel motor ve dümen
    sesleri; rüzgâr/dalga/yağmur/fırtına; stereo uyarılar.

-   Ayrı müzik, efekt, ortam ve asistan ses düzeyleri; sessiz modda
    temel kritik uyarıların görsel karşılığı.

-   Dosya adlandırma: ship\_\<type\>\_\<state\>, sfx\_\<event\>,
    map\_\<id\>; lisans/üretim kaynağı kaydı.

# 17. Önerilen teknik mimari ve kod organizasyonu

Bu bölüm kesinleşmiş motor kararı değildir: tarayıcı prototipi
HTML5/TypeScript + Canvas veya Phaser; mobil ürün için Unity (C#) ya da
Godot (GDScript/C#) teknik keşiften sonra seçilecek. Tarayıcı kodunu
birebir taşımak zorunlu değildir; veri şemaları, matematik, test
senaryoları ve oyun kuralları taşınmalıdır.

  -----------------------------------------------------------------------
  Katman                              Sorumluluk
  ----------------------------------- -----------------------------------
  Core simulation                     Sabit timestep, gemi fiziği,
                                      rüzgâr/akıntı, hasar, collision

  Game rules                          Görevler, COLREG, skor, ekonomi,
                                      ilerleme

  Presentation                        2D renderer, hibrit kamera, HUD,
                                      ses, VFX

  Input                               Sensör izni, kalibrasyon, tilt
                                      filtresi, hız kontrolü

  Persistence                         Yerel kayıt, şema sürümü,
                                      migrasyon, sync queue

  Online services                     Auth, leaderboard, daily seed,
                                      cloud save, anti-cheat

  Monetization                        AdMob, reward validation,
                                      remove-ads purchase

  Tooling & tests                     Map editor/data validator, replay,
                                      unit/integration/E2E
  -----------------------------------------------------------------------

Önerilen klasörler: /src/core, /src/input, /src/world, /src/ships,
/src/rules, /src/ui, /src/audio, /src/services, /src/data, /tests,
/assets, /docs. Her bileşen arayüzle ayrılmalı; reklam ve ağ kodu
simülasyona doğrudan bağlanmamalı.

# 18. Veri şemaları ve örnek sözleşmeler

ShipConfig: id, displayName, dimensions, draft, movement, rudder,
resistance, hpByZone, systems, unlockRule, upgrades. LevelConfig: id,
mapId, shipIds, spawn, goal, weatherTimeline, trafficScenario,
timeTarget, scoringProfile, tutorialHints. SaveGame: schemaVersion,
playerId, localRevision, completedLevels, stars, currencies,
unlockedShips, upgrades, xp, achievements, settings, pendingSyncEvents.
EventLog: eventId, sessionId, timestamp, type, entityIds, position,
details.

İlk Claude teslimatında bu şemaların TypeScript interface tanımlarını,
örnek JSON dosyalarını ve JSON schema doğrulamasını iste. Veri
versiyonlama ve migration testleri zorunludur.

# 19. Faz bazlı geliştirme yol haritası

## Faz 0 \| Kurulum ve tasarım kilidi

Yapılacaklar: Repo, README, gereksinim matrisi, risk listesi, proje
iskeleti, CI, lint/test, veri şemaları

Bitti tanımı: Temiz kurulumda uygulama açılır; test ve build komutları
başarılı.

## Faz 1 \| Tarayıcı oynanabilir prototip

Yapılacaklar: Dikey Canvas, tek tekne, tilt izin/kalibrasyon, makine,
fizik, basit gerçekçi harita, çarpışma, kamera

Bitti tanımı: HTTPS mobil cihazda gerçek eğimle oynanır; klavye yalnızca
geliştirme modunda; 3 örnek görev çalışır.

## Faz 2 \| Dikey kesit

Yapılacaklar: 3 gemi, hasar bölgeleri, hava, ses, HUD, görev sonucu,
yıldız, yerel kayıt

Bitti tanımı: 15-20 dakikalık kesintisiz test akışı; save/load ve
başarısızlık senaryoları geçer.

## Faz 3 \| Mobil motor geçişi

Yapılacaklar: Unity/Godot kararı, veri aktarımı, mobil sensör, cihaz
performansı, kamera, asset pipeline

Bitti tanımı: iOS/Android cihazda temel oynanış ve aynı fizik kabul
testleri geçer.

## Faz 4 \| Denizcilik sistemleri

Yapılacaklar: 6 gemi, derinlik, akıntı, hava, hasar, COLREG NPC,
asistan, gece

Bitti tanımı: Senaryo testlerinde doğru uyarı/hasar/başarı; uzman COLREG
incelemesi yapılır.

## Faz 5 \| İçerik ve ekonomi

Yapılacaklar: 100 elle tasarlanmış bölüm, sonsuz üretim, günlük görev,
gemi kilidi, XP, profil, ödüller

Bitti tanımı: 100 seviyenin tamamı doğrulayıcıdan geçer; çözümsüz harita
yok; ilerleme korunur.

## Faz 6 \| Çevrimiçi ve reklam

Yapılacaklar: Bulut, auth, sync, liderlik tabloları, AdMob, satın alma,
analitik

Bitti tanımı: Offline-online çakışma testleri, tekil ödül, reklam
aralığı, satın alma geri yükleme geçer.

## Faz 7 \| Kalite, beta ve yayın

Yapılacaklar: Cihaz matrisi, performans, erişilebilirlik, gizlilik,
mağaza varlıkları, test sürümleri

Bitti tanımı: Kritik hata sıfır, hedef FPS/çökme kriterleri, mağaza
uyumluluğu ve yayın kontrol listesi onaylı.

# 20. Claude'a verilecek uygulama komutları

Her komutu ilgili fazda, bir önceki fazın testleri geçtikten sonra
kullan. Claude bir oturumda bağlamı kaybederse bu belgeyi ve son teslim
raporunu yeniden yükle.

### Komut 0 \| Analiz ve proje iskeleti

CLAUDE KOMUTU (aynen kopyalanabilir):

Bu belgeye göre kararları değiştirmeden gereksinim izlenebilirlik
matrisi oluştur: REQ-ID, açıklama, öncelik, faz, test. Tarayıcı
prototipi için TypeScript tabanlı çalışır proje iskeleti üret.
package.json, README, örnek veri, test komutları ve dosya ağacı dahil
olsun. Önce tüm dosyaları eksiksiz oluştur; sonra build/test sonuçlarını
raporla. Varsayımları ayrı listele.

### Komut 1 \| Eğim kontrolü ve fizik

CLAUDE KOMUTU (aynen kopyalanabilir):

Mevcut projede portrait Canvas oyun sahnesi oluştur. Telefon eğimini
izin/kalibrasyon/filtre/dead-zone ile dümen hedefine bağla; ekrandan
makine hızı kontrol edilsin. Sabit 60 Hz simülasyon, atalet, dönüş
yarıçapı, hızlanma/durma, rüzgâr/akıntı için modüler fizik kodu yaz.
HTTPS cihaz testi adımlarını ve sensör yoksa açık hata durumunu ekle.
Birim testlerini çalıştır.

### Komut 2 \| Harita, kamera ve hasar

CLAUDE KOMUTU (aynen kopyalanabilir):

Doğal kıyı, kaya, sığlık, liman girişli 3 oynanabilir seviye ekle. Küçük
haritada tam görünüm, büyükte yumuşak takip ve mini harita uygula.
Baş/kıç/iskele/sancak hasarı, makine/dümen arızası, su alma ve batma
durumlarını ekle. Her sistem için tekrar üretilebilir test senaryoları
yaz.

### Komut 3 \| Mobil mimari kararı

CLAUDE KOMUTU (aynen kopyalanabilir):

Tarayıcı prototipini ve bu şartnameyi temel alarak Unity ve Godot'u
iOS/Android, tilt input, 2D, AdMob, IAP, bakım ve test açısından
karşılaştır. Kararı gerekçelendir, fakat ürün gereksinimlerini
değiştirme. Seçilen motorda çalışan mobil dikey kesit üret ve tarayıcı
sürümündeki veri sözleşmeleri ile davranış testlerini koru.

### Komut 4 \| COLREG, trafik ve kaptan asistanı

CLAUDE KOMUTU (aynen kopyalanabilir):

Kademeli COLREG karşılaşmaları için veri odaklı senaryo motoru oluştur:
baş başa, kesişme, yetişme, gece ve kısıtlı görüş. NPC rota/hız
davranışı ve göreli çarpışma riski hesaplaması ekle. Kapalı/Temel/Tam
kaptan asistanı, olay günlüğü ve açıklanabilir puanlama uygula.
Kuralları uzman incelemesi gerektiren içerik olarak işaretle; gerçek
navigasyon aracı iddiasında bulunma.

### Komut 5 \| 100 bölüm ve kariyer

CLAUDE KOMUTU (aynen kopyalanabilir):

100 seviyenin her biri için JSON içerik üret; seviye aralıkları,
süreler, hava ve trafik müfredatına uy. Her seviye için otomatik
geçilebilirlik/derinlik kontrolü, en az bir güvenli rota, manuel QA
listesi oluştur. 6 gemi, kilit açma, para, yükseltme, XP, 7 rütbe, seyir
defteri ve 100 puan/3 yıldız sistemini entegre et.

### Komut 6 \| Online, ekonomi ve yayın

CLAUDE KOMUTU (aynen kopyalanabilir):

Offline-first kayıt, senkronizasyon kuyruğu, bulut hesap, günlük sabit
seed, doğrulanmış liderlik tablosu, AdMob geçiş/ödüllü reklam, reklam
kaldırma satın alımı ekle. Gizli anahtarları uygulamaya koyma. Çifte
ödül ve veri çakışması testleri yaz. iOS/Android mağaza kontrol listesi,
izin metinleri, gizlilik gereksinimleri ve beta test planını hazırla.

# 21. Her Claude teslimatında zorunlu çıktı biçimi

8.  Kapsam: Bu aşamada hangi REQ-ID'ler tamamlandı, hangileri ertelendi?

9.  Dosya ağacı: Oluşturulan/değiştirilen dosyaların tam yolları.

10. Çalışır teslim: Gerçek dosyalar/kod; yalnızca taslak veya sözde kod
    değil.

11. Kurulum: Sıfırdan çalıştırma, bağımlılık ve komutlar.

12. Test: Otomatik testler, manuel mobil test adımları ve gerçek
    sonuçlar; çalıştırılmadıysa açıkça belirt.

13. Kabul: Maddeli geçer/kalır listesi ve ekran/cihaz doğrulaması.

14. Bilinen eksikler: Riskler, sınırlamalar, sonraki adım;
    tamamlanmamışı tamamlandı diye işaretleme.

# 22. Kritik test matrisi

  -----------------------------------------------------------------------
  Test ID                 Senaryo                 Beklenen sonuç
  ----------------------- ----------------------- -----------------------
  T01                     iOS sensör izni         Net açıklama, çökme yok
                          reddedildi              

  T02                     Android eğim            Nötr tutuşta dümen 0;
                          kalibrasyonu            sağ/solda doğru yön

  T03                     30/60/120 FPS           Benzer simülasyon
                                                  sonucu

  T04                     Büyük gemi tam yoldan   Küçük tekneden daha
                          stop                    uzun durma

  T05                     Sığlık draft altı       Karaya oturma ve uygun
                                                  hasar

  T06                     Dümen sistemi hasarı    Dümen yanıtı
                                                  azalır/sıkışır

  T07                     COLREG kesişme          Olay kaydı,
                          senaryosu               açıklanabilir puan

  T08                     Offline oynanış         Kariyer/sonsuz
                                                  kesintisiz, kayıt
                                                  kalıcı

  T09                     Offline -\> online      Ödül tekrarı yok,
                          eşitleme                çakışma çözülür

  T10                     Reklam akışı            Seyir sırasında geçiş
                                                  reklamı yok

  T11                     100 harita doğrulama    Tüm seviyelerde
                                                  geçilebilir rota

  T12                     Cihaz değişimi          Bulut ilerlemesi geri
                                                  yüklenir

  T13                     Düşük bellek / uzun     Çökme ve belirgin
                          oturum                  bellek sızıntısı yok

  T14                     Sesler kapalı           Görsel kritik uyarılar
                                                  devam eder
  -----------------------------------------------------------------------

# 23. Performans, kalite ve kabul hedefleri

-   Önerilen hedef: orta sınıf hedef cihazda stabil 60 FPS; yoğun
    sahnede kabul edilebilir alt sınır 30 FPS. Ölçüm yapılmadan başarı
    ilan edilmez.

-   Oyun başlatma, sahne yükleme, batarya, ısınma ve bellek tüketimi
    cihaz matrisiyle izlenir.

-   Her değişiklikte otomatik test, build, temel oynanış smoke test ve
    save migration kontrolü.

-   100 bölüm için içerik QA, özellikle kilitlenme, çıkış yolu, su
    derinliği, COLREG tutarlılığı.

-   Yayın öncesi mağaza politikaları, reklam/izin/yaş derecelendirmesi
    güncel resmi dokümanlardan doğrulanır.

# 24. Riskler ve azaltma planı

  -----------------------------------------------------------------------
  Risk                                Önlem
  ----------------------------------- -----------------------------------
  Mobil tarayıcı sensör kısıtları     HTTPS, izin testi, erken gerçek
                                      cihaz doğrulaması

  100 bölüm ve geniş ilk sürüm        Dikey kesit kapıları, otomatik
                                      harita validasyonu, içerik üretim
                                      hattı

  Fizik çok zor / sıkıcı              Kullanıcı testi, veri tabanlı
                                      parametre ayarı, erken tutorial

  COLREG yanlış yorum                 Senaryo bazlı kural motoru, uzman
                                      gözden geçirme

  Offline hile ve çift ödül           Sunucu doğrulama, event
                                      idempotency, skor versiyonlama

  Reklam oyuncu kaybı                 Seyir içi reklam yasağı, frekans
                                      kontrolü ve ölçüm

  İki motor arasında tekrar iş        Paylaşılan veri şeması, test
                                      vektörleri, erken mobil karar

  Kapsam/zaman belirsizliği           Faz kapıları ve tahminleri dikey
                                      kesitten sonra güncelleme
  -----------------------------------------------------------------------

# 25. Karar kaydı, açık noktalar ve varsayımlar

Kesin kararlar: Bu belgenin 2. bölümünde listelenenler. Öneri/uygulama
varsayımı: TypeScript, Canvas/Phaser, Unity/Godot seçimi, yıldız
eşikleri, XP miktarları, gemi açılma seviyeleri, fizik katsayıları,
backend sağlayıcısı, analitik aracı ve kesin yayın takvimi. Bunlar
test/teknik keşifle kesinleşecek.

Özellikle açık: ilk yayın hedef tarihi, bütçe, geliştirici sayısı, hedef
cihaz minimum sürümleri, çoklu dil listesi, 100 seviyenin tek tek
tasarım ayrıntıları, görsel varlık lisansları ve bulut sağlayıcısı.
Claude bu alanları uydurmayacak; öneri olarak etiketleyecek.

# 26. Claude için son kontrol listesi

-   Onaylanan kararların hiçbiri sessizce değiştirilmedi.

-   Tarayıcı prototipi ile mobil nihai ürün ayrı teslim kapıları olarak
    ele alındı.

-   Eğimle dümen dışında oyuncuya alternatif sanal dümen/joystick
    eklenmedi.

-   100 bölüm, 6 gemi ve tüm sistemler ilk yayın hedefinden çıkarılmadı.

-   Her fazda çalışan çıktı, test ve eksik listesi üretildi.

-   COLREG eğitimi ve gerçek seyir güvenliği arasındaki ayrım açık.

-   Offline-first kayıt, reklam ödülü ve satın alma doğrulaması güvenli
    tasarlandı.

-   Geliştirme sonu teslim: kaynak kod, kurulum dokümanı, test raporu,
    asset lisans envanteri, mağaza paketleri ve yayın kontrol listesi.

BELGE SONU • Bu şartname, Claude'a tek seferde proje bağlamı vermek için
tasarlanmıştır. Kod üretimi ve doğrulama, faz faz yürütülmelidir.
