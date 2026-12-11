# Varlık ve lisans envanteri (şartname §16, §26)

| Varlık | Tür | Kaynak | Lisans |
|---|---|---|---|
| Arazi, su, gemi, şamandıra, iskele, ağaç modelleri | Kodla üretilen 3D geometri ve shader | Bu depo (src/ui/scene3d.ts, src/ui/ships3d.ts) | Proje sahibine ait |
| Makine telgrafı, dümen göstergesi, pusula | Kodla üretilen SVG | Bu depo (src/ui/telegraph.ts, src/ui/hud.ts) | Proje sahibine ait |
| Motor, dalga, yağmur, zil, çarpma, alarm sesleri, müzik | WebAudio ile anlık sentez | Bu depo (src/audio/audio.ts) | Proje sahibine ait |
| Three.js 0.170.0 | Kütüphane | npm `three` | MIT |
| Ajv, ajv-formats | Kütüphane | npm | MIT |

Dışarıdan alınmış görsel, model, ses veya yazı tipi yoktur. Yeni bir dış varlık eklendiğinde bu tabloya kaynak ve lisansıyla eklenmelidir.
