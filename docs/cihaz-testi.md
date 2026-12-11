# Gerçek cihaz test listesi (Faz 1)

Otomatik testler ve emüle edilmiş sensörle yapılan tarayıcı testi geçti. Aşağıdaki maddeler **yalnızca gerçek telefonda** doğrulanabilir.
Sonuçları her madde için ✅ / ❌ ve kısa not olarak buraya işle.

**Adres:** https://ermtmn.github.io/shipmaze/ (GitHub → Settings → Pages → Source: GitHub Actions açık olmalı)
**Cihazlar:** en az bir iPhone (Safari) + bir Android (Chrome)

| # | Test | Adımlar | Beklenen | iPhone | Android |
|---|---|---|---|---|---|
| T01 | İzin reddi | İlk açılışta **Oyna** → izin sorusunda **İzin Verme** | Açıklayıcı mesaj, çökme yok, **Tekrar dene** butonu | | |
| T01b | İzin verme | Sayfayı yeniden aç → Oyna → **İzin Ver** | Kalibrasyon ekranı açılır, gösterge eğimle hareket eder | | |
| T02 | Yön | Kalibrasyonda nötr ayarla, telefonu **sağa** eğ | Gösterge **SANCAK** (yeşil) tarafına gider | | |
| T02b | Yön | Telefonu **sola** eğ | Gösterge **İSKELE** (kırmızı) tarafına gider | | |
| T02c | Nötr | Rahat tutuşta bekle | Dümen 0°, titremiyor | | |
| T02d | Oyunda yön | Bölüm 1, HALF, sağa eğ | Tekne **sağa** (saat yönü) döner | | |
| K1 | Dikey ekran | Oyun sırasında telefonu yan çevir | "Lütfen telefonu dik tutun" uyarısı | | |
| K2 | Güvenli alan | Çentikli/Dynamic Island'lı telefonda bak | Üst ve alt göstergeler kesilmiyor | | |
| K3 | Telgraf | Kolu sürükle ve kademelere dokun | Kol kademeye oturur, zil çalar, ibre gecikmeli gelir | | |
| K3b | Geri yol | Telgrafın sol (ASTERN) tarafına dokun | "Sonraki fazda" mesajı, kol STOP'ta kalır | | |
| K11 | Yakınlaştırma | Oyun sırasında iki parmakla sıkıştır/aç | Kamera yaklaşır/uzaklaşır; dümen ve telgraf etkilenmez | | |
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
| K10 | His | Hassasiyet 1,5 uygun mu? | Not: daha düşük/yüksek tercih | | |

## Geliştirici modu (yalnızca bilgisayarda test için)

`https://ermtmn.github.io/shipmaze/?dev=1` → sensör yoksa **Klavye ile devam et**. ← → dümen (eğim emülasyonu), ↑ ↓ veya 1–5 makine.
Bu mod oyunculara sunulmaz; nihai oynanış yalnızca eğimle yapılır (şartname §5).
