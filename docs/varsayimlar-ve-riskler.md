# Varsayımlar, açık noktalar ve riskler

Şartname §25 gereği: ürün kararları değiştirilmedi. Aşağıdakiler **uygulama varsayımı / öneri** olarak etiketlidir ve test veya teknik keşifle kesinleşecektir.

## Karar kaydı (ürün sahibi onaylı değişiklikler)

| ID | Tarih | Karar | Önceki | Gerekçe |
|---|---|---|---|---|
| D-01 | 2026-12-11 | **Görsel yön B: 3D gerçekçi, eğik kamera (~45°), kuzey hep yukarıda, kamera gemiyi izler.** Telgraf: sürüklenebilir pirinç makine telgrafı. | Şartname §2 "yarı gerçekçi modern 2D, üstten" | Ürün sahibi üç canlı taslaktan (design/gorsel-yonler.html) B'yi seçti. Gerçekçi his korunur; derinlik, sığlık, fizik ve oyun kuralları aynen geçerli. Tarayıcı sürümü Three.js (WebGL) ile çizilir. |
| D-02 | 2026-12-12 | **Telefon eğimiyle dümen tamamen kaldırıldı; yerine ekranda parmakla çevrilen dümen tekerleği.** Kalibrasyon, sensör izni ve eğim ayarları silindi (kayıt v2, göçle). | Şartname §1/§2/§5 "telefon eğimi = dümen", §26 "sanal dümen yok" | Ürün sahibinin açık isteği ("Telefon sağ sol eğme kaldıralım… onun yerine bir dümen koyalım"). Tekerlek ±180° = tam dümen; çift dokunuş ortalar. |
| D-20 | 2026-12-13 | **Ana menü:** logo ve başlık küçüldü, kariyer haritası yukarı uzadı; alt bar yalnızca ikonlu (Filo 🚤, Ayarlar ⚙️), ortada büyük, parlayan altın OYNA düğmesi. Harita zemini artık ekran çözünürlüğünde, 1024'lük karolar hâlinde çiziliyor (önce görünen karo; ölçek ≤ 2,5 cihaz pikseli/birim); ağaç, kaya, tekne, fener vektörel. | D-08 menü düzeni | Ürün sahibi isteği ("harita bulanık"). |
| D-19 | 2026-12-13 | **Kokpit (iç) kamera:** HUD'daki dümen simidi ikonlu düğmeyle dış ↔ kokpit. Göz dümen başında (simidin ~2 m gerisi, ~0,9 m yukarısı), geminin yalpa/baş-kıç hareketiyle sallanır, ~8° aşağı bakar; konsol, saatler ve dümen açısıyla dönen simit görünür. Kokpitte mini harita hep açık, 180° çevirme gizli; seçim oturum boyunca korunur. | D-06 kamera | Ürün sahibi isteği. |
| D-18 | 2026-12-13 | **"Hangar" → "Filo" / "Fleet"** (ekran başlığı "Filom" / "My Fleet"); yalnızca oyuncu tekneleri, açılış sırasıyla, kaydırılabilir sekmeler. | §13 Hangar adı | Ürün sahibi isteği. |
| D-17 | 2026-12-13 | **Trafik çeşitliliği:** her üretilen bölümde en az bir geçit; geçitten çoğunlukla tanker, yük ve konteyner gemisi, bazen feribot, yelkenli ya da balıkçı önümüzden geçer. Kanal trafiğine yelkenli eklendi. Yelkenli için **COLREG Kural 18**: makineli tekne yelkenliye yol verir (yetişme hâli hariç; baş başa durumda da Kural 14 değil 18). 4. bölüme karşıdan gelen yelkenli, 6. bölümde feribot yerine yük gemisi. | §11 trafik | Ürün sahibi isteği. |
| D-16 | 2026-12-13 | **Oyuncu tekneleri yalnızca 10 hızlı tekne (12–20 knot):** Gezi Teknesi (Bowrider), Şişme Bot (RIB), Açık Konsol Tekne, Kabinli Gezi Teknesi, Kılavuz Botu, Spor Yat, Devriye Botu, Flybridge Motoryat, Trawler Yat, Mega Yat. Bölüm geçtikçe açılır (2, 4, 9, 14, 19, 29, 39, 54, 69. bölümler). Eski 6 gemi (motorbot, balıkçı, feribot, yük, konteyner, tanker) + yelkenli yalnızca trafik ve batık olarak kalır (`role: traffic`). Eski kayıtlar tamamladıkları bölümlere göre yeni teknelere kavuşur (kayıt yapısı değişmez). 2, 3 ve 6. bölümün hedef süreleri yeni teknelere göre uzatıldı. | §4 gemi listesi, §13 | Ürün sahibi isteği ("yavaş gemilerle sıkıcı"). |
| D-15 | 2026-12-13 | **Harita sınırı görünür:** kenardan 6 m içeride, ~42 m arayla sarı "X" tepelikli özel işaret şamandıraları (karada/iskelede olanlar atlanır; gece hafif kendinden aydınlık). Mini haritada sınır sarı kesik çizgi. | — | Ürün sahibi onayı ("Evet koy"). |
| D-14 | 2026-12-12 | **Sıkışma güvenlik ağı.** Harita sınırı artık geminin üzerine kilitlendiği görünmez duvar değil: gemiyi içeri iten, boyunca kayılabilen yumuşak bir sınır; 40 m kala "Harita sınırı" uyarısı. Makine çalışırken gemi 8 s boyunca 2 m'den az yer değiştirirse römorkör onu son güvenli konumlardan birine (en az bir boy ya da 25 m geri) çeker, makine STOP'a alınır; puanda çarpışma gibi sayılır ve kusursuz yıldızı engeller. Makine STOP'tayken kurtarma yapılmaz. | — | Ürün sahibinin 5. bölüm raporu: kuvvetli rüzgârda doğu sınırına dayanan feribot FULL'de 0 knot kaldı. |
| D-13 | 2026-12-12 | **Kamera her bölüm başında geminin baş yönüne bakar** (gemi ekranda ileri/yukarı gider); önceki bölümde yapılan çevirme yeni bölüme taşınmaz. Hasar paneli (gövde, su alma, makine, dümen) yalnızca hasar alınca görünür, "HASAR" başlığıyla. | D-06 "varsayılan kuzey yukarı" | Ürün sahibi isteği; mini harita kuzey-yukarı kalır. |
| D-12 | 2026-12-12 | **Yeni engel türleri:** yolda kalmış (arızalı, yerinden kıpırdamayan) tekne ve kaya adacık üstünde deniz feneri; ayrık tehlike şamandırası. Bölüm 1'den itibaren kademeli: 1–6'ya elle yerleştirildi (her biri otopilotla çarpmadan bitirilebilir), 7–99'da tekne sayısı zorlukla 1'den 5'e çıkar, her bölümde bir fener. Gece fener döner ışık huzmesi, tekne turuncu tehlike feneri yakar. | — | Ürün sahibi isteği ("ilk bölümler çok kolay"). |
| D-11 | 2026-12-12 | **Yanaşmada daireye ok yönünde girmek yeterli;** hız şartı kaldırıldı (yavaş giriş yalnızca puanı artırır). Üretilen liman bölümlerinde de varış hızı şartı yok. | Şartname §6/§8 yanaşma kuralı (hız sınırı) | Ürün sahibi isteği. |
| D-10 | 2026-12-12 | **Geri bildirim ve puanlama isteği.** Ana menüde ✉️: e-posta uygulaması support@azaleasan.com adresine kategori, sürüm, bölüm ve cihaz bilgisiyle açılır. İlk bölüm bitince bir kez "beğendin mi?" sorulur: Evet → mağazanın kendi puanlama penceresi (iOS/Android), Pek değil → geri bildirim. **Puana ödül bağlanmadı:** Apple (Kural 5.6.1) ve Google Play puan karşılığı ödülü yasaklar. Kayıt v5. | — | Ürün sahibi isteği. support@azaleasan.com posta kutusu (ör. Cloudflare Email Routing ile yönlendirme) kurulmalı. |
| D-09 | 2026-12-12 | **Geri yol (tornistan) eklendi:** telgrafın ASTERN tarafı 4 kademe. Bölüm 1 karşıdan gelen balıkçı + kayalık slalomla yeniden tasarlandı; 7–10 arası üretilen bölümlere de trafik eklendi. Kariyer haritası oyun görünümlü takımada zemini aldı. Ana menüye Sonsuz Deniz ve Günlük Görev eklendi. | Şartname §5 "ileride geri yol" | Ürün sahibi isteği (sıkıcı ilk bölüm, geri gidememe). |
| D-08 | 2026-12-12 | **Ana menü mobil oyun düzeninde:** ilk açılışta kaptan adı; üstte dil (TR/EN) ve müzik; ortada kariyer haritası; altta Hangar / OYNA / Ayarlar. Menüde denizci şarkısı ("Drunken Sailor", geleneksel, kamu malı ezgi; WebAudio ile üretilir). İngilizce dil eklendi. | Şartname §3 ana menü (Kariyer/Sonsuz/Günlük/Hangar/Profil) | Ürün sahibi isteği. Sonsuz Deniz ve Günlük Görev Faz 5/6'da menüye eklenecek. |
| D-07 | 2026-12-12 | **Kariyer 99 bölüm, sırayla açılır, bölüm seçimi yok.** OYNA sıradaki bölümü başlatır; harita ilerlemeyi gösterir. 1–6 elle, 7–99 müfredata göre deterministik üretici (§8 aralıkları). | Şartname §2/§8 "100 elle tasarlanmış bölüm", bölüm seçimi | Ürün sahibi isteği. Üretilen bölümler doğrulayıcıdan geçer; ileride elle ince ayar yapılabilir. |
| D-06 | 2026-12-12 | **Kamera dokunarak 180° çevrilebilir, iki parmakla hafif çapraz döndürülebilir;** varsayılan yine kuzey yukarı. Zoom 0,3×'e kadar yakın. | D-01 "kuzey hep yukarıda" | Ürün sahibi isteği. Mini harita kuzey-yukarı kalır; HUD'daki pusula düğmesi kameranın baktığı yönü gösterir. |
| D-05 | 2026-12-12 | **Mobil altyapı: Capacitor.** Mevcut Vite + TypeScript + Three.js oyunu iOS/Android uygulaması olarak paketlenir; iOS derlemesi ve TestFlight yüklemesi GitHub Actions macOS sunucusunda. | Şartname §17/§19 Faz 3 "Unity/Godot kararı" | Ürün sahibi seçimi. Yeniden yazma yok, tek kod tabanı, fizik/kural testleri aynen geçerli; Mac gerekmez. Risk: WebView performansı (cihazda ölçülecek, REQ-047). |
| D-04 | 2026-12-12 | **Bölüm öncesi brifing ekranı kaldırıldı; bölüm kartına dokununca seyir başlar.** Kartta gemi, hava ve hedef süre yazar; görev ayrıntıları oyun içi ipuçlarında. | Şartname §3 adım 3 "Bölüm öncesi görev brifingi" | Ürün sahibi isteği ("Seyre başla ekranını kaldır"). |
| D-03 | 2026-12-12 | **Trafik gemileri ve COLREG değerlendirmesi Faz 4'ten öne alındı**; dalga etkisi, Ege tipi gemi modelleri, yunus/balina eklendi. | Şartname §27 faz planı (COLREG Faz 4) | Ürün sahibi isteği. COLREG kuralları basitleştirilmiş oyun yorumudur; yayından önce denizcilik uzmanı incelemesi gerekir (R-COLREG). |

