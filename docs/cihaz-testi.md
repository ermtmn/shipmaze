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
| K3 | Telgraf | Her makine kademesine dokun | Anında tepki, yanlış dokunuş yok | | |
| K4 | Bölüm 1 | Koydan çık | Bitirilebilir, süre ~40–60 sn | | |
| K5 | Bölüm 2 | Kayalık geçidi geç | Kamera tekneyi izler, mini harita doğru | | |
| K6 | Bölüm 3 | Akıntıya karşı limana gir, yanaş | Akıntı hissedilir, D.SLOW ile yanaşılır | | |
| K7 | Duraklatma | Oyun sırasında uygulamadan çık / geri dön | Oyun duraklamış olarak bekler | | |
| K8 | Ekran açık | 1 dk dokunmadan oyna | Ekran kararmıyor (destekleyen tarayıcılarda) | | |
| K9 | Akıcılık | Bölüm 2'de tam yol | Takılma yok; mümkünse FPS gözlemi | | |
| K10 | His | Hassasiyet 1,5 uygun mu? | Not: daha düşük/yüksek tercih | | |

## Geliştirici modu (yalnızca bilgisayarda test için)

`https://ermtmn.github.io/shipmaze/?dev=1` → sensör yoksa **Klavye ile devam et**. ← → dümen (eğim emülasyonu), ↑ ↓ veya 1–5 makine.
Bu mod oyunculara sunulmaz; nihai oynanış yalnızca eğimle yapılır (şartname §5).
