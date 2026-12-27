# Gerçek cihaz test listesi

Otomatik testler ve tarayıcı testi (iPhone boyutu, 3x) geçti. Aşağıdaki maddeler **yalnızca gerçek telefonda** doğrulanabilir.
Sonuçları her madde için ✅ / ❌ ve kısa not olarak buraya işle.

**Adres:** https://ermtmn.github.io/shipmaze/ (GitHub → Settings → Pages → Source: GitHub Actions açık olmalı)
**Cihazlar:** en az bir iPhone (Safari) + bir Android (Chrome)

| # | Test | Adımlar | Beklenen | iPhone | Android |
|---|---|---|---|---|---|
| D1 | Dümen | Bölüm 1, HALF, dümeni parmakla **saat yönünde** çevir | Dümen göstergesi **SANCAK**, tekne sağa döner | | |
| D2 | Dümen | Dümeni **ters yönde** çevir | **İSKELE**, tekne sola döner | | |
| D3 | Ortalama | Dümene **çift dokun** | Dümen 0°'ye döner | | |
| D4 | Çoklu dokunuş | Bir parmak dümende, diğeri gaz kolunda | İkisi birlikte çalışır, sayfa kaymaz | | |
| D5 | Dalga | Bölüm 6 (orta dalga) | Tekne yalpalıyor, baş-kıç vuruyor | | |
| D6 | Trafik | Bölüm 2 ve 6 | Diğer gemiler görünür; karşılaşmada mavi "Kaptan" önerisi; sonuçta COLREG listesi | | |
| D8 | Gösterge yeri | Bölüm 1 başlangıcı | Dümen/hız göstergesi dümen ile gaz kolu arasında, tekneyi örtmüyor | | |
| D9 | Uzaklaştırma | İki parmakla sonuna kadar uzaklaştır | Ekranın her yeri arazi/deniz; boş gökyüzü kenarı yok | | |
| D10 | Hızlı başlangıç | Bölümler listesinde karta dokun | Ara ekran olmadan seyir başlar | | |
| D11 | Gemi Hangarı | Ana menü → Gemi Hangarı, gemiler arasında geç, gemiyi parmakla döndür | 3D gemi döner; kilitli gemide hangi bölümle açıldığı yazar; geri dönünce takılma yok | | |
| D12 | İlk açılış | Uygulamayı ilk kez aç | Logo, kaptan adı sorusu, TR/EN seçimi; ad yazınca "Denize aç" açılır | | |
| D13 | Menü | Ana menü | Kariyer haritası, "Buradasın" işareti, altta Hangar/OYNA/Ayarlar; denizci şarkısı çalıyor; 🔊 ile kapanıyor | | |
| D14 | Dil | Üstteki EN'e dokun, bir bölüm oyna | Menü, oyun içi yazılar ve sonuç ekranı İngilizce | | |
| D15 | Kamera | Oyunda sağdaki pusula düğmesine dokun; iki parmakla çevir; sıkıştırarak yaklaş | 180° döner; çapraz bakılır; daha yakın zoom | | |
| D16 | Gece | 51. bölüm (geliştirici modunda haritadan seç) | Karanlık deniz, gemilerin kırmızı/yeşil/beyaz fenerleri, çakan şamandıralar | | |
| D17 | Asistan | Ayarlar → Kaptan asistanı: Tam | Karşılaşmada CPA/TCPA ve rotadaki engel bilgisi | | |
| D18 | Geri yol | Bölüm 1'de HALF ile ilerle, kolu sola ASTERN FULL'a çek | Gemi hızla durur, sonra geri gider; hız kırmızı yazılır; geri yolda dümen ters çalışır | | |
| D19 | Kariyer haritası | Ana menüde haritayı yukarı kaydır | Adalar, kumsal, orman, kayalar, tekneler, fenerler; 51–70 gece bölgesi karanlık | | |
| D20 | Sonsuz Deniz | Menüde 🌊 Sonsuz Deniz → bitir → Devam et | Her etap farklı harita, giderek zorlaşır; en iyi seri menüde görünür | | |
| D21 | Günlük Görev | Menüde 📅 Günlük Görev; ertesi gün tekrar | Aynı gün hep aynı görev; ertesi gün yenisi | | |
| D22 | Geri bildirim | Menüde ✉️ → Hata bildir | E-posta uygulaması support@azaleasan.com, konu ve teknik bilgiyle açılır | | |
| D23 | Puanlama isteği | Yeni kurulumda Bölüm 3'ü bitir | Kendi penceremiz çıkmaz; mağaza sürümünde Apple/Play puanlama penceresi bir kez çıkabilir (TestFlight'ta görünmeyebilir) | | |
| D28 | Ana menü | Açılış | Logo ve "Bölüm n/99" solda; Sonsuz Deniz ve Günlük Görev sağda, kısa açıklamalarıyla; "Bu modlar ne?" açıklama penceresini açar; harita uzun ve yeşil alanlar dahil keskin; altta Filo ve Ayarlar ikonları, ortada parlayan OYNA; sağ altta "@azaleasan · v…" | | |
| D34 | Dümen ve gaz kolu | Herhangi bir bölüm | Sol altta maun yat dümeni çevrilir, çift dokununca ortalanır; sağ altta gaz kolu (kademe yazısı yok, yalnızca çentikler): yukarı itince ileri, yeşil orta çentikte durur, aşağı çekince geri; LED çubuk motorun gerçek cevabını gösterir; kokpitte 3D gaz kolu öne/arkaya yatar | | |
| D35 | Mesajlar sırayla | Trafikli bir bölüm (ör. 15) | Üstte aynı anda tek "Kaptan" kutusu; ipucu (altın kenar) ile kaptan uyarısı (mavi kenar) üst üste çıkmaz, sırayla gelir | | |
| D36 | Menü ve geçişler | Ana menü, Filom, Ayarlar, dil ve müzik düğmeleri | Dil/müzik düğmesinde ekran göz kırpmaz; harita kesik açılmaz; alt çubukta Filo · OYNA/HARİTA · Ayarlar | | |
| D37 | Müzik | Uygulamayı aç, bölüm oyna, duraklat → ana menü | Müzik açılışta kesik çalmaz, menüye dönünce yeniden başlar; uygulamayı arka plana alıp dönünce de çalar | | |
| D38 | Devam et | Bir bölümde karaya otur | Sonuç ekranında "Onar ve devam et"; dokununca tekne onarılıp devam eder (bölüm başına bir kez, reklamsız) | | |
| D39 | Doğa modelleri ve kaptan | Ağaçlı bir bölüm (ör. 15), dış ve kokpit görünümü | Ağaçlar, çamlar, kayalar ve kaptan görünür; oyun akıcı kalır (takılma yok) | | |
| D33 | Yeni tekne modelleri | Filom ekranında 10 tekne; birkaç bölümde dış ve kokpit görünümü | Gövdede düz boya bantları ve su hattı çizgisi, tik taban, paslanmaz korkuluk, cam ve krom gökyüzünü yansıtıyor; kokpitte konsol, saatler, dönen dümen; telefon akıcı (FPS düşmüyor) | | |
| D32 | Oyun ekranı | Herhangi bir bölüm, dış görünüm | Uyarı / kaptan / ipucu yazıları ekranın üstünde; birkaç saniye sonra iki parmakla yakınlaştırma ipucu (oturumda bir kez); yakınlaşınca dümende kaptan figürü | | |
| D29 | Kokpit kamerası | Herhangi bir bölüm, sağdaki dümen simidi ikonlu düğme | Dümen başından tam ekran görünüm: üstte kabin tavanı ve çerçeve, altta büyük konsol ve dümen simidi (dümeni çevirince simit de döner); kaptan mesajı ve ipuçları ekranın üstünde; dümen, gösterge ve gaz kolu küçük ve yarı saydam, dokununca netleşir ve sorunsuz çevrilir; tekrar basınca dış görünüm | | |
| D30 | Filo | Ana menü, sol alttaki 🚤 | Ekran başlığı "Filom"; 10 tekne kaydırılabilir sekmelerde; kilitliler 🔒 | | |
| D31 | Trafik | 4. bölüm; 7. bölümden sonraki bölümler | 4. bölümde karşıdan yelkenli (Kural 18 ipucu); üretilen bölümlerde geçitten tanker/yük gemisi geçer | | |
| D27 | Sınır şamandıraları | Bölüm 5, adanın doğusu | Haritanın kenarında sarı X tepelikli şamandıra sırası; mini haritada sarı kesik çizgi; gece sarı şamandıralar seçilebilir | | |
| D26 | Sıkışma | Bölüm 5, adanın doğusundan haritanın sağ kenarına git | "Harita sınırı" uyarısı çıkar; gemi kenara dayansa da kenar boyunca ilerler; kenara burnunu dayayıp 8 s kalırsan römorkör seni geri çeker, makine STOP'a gelir | | |
| D24 | Yeni engeller | Bölüm 1 | Kayalar, sığlıklar, iki yolda kalmış tekne, koy ağzında fener; tekneye çarpınca hasar | | |
| D25 | Yanaşma | Bölüm 3 (Limana Yanaşma) | Daireye ok yönünde girince (hızlı da olsa) görev tamamlanır; ters yönde girince "yanlış yön" uyarısı | | |
| D7 | Deniz canlıları | Bölüm 2 veya 6'da 2–3 dk dolaş | Ara sıra yunus sürüsü ya da balina (püskürtme, kuyruk) | | |
| K1 | Dikey ekran | Oyun sırasında telefonu yan çevir | "Lütfen telefonu dik tutun" uyarısı | | |
| K2 | Güvenli alan | Çentikli/Dynamic Island'lı telefonda bak | Üst ve alt göstergeler kesilmiyor | | |
| K3 | Telgraf | Kolu sürükle ve kademelere dokun | Kol kademeye oturur, zil çalar, ibre gecikmeli gelir | | |
| K3b | Geri yol | Telgrafın sol (ASTERN) tarafına dokun | "Sonraki fazda" mesajı, kol STOP'ta kalır | | |
| K11 | Yakınlaştırma | Oyun sırasında iki parmakla sıkıştır/aç | Kamera yaklaşır/uzaklaşır; dümen ve gaz kolu etkilenmez | | |
| K12 | Ses | Ayarlar'dan müzik/efekt/ortam/uyarı düzeyleri | Her biri ayrı değişir; sessiz modda uyarılar ekranda | | |
| K13 | Hava | Bölüm 4: yağmur (30 sn), sis (110 sn) | Yağmur çizgileri, görüş azalır, dalga artar | | |
| K14 | Feribot | Bölüm 5 | Ağır atalet hissi; iskeleye DEAD SLOW ile yanaşılır | | |
| K15 | Performans | Bölüm 2 ve 5'te 1 dk oyna | Akıcı mı? Telefon ısınıyor mu? (FPS ölçümü T13) | | |
| K4 | Bölüm 1 | Koydan çık | Koy tek ekranda görünür, bitirilebilir, sonuçta puan ve yıldız | | |
| K5 | Bölüm 2 | Kayalık geçidi geç | Kamera tekneyi izler, mini harita doğru | | |
| K6 | Bölüm 3 | Akıntıya karşı limana gir, yanaş | Akıntı hissedilir, D.SLOW ile yanaşılır | | |
| K7 | Duraklatma | Oyun sırasında uygulamadan çık / geri dön | Oyun duraklamış olarak bekler | | |
| K8 | Ekran açık | 1 dk dokunmadan oyna | Ekran kararmıyor (destekleyen tarayıcılarda) | | |
| K9 | Akıcılık | Bölüm 2'de tam yol | Takılma yok; mümkünse FPS gözlemi | | |
| K10 | His | Dümen yarım tur = tam dümen uygun mu? | Not: daha hızlı/yavaş tercih | | |

## Geliştirici modu (yalnızca bilgisayarda test için)

`https://ermtmn.github.io/shipmaze/?dev=1` → ← → dümen tekerleğini çevirir, ↑ ↓ veya 1–5 makine.
Bu mod oyunculara sunulmaz.