## Varsayımlar

| ID | Varsayım | Neden | Ne zaman kesinleşir |
|---|---|---|---|
| A-01 | İç hesaplar SI biriminde (m, m/s, s, derece); arayüzde hız knot | Fizik formülleri ve testler tek birimle sade kalır | Faz 1 |
| A-02 | Dünya koordinatı: +x doğu, +y güney; heading 0° = kuzey, saat yönünde | Ekran koordinatıyla aynı, denizcilik heading'i ile uyumlu | Faz 1 |
| A-03 | Tarayıcı prototipi: Vite + TypeScript; çizim Faz 1'de Canvas 2D, Faz 2'den itibaren Three.js 3D (D-01) | Fizik/kural kodu motor bağımsız kalır, Faz 3'te taşınması kolay | Faz 3 motor kararı |
| A-04 | Prototip GitHub Pages'te yayınlanır (HTTPS) | Telefondan kolay erişim (D-02 sonrası sensör izni gerekmez) | Faz 1 |
| A-05 | Uygulama kimliği `com.azaleasan.shipmaze` | Geliştiricinin diğer uygulamalarıyla aynı düzen | Faz 3 |
| A-06 | Motorlu tekne değerleri (8 m, 0.7 m draft, 11 m/s ≈ 21 kn) başlangıç tahmini | Gerçek sertifika hedeflenmez (§4) | Faz 1-2 oynanış testi |
| A-07 | Yükseltme çarpanı en fazla 1.15, kademe en fazla 5 | "Pay-to-win yok" kararını veri düzeyinde korumak | Faz 5 ekonomi testi |
| A-08 | Varsayılan dil Türkçe; arayüz metinleri tr + en | Şartnamede dil listesi açık (§25) | Ürün sahibi kararı |
| A-09 | Varsayılan asistan modu "Temel" | Yeni oyuncuya yardım, ama dümene karışmaz | Faz 4 kullanıcı testi |
| A-10 | Seviye kimliği öneki: `career_`, `endless_`, `daily_`, `proto_` | Mod ayrımı ve sıralama tablosu anahtarı | Faz 5 |
| A-11 | Şemaya uymayan kayıt sessizce silinmez; yedeklenip yeni kayıt açılır | Oyuncu ilerlemesi kaybolmasın | — |
| A-12 | Faz 1'de karaya oturma bölümü bitirir | Şartname geri yolu ileriye bırakıyor (§5); geri yol yokken oturan tekne kurtarılamaz. Geri yol eklenince düşük hızlı oturma kurtarılabilir olabilir | Ürün sahibi / Faz 2 |
| A-13 | Güvenlik payı 0,3 m; yanaşma bölgesine giriş hızı ≤ 1,8 m/s (≈3,5 kn) | Motorlu tekne D.SLOW ile yanaşabilsin | Faz 2 oynanış testi |
| A-14 | Kaya ve iskele/mendirek dik kenarlı (yanı derin → sert çarpışma); kara kıyısı eğimli (önce karaya oturma) | Çarpışma ile karaya oturma oyuncu için ayırt edilebilir olsun | Faz 2 |
| A-15 | (Geçersiz — D-02 ile eğim kaldırıldı) | — | — |
| A-16 | Varsayılan hassasiyet 1,5, ölü bölge 2°, filtre 0,08 s; kalibrasyon ekranında hassasiyet 0,8–2,5 ayarlanabilir | Başlangıç değeri; his testi gerekir | Cihaz testi |
| A-17 | Hibrit kamera (3D): harita, gemi ekranda yeterince büyük kalacak şekilde sığıyorsa tam görünüm; değilse takip. İki parmakla yakınlaştırma 0,6×–1,8× | Şartname §1, §6; 320 px ekranda da okunur | Cihaz testi |
| A-18 | Çarpışma hasarı = 6·v² (v > 0,4 m/s), karaya oturma = 4·v²; hiçbir bölge 0'a inince kritik hasar | Basit, deterministik, test edilebilir (§10) | Faz 2 hasar modeli |
| A-19 | Bölümler sırayla açılır (önceki bitince); gemiler bölüm bitince açılır (balıkçı: 3. bölüm, feribot: 4. bölüm). Geliştirici modunda hepsi açık | Şartname §13-14 | Faz 5 ekonomi |
| A-20 | Puan formülü: güvenli seyir (çarpışma −%30, tehlikeli yakınlık süresi), hasar (gövde × (1−su), arıza −%30), manevra (dümen hareketi/mesafe + yanaşma hızı/yönü), süre (altın/hedef), yakıt (∫oran^1,5). Yıldız 50/75/90; 3 yıldız için çarpışma, su alma ve arıza olmamalı | §12 açıklanabilir puan; eşikler testle ayarlanacak | Oynanış testi |
| A-21 | Su alma: bölge hasarı %30'u geçince başlar; kırık bölge en hızlı su alır. Su, hızı (en çok −%50) düşürür ve su çekimini (en çok +%35) artırır; su %100 → batma | §10: zamanla artan su alma, batma eşiği | Faz 4 |
| A-22 | Darbe şiddeti engel türüne göre: şamandıra ×0,15 (D-03 ile 0,3'ten düşürüldü), iskele ×1, kaya ×1,2; gemi kütle sınıfına göre ×1/1,6/4/8. Kıç darbesinin %60'ı dümene, %40'ı makineye geçer; dümen sağlığı %25 altına inince sıkışır | Deterministik, test edilebilir hasar (§10) | Faz 4 |
| A-23 | Balıkçı 14 m / 1,8 m su çekimi / 10 kn; feribot 70 m / 3,4 m / 14 kn (oynanış değerleri, gerçek gemi sertifikası değil) | §4 | Oynanış testi |
| A-24 | Tam görünüm yalnızca ≤ 500 m haritalarda; takipte kamera mesafesi gemi boyunun 13 katı (en az 110 m) | Büyük gemide çevre görünür, küçük haritada her şey tek ekranda | Cihaz testi |
| A-25 | Tüm sesler WebAudio ile üretilir; müzik: sakin pad + tehlikede nabız + başarı arpeji | Lisans riski yok; Faz 3'te gerçek ses kayıtları değerlendirilebilir | Faz 3 |
| A-26 | Dümen tekerleği ±180° = dümen sınırı (doğrusal), 3° ölü bölge | Tek el başparmakla tam dümen yarım turda; ince ayar mümkün | Cihaz testi (D1–D4) |
| A-27 | Dalga alanı 4 sinüs bileşeni; deniz durumuna göre genlik: sakin 0,06 · hafif 0,22 · orta 0,5 · dalgalı 0,95 · çok dalgalı 1,6 m; 0–5 m derinlikte sönümlenir. Aynı alan su yüzeyini ve gemi yalpa/baş-kıç vurmasını sürer; küçük gemide dalga dümeni de etkiler (yaw, hız kaybı) | Görsel ve fizik tutarlı; küçük teknede dalga hissedilir | Oynanış testi |
| A-28 | COLREG: risk = TCPA 0–150 s ve DCPA < 1,5·L+40 m. Sınıflandırma Kural 13 (yetişme >112,5°), 14 (karşı karşıya ±6°), 15/17 (kesişme). Uygun: karşı karşıya/yol verirken ≥15° sancağa ya da belirgin yavaşlama; yol hakkında rota/hız korunur | Açıklanabilir, deterministik puan (§11); uzman incelemesi gerekir | Uzman incelemesi |
| A-29 | NPC gemiler COLREG'e uyar: yol vermeleri gerekirse sancağa 40/25/15° kaçınır (derinlik ve kara kontrolüyle), güvenli yön yoksa yavaşlar/durur; risk geçince rotaya döner; varışta demirli bekler | Oyuncunun kurala uygun davranışı görmesi; NPC karaya oturmaz | Oynanış testi |
| A-30 | Yunus/balina yalnızca görsel; 45–105 sn aralıkla, ≥4 m (yunus) / ≥8 m (balina) derin suda, ekranda görünecek yerde belirir | Atmosfer; oynanışı etkilemez | Oynanış testi |
| A-31 | Harita dışında 3 km'lik kaba "etek" arazi (kenar değerini sürdürür, karada hafif tepeler, seyrek ağaç); yalnızca görsel | En uzak yakınlaştırmada ekranın kenarı boş kalmasın | Cihaz testi |
| A-32 | Kariyerde gemiyi bölüm belirler (LevelConfig.shipIds[0]); balıkçı Bölüm 3, feribot Bölüm 4 bitince açılır. Serbest gemi seçimi (Gemi Hangarı, §3) sonraki adım | Puan/süre hedefleri gemiye göre ayarlı | Ürün sahibi kararı |
| A-33 | Capacitor 9, iOS 16+, Android 8 (API 26)+; uygulama adı "ShipMaze"; derleme numarası = GitHub çalışma no | Capacitor varsayılanları; mağaza adı ayrıca uzun ad | Faz 7 |
| A-34 | Üretici kanal haritası: kıvrım eğrilik yarıçapı ≥ 2,2 × geminin dönüş yarıçapı; kanal yarı genişliği ≥ max(26 m, 4B + 0,45L) ve zorlukla %35 daralır; engeller kanal kenarında (orta yol açık); doğrulamada gemi genişliğinin yarısı ek pay | Her bölüm gemiye göre çözülebilir kalsın | Oynanış testi |
| A-35 | Gemi parametreleri: yük gemisi 100 m/6 m/12 kn, konteyner 160 m/8,5 m/16 kn (rüzgâr alanı en yüksek), tanker 180 m/11 m/13 kn (durma ~800 m); açılma: 29, 49, 69. bölüm | Şartname §4 oynanış kimlikleri | Oynanış testi |
| A-36 | Kural 19: görüş < 800 m ve hedef görüş mesafesinin ötesindeyse kısıtlı görüş; uygun davranış = belirgin yavaşlama (≤ %60) ve 15°'den fazla iskeleye dönmeme | Basitleştirilmiş oyun yorumu | Uzman incelemesi |
| A-37 | Gece: güneş yerine soluk ay ışığı, su %74 karartılır; fener haleleri kamera uzaklığıyla büyür; şamandıra fenerleri çakar (iskele/sancak 4 sn'de bir) | Okunurluk; gerçek fener karakterleri sadeleştirildi | Cihaz testi |
| A-38 | Sıralama listesi çevrimiçi olacak (Faz 6), oyun kendisi çevrimdışı tek oyunculu; kaptan adı şimdiden kayıtta (kayıt v3) | Ürün sahibi açıklaması | Faz 6 |
| A-39 | Geri yol gücü ileri kademenin %55'i; ileri giderken tornistanda fren = ivme + sürtünme; geri yolda dümen etkisi ters ve hızın %45'i kadar, geri çalışan pervane dümene su vermez | Gerçek gemilerde tornistan zayıf ve dümen geri yolda kötü tutar | Oynanış testi |
| A-40 | Üretilen bölüm hedef süresi: rota / yarım yol hızı + ivmelenme payı, gemi boyuyla ×(1 + (L−40)/250); liman girişinde yavaşlama payı; liman bölümlerinde akıntı ≤ 0,3 m/s | Otomatik pilot taramasında süre oranı medyan ~0,85 | Oynanış testi |
| A-41 | Kural 8/16 zamanlama: ilk belirgin manevra güvenli mesafenin 0,8 katından yakında yapılırsa "geç"; Kural 17: yol hakkı olan gemi güvenli mesafenin 1,3 katından uzakta manevra yaparsa "erken" | Uzman incelemesi bekliyor (docs/colreg-inceleme-paketi.md) | Uzman incelemesi |
| A-42 | Günlük görev tohumu = tarih + sürümün ana.ara kısmı; tekne 10 oyuncu teknesinden tohumla seçilir (D-16) (kilit gerekmez), zorluk 25–84 | Herkes için aynı görev; yama sürümleri görevi değiştirmez | Faz 6 |
| A-43 | Yolda kalmış tekne: balıkçı 14×4,6 m ya da motorbot 8×2,8 m beşgen gövde, sert engel; suyun derinliğini değiştirmez. Fener adacığı yarıçapı 7 m (kaya). Yerleştirme: oyuncu rotasından ≥ 1,4 × gemi eni + 14 m yana, trafik rotalarından ≥ 16 m | Çözülebilirlik ve görünürlük | Oynanış testi |
| A-44 | Tekne değerleri (boy, en, su çekimi, hız, ivme, dümen) gerçek sınıflara yakın tahmindir; denge oynanış testiyle ayarlanacak | Ürün sahibinin 12–20 knot aralığı | Oynanış testi |
| A-45 | Rota bulucu (geçilebilirlik) artık merkez + gövde yarı genişliği, ara ve emniyet payı halkalarında ~4 m arayla yoklar. Eski 5 noktalı yoklama küçük teknede 5 m'lik kayayı/şamandırayı kaçırıyordu; bu düzeltme bazı üretilen bölümlerin haritasını (alt tohum) değiştirebilir | Küçük teknede çözülebilirlik | Tüm bölüm taraması |
| A-46 | Kokpit göz yüksekliği ve konsol ölçüleri tüm teknelerde ortak; kapalı köprülü teknelerde göz cam bandının içinde kalacak şekilde ayarlı | Görüş | Cihaz testi D29 |

## Açık noktalar (uydurulmadı, ürün sahibine sorulacak)

İlk yayın tarihi · bütçe · ekip büyüklüğü · minimum iOS/Android sürümü · dil listesi · 100 seviyenin tek tek tasarımı · görsel varlık kaynağı/lisansı · bulut sağlayıcısı · analitik aracı.

## Riskler

| Risk | Etki | Önlem | Durum |
|---|---|---|---|
| iOS derlemesi için Mac yok | Faz 3'te Unity/Godot ile iOS derlenemeyebilir | Motor kararında bulut derleme (Codemagic, Unity Build Automation vb.) ölçüt olarak değerlendirilecek | Açık |
| Mobil tarayıcı sensör kısıtları | Prototip bazı cihazda çalışmayabilir | HTTPS, iOS izin akışı, erken gerçek cihaz testi (T01, T02) — kod hazır, cihaz testi bekliyor | Açık |
| 100 bölüm ve geniş ilk sürüm | Takvim uzar | Faz kapıları, otomatik içerik doğrulayıcı, şablonlu seviye üretim hattı | İzleniyor |
| Fizik çok zor veya sıkıcı | Oyuncu kaybı | Veri tabanlı parametre, erken oynanış testi, kısa eğitim bölümleri | Faz 1-2 |
| COLREG yanlış yorum | Eğitim değeri zarar görür | Senaryo bazlı kural motoru, uzman incelemesi, "eğitim amaçlı" uyarısı | Faz 4 |
| Offline hile ve çift ödül | Ekonomi bozulur | Sunucu doğrulama, eventId idempotency, skor sürümleme | Faz 6 |
| Reklam oyuncu kaybı | Retention düşer | Seyir içinde reklam yasak, frekans sınırı, ölçüm | Faz 6 |
| Tarayıcı → mobil motor geçişinde tekrar iş | Zaman kaybı | Paylaşılan JSON şemaları, motor bağımsız test vektörleri. D-05 ile çözüldü: Capacitor, tek kod tabanı; iOS bulut derlemesi GitHub Actions | ✅ |
| 3D çizimin telefon performansı | Isınma, düşük FPS, pil | Gölge çözünürlüğü, piksel oranı ≤ 2, ağaç sayısı sınırı; gerçek cihazda FPS ölçümü (T13) | Açık — ölçülmedi |
