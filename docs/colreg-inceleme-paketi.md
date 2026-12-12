# COLREG inceleme paketi (denizcilik uzmanı için)

Bu belge, oyundaki COLREG (1972 Denizde Çatışmayı Önleme Tüzüğü) uygulamasını bir uzmanın hızlıca
inceleyebilmesi için hazırlandı. Oyun **eğitim amaçlıdır**, gerçek seyirde kullanılmaz; kurallar oyun için
sadeleştirilmiştir. Uzmandan beklenen: aşağıdaki yorumların **yanlış öğretip öğretmediğini** işaretlemesi.

Kod: `src/rules/colreg.ts` (hakem), `src/rules/traffic.ts` (yapay zekâ gemileri), testler: `tests/colreg.test.ts`, `tests/faz4.test.ts`.

## 1. Risk değerlendirmesi (Kural 7)

| Oyun kuralı | Değer | Uzman notu |
|---|---|---|
| Çatışma riski: yaklaşıyor (TCPA > 0), TCPA < 150 sn, DCPA < güvenli mesafe | güvenli = 1,5 × büyük gemi boyu + 40 m | ☐ uygun ☐ değişmeli: |
| Risk menzili | max(güvenli × 8, kapanma hızı × 75 sn) | ☐ ☐ |
| Kerteriz değişimi (Kural 7(d)) ayrıca kullanılmıyor; CPA/TCPA hesabı yerine geçiyor | — | ☐ ☐ |

## 2. Karşılaşma sınıflandırması

| Durum | Oyundaki tanım | Kural |
|---|---|---|
| Yetişme | Diğer gemiye pupa feneri sektöründen (kemere 22,5° geriden, yani >112,5°) yaklaşıyorsun | 13 |
| Karşı karşıya | Karşı rotalar ±6° içinde ve diğeri tam baş tarafta | 14 |
| Kesişme — yol veren | Diğer gemi sancak tarafında | 15, 16 |
| Kesişme — yol hakkı | Diğer gemi iskele tarafında | 17 |
| Yetişilen | Arkadan daha hızlı gemi geliyor | 13, 17 |
| Kısıtlı görüş | Görüş < 800 m ve diğer gemi görüş mesafesinin ötesinde (yetişilen durum hariç) | 19 |

☐ ±6° karşı karşıya eşiği uygun mu? (Gece: iki borda feneri birlikte görünüyorsa.)

## 3. Oyuncunun değerlendirilmesi

Bir karşılaşma risk başladığında açılır, yaklaşma bitip 8 sn risk kalmayınca kapanır. Kayda giren: ilk
rotaya göre en büyük sancak/iskele dönüşü, en düşük hız oranı, en yakın mesafe, **ilk belirgin manevranın
yapıldığı mesafe** (≥12° dönüş ya da hızın %60'ına inme).

| Durum | Uygun | Kısmi | İhlal |
|---|---|---|---|
| Karşı karşıya (14) | ≥12° sancağa, zamanında | sancağa ama geç (ilk manevra < 0,8 × güvenli mesafe) ya da hiç manevra yok ama yakın geçiş değil | iskeleye dönüş; manevrasız yakın geçiş (< 0,4 × güvenli); çatışma |
| Yol veren (15/16) | sancağa dönüş veya belirgin yavaşlama, zamanında | geç manevra; iskeleye dönüp yavaşlamadan geçiş | manevrasız yakın geçiş; çatışma |
| Yol hakkı (17) | rota ve hızı korumak; ya da yakın durumda (≤ 1,3 × güvenli) manevra | uzaktan erken manevra | kesişmede > 20° iskeleye dönüş (17(c)); çatışma |
| Yetişen (13) | güvenli mesafede geçiş | — | çok yakın geçiş; çatışma |
| Kısıtlı görüş (19) | hızın %60'ına veya altına inme, iskeleye dönmeme | yavaşlamadan geçiş | > 15° iskeleye dönüş; yavaşlamadan yakın geçiş; çatışma |

Puan: uygun = 1, kısmi = 0,5, ihlal = 0 → ortalama × COLREG puanı (100 puanın 25'i). İhlal varsa 3 yıldız alınamaz.

☐ Kural 17(a)(ii) uyarınca yol hakkı olan geminin "yol veren harekete geçmiyorsa" manevrasına izin veriyoruz; oyunda bunu mesafeyle (1,3 × güvenli) yaklaşık hesaplıyoruz. Uygun mu?
☐ Kural 19(d)'de "yetişilen gemi hariç baş tarafındaki gemi için iskeleye dönüşten kaçın" ve "kemere ya da kemerenin gerisindeki gemiye doğru dönüşten kaçın" ayrımı yapılmıyor; yalnızca iskeleye dönüş cezalandırılıyor.
☐ Kural 9 (dar kanalda sancak tarafında seyir) şu an puanlanmıyor; yalnızca ipucu ile öğretiliyor. Eklenmeli mi?
☐ Kural 6 (emniyetli hız): sisli havada asistan uyarır; ayrıca puanlanmaz.

## 4. Yapay zekâ gemileri

- Yol vermesi gerekiyorsa (karşı karşıya, kesişmede oyuncu sancağındaysa) önce 40°, sonra 25°, sonra 15° sancağa kaçmayı dener; o yön sığ/kayalıksa yavaşlar, çok yakınsa durur.
- Yol hakkı olduğunda rotasını ve hızını korur (yalnızca çatışma çok yakınsa kaçınır — 17(b)).
- Risk geçtikten 6 sn sonra rotasına döner; rotasını bitirince demirler.
- Gece: iskele kırmızı, sancak yeşil borda fenerleri, pruva ve (50 m üstü gemide ikinci) direk feneri, pupa feneri (Kural 23). Fener sektörleri (112,5° / 135°) görsel olarak sadeleştirilmiştir: kamera yukarıdan baktığı için tüm fenerler görünür.

☐ Yukarıdan kamerada fener sektörlerinin gösterilmemesi yanlış öğretir mi? (Seçenek: kameraya göre görünmeyen feneri soldurmak.)

## 5. Test senaryoları (otomatik, `npm test`)

- Karşı karşıya: sancağa dönen oyuncu uygun; iskeleye dönen ihlal ve gerekçesi olay kaydında.
- Yapay zekâ karşı karşıya gelişte sancağa döner; yol hakkı olduğunda erken manevra yapmaz.
- Gemi–gemi çatışması ihlal sayılır, COLREG puanı düşer.
- Sisde görünmeyen gemi Kural 19 olarak sınıflanır; yavaşlayan uygun, iskeleye dönen ihlal; açık havada aynı durum Kural 14.

## 6. Uzman onayı

| İnceleyen | Tarih | Sonuç | Notlar |
|---|---|---|---|
| | | ☐ onaylandı ☐ düzeltmelerle ☐ reddedildi | |
