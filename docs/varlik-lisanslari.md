# Varlık ve lisans envanteri (şartname §16, §26)

| Varlık | Tür | Kaynak | Lisans |
|---|---|---|---|
| Arazi, su, gemi, şamandıra, iskele, ağaç modelleri | Kodla üretilen 3D geometri ve shader | Bu depo (src/ui/scene3d.ts, src/ui/ships3d.ts) | Proje sahibine ait |
| Makine telgrafı, dümen göstergesi, pusula | Kodla üretilen SVG | Bu depo (src/ui/telegraph.ts, src/ui/hud.ts) | Proje sahibine ait |
| Dalga, yağmur, zil, çarpma, alarm sesleri, müzik (menü teması özgün, D-49) | WebAudio ile anlık sentez | Bu depo (src/audio/audio.ts) | Proje sahibine ait |
| Oyuncu tekneleri (10 model), gövde/malzeme sistemi | Kodla üretilen 3D geometri; Catch & Capital 3D çekirdeğinden (Geo, triplanar malzeme) uyarlama | Bu depo (src/ui/yachts3d.ts, src/ui/pbr.ts); kaynak: Catch & Capital v0.55 (src/ui/g3d.js) | Azaleasan'a ait (her iki oyun da Azaleasan'ın) |
| PBR dokular: boya, metal, tik güverte, deri, kumaş, ahşap (renk/normal/pürüz, 512 px JPEG) | Sıfırdan üretilmiş döşenebilir doku | public/tex; kaynak: Catch & Capital v0.55, tools/texgen/gen.py | Azaleasan'a ait |
| Dümendeki kaptan: baş, saç, bıyık (Universal Base Characters) ve kıyafet (Modular Character Outfits – Fantasy, Male Peasant) | 3D model (GLB, dokular küçültülüp griye çevrilmiş) | Quaternius — https://quaternius.com; public/models/captain; Catch & Capital'daki kopyadan alındı | CC0 1.0 (atıf gerekmez) |
| Doğa modelleri: 2 yapraklı ağaç, 3 çam, çiçekli çalı, 3 kaya, 2 çim, eğrelti (Stylized Nature MegaKit, Standard) | 3D model (GLB; dokular 256–512 px, normal haritaları atılmış, köşe verisi nicemlenmiş) | Quaternius — https://quaternius.com; public/models/nature; ürün sahibinin indirdiği paketten | CC0 1.0 (atıf gerekmez) |
| Logo, uygulama simgesi ve açılış görseli (Kaptan arması, D-54) | SVG kodla çizildi, PNG'ye çevrildi | src/ui/logo.ts, resources/ | Azaleasan'a ait |
| Motor sesi döngüleri (D-81): dıştan takma rölanti/seyir, dizel rölanti/seyir | Ses kaydı (kesilip döngü yapıldı, mono mp3) | Freesound — kyles: 454201, 637744, 451400; Bansemer: 35499 (https://freesound.org/s/&lt;id&gt;/); public/audio; araç: tools/audio/make-engine-loops.py | CC0 1.0 (atıf gerekmez) |
| Three.js 0.170.0 | Kütüphane | npm `three` | MIT |
| Ajv, ajv-formats | Kütüphane | npm | MIT |

Azaleasan dışından alınan varlıklar Quaternius kaptan ve doğa modelleri, Poly Haven dokuları ve Freesound motor kayıtlarıdır (hepsi CC0). Yeni bir dış varlık eklendiğinde bu tabloya kaynak ve lisansıyla eklenmelidir.

## Harita zemin dokuları (D-59; D-84'ten beri menü haritasında kullanılmıyor, yalnız depoda duruyor)

- Kaynak: Poly Haven — https://polyhaven.com (aerial_beach_01, leafy_grass, grass_ground, aerial_ground_rock)
- Lisans: CC0 1.0 (kamu malı; ticari kullanım serbest, atıf gerekmez)
- Konum: `tools/tex/` (yalnız `tools/render-chart.py` ile karo üretiminde kullanılır; sonuç `public/chart/`)
