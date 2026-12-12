"""Adalar Labirenti haritasını üretir (deterministik). Çalıştır: python3 tools/gen_archipelago.py"""
import json, math, random

random.seed(42)
W, H = 900, 1400

def blob(cx, cy, hw, hh, n=22, rough=0.16):
    pts = []
    phase = random.random() * 6.28
    for i in range(n):
        a = i / n * 2 * math.pi
        r = 1 + rough * (math.sin(3 * a + phase) * 0.6 + math.sin(7 * a + phase * 2) * 0.4) + random.uniform(-rough, rough) * 0.5
        pts.append([round(cx + math.cos(a) * hw * r, 1), round(cy + math.sin(a) * hh * r, 1)])
    return pts

def coast(x0, side):
    """Batı (side=-1) veya doğu (side=1) anakara şeridi."""
    pts = []
    for i in range(0, 15):
        y = -60 + i * (H + 120) / 14
        x = x0 + random.uniform(-18, 18)
        pts.append([round(x, 1), round(y, 1)])
    far = -80 if side < 0 else W + 80
    return pts + [[far, H + 60], [far, -60]] if side < 0 else pts + [[far, H + 60], [far, -60]]

areas = [
    {"kind": "land", "points": coast(70, -1)},
    {"kind": "land", "points": coast(W - 70, 1)},
]
# Sıralar: (y, [(x_merkez, yarı_genişlik)], yarı_yükseklik) — boşluklar dönüşümlü
rows = [
    (1150, [(225, 150), (650, 170)], 62),   # boşluk ~ 375-480 (orta)
    (900,  [(160, 95), (585, 235)], 60),    # boşluk ~ 255-350 (sol)
    (650,  [(320, 245), (740, 85)], 60),    # boşluk ~ 565-655 (sağ)
    (400,  [(200, 135), (620, 200)], 58),   # boşluk ~ 335-420 (orta-sol)
]
for y, isl, hh in rows:
    for cx, hw in isl:
        areas.append({"kind": "land", "points": blob(cx, y, hw, hh)})
# Kayalar ve sığlıklar (dar geçitleri daha da zorlaştırır)
for cx, cy, r in [(430, 1010, 7), (300, 742, 6), (600, 530, 6), (470, 260, 8), (520, 300, 5)]:
    areas.append({"kind": "rock", "points": blob(cx, cy, r, r, 9, 0.25)})
for cx, cy, hw, hh, d in [(300, 1030, 40, 22, 0.6), (650, 738, 30, 16, 0.5), (230, 560, 34, 18, 0.7), (360, 190, 46, 24, 0.5)]:
    areas.append({"kind": "shoal", "depth": d, "points": blob(cx, cy, hw, hh, 14, 0.18)})
# Varış limanı: kuzeyde mendirek
areas.append({"kind": "pier", "points": [[300, 120], [420, 120], [420, 132], [300, 132]]})
areas.append({"kind": "pier", "points": [[500, 120], [620, 120], [620, 132], [500, 132]]})

buoys = [
    {"x": 385, "y": 1212, "type": "port"}, {"x": 472, "y": 1212, "type": "starboard"},
    {"x": 255, "y": 962, "type": "port"}, {"x": 348, "y": 962, "type": "starboard"},
    {"x": 562, "y": 712, "type": "port"}, {"x": 658, "y": 712, "type": "starboard"},
    {"x": 333, "y": 460, "type": "port"}, {"x": 424, "y": 460, "type": "starboard"},
    {"x": 430, "y": 990, "type": "isolated_danger"}, {"x": 300, "y": 725, "type": "isolated_danger"}, {"x": 470, "y": 238, "type": "isolated_danger"},
    {"x": 650, "y": 765, "type": "south"}, {"x": 230, "y": 590, "type": "south"},
    {"x": 425, "y": 150, "type": "port"}, {"x": 495, "y": 150, "type": "starboard"},
]
m = {"id": "map_archipelago", "name": {"tr": "Adalar Labirenti", "en": "Island Maze"}, "size": {"w": W, "h": H},
     "waterDepth": 16, "shoreSlope": 0.22, "areas": areas, "buoys": buoys}
json.dump(m, open("src/data/maps/map_archipelago.json", "w"), indent=1)
print("ok", len(areas), "alan")
