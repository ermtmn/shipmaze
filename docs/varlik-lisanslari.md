# Varlık ve lisans envanteri (şartname §16, §26)

| Varlık | Tür | Kaynak | Lisans |
|---|---|---|---|
| Arazi, su, gemi, şamandıra, iskele, ağaç modelleri | Kodla üretilen 3D geometri ve shader | Bu depo (src/ui/scene3d.ts, src/ui/ships3d.ts) | Proje sahibine ait |
| Makine telgrafı, dümen göstergesi, pusula | Kodla üretilen SVG | Bu depo (src/ui/telegraph.ts, src/ui/hud.ts) | Proje sahibine ait |
| Motor, dalga, yağmur, zil, çarpma, alarm sesleri, müzik | WebAudio ile anlık sentez | Bu depo (src/audio/audio.ts) | Proje sahibine ait |
| Oyuncu tekneleri (10 model), gövde/malzeme sistemi | Kodla üretilen 3D geometri; Catch & Capital 3D çekirdeğinden (Geo, triplanar malzeme) uyarlama | Bu depo (src/ui/yachts3d.ts, src/ui/pbr.ts); kaynak: Catch & Capital v0.55 (src/ui/g3d.js) | Azaleasan'a ait (her iki oyun da Azaleasan'ın) |
| PBR dokular: boya, metal, tik güverte, deri, kumaş, ahşap (renk/normal/pürüz, 512 px JPEG) | Sıfırdan üretilmiş döşenebilir doku | public/tex; kaynak: Catch & Capital v0.55, tools/texgen/gen.py | Azaleasan'a ait |
| Three.js 0.170.0 | Kütüphane | npm `three` | MIT |
| Ajv, ajv-formats | Kütüphane | npm | MIT |

Dışarıdan (Azaleasan dışından) alınmış görsel, model, ses veya yazı tipi yoktur. Yeni bir dış varlık eklendiğinde bu tabloya kaynak ve lisansıyla eklenmelidir.
