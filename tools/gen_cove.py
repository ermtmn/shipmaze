"""Bölüm 1 "Koydan Çıkış" haritasını üretir (deterministik). Çalıştır: python3 tools/gen_cove.py
Kıvrımlı, kayalık bir koy çıkışı: kanal kenarlarında sırayla kayalar (slalom), iki sığlık,
kardinal ve iskele/sancak şamandıraları, güneyde iskele. Karşıdan bir balıkçı teknesi girer."""
import json, math, random

random.seed(7)
W, H = 320, 720
cx = lambda y: 160 + 48 * math.sin(y / 115 + 0.6)
hw = lambda y: 58 + 10 * math.sin(y / 70)

def octa(x, y, r, n=8):
    return [[round(x + math.cos(i / n * 6.283) * r * random.uniform(0.8, 1.15), 1), round(y + math.sin(i / n * 6.283) * r * random.uniform(0.8, 1.15), 1)] for i in range(n)]

def shore(side):
    pts = [[round(cx(y) + side * hw(y) + random.uniform(-4, 4), 1), y] for y in range(-40, H + 41, 20)]
    far = -60 if side < 0 else W + 60
    return pts + [[far, H + 40], [far, -40]]

areas = [{"kind": "land", "points": shore(-1)}, {"kind": "land", "points": shore(1)}]
# güneyde iskele (başlangıç noktasının batısında)
py = 660
areas.append({"kind": "pier", "points": [[round(cx(py) - 30), py - 34], [round(cx(py) - 25), py - 34], [round(cx(py) - 25), py + 40], [round(cx(py) - 30), py + 40]]})
# slalom kayaları: kanal kenarında, dönüşümlü taraf; ortada geçiş bırakır
buoys = []
for i, y in enumerate([560, 470, 385, 300, 215, 140]):
    side = -1 if i % 2 == 0 else 1
    x = cx(y) + side * hw(y) * 0.42
    areas.append({"kind": "rock", "points": octa(x, y, 9)})
    buoys.append({"x": round(cx(y) + side * hw(y) * 0.26), "y": y + 14, "type": "east" if side < 0 else "west"})
# sığlıklar
areas.append({"kind": "shoal", "depth": 0.5, "points": octa(cx(425) + hw(425) * 0.55, 425, 14, 9)})
areas.append({"kind": "shoal", "depth": 0.6, "points": octa(cx(255) - hw(255) * 0.55, 255, 13, 9)})
# koy ağzı: kuzeye çıkarken kırmızı solda, yeşil sağda
for y in (70,):
    buoys.append({"x": round(cx(y) - hw(y) * 0.6), "y": y, "type": "port"})
    buoys.append({"x": round(cx(y) + hw(y) * 0.6), "y": y, "type": "starboard"})
import os
old_props = json.load(open("src/data/maps/map_cove_exit.json")).get("props", []) if os.path.exists("src/data/maps/map_cove_exit.json") else []
m = {"id": "map_cove_exit", "name": {"tr": "Kayalık Koy", "en": "Rocky Cove"}, "size": {"w": W, "h": H}, "waterDepth": 6, "shoreSlope": 0.4, "areas": areas, "buoys": buoys, "props": old_props}
json.dump(m, open("src/data/maps/map_cove_exit.json", "w"), ensure_ascii=False, indent=2)

lv = json.load(open("src/data/levels/proto_001.json"))
lv["mapId"] = "map_cove_exit"
lv["spawn"] = {"x": round(cx(650) + 8), "y": 650, "headingDeg": 0, "engineOrder": "stop"}
lv["goal"] = {"type": "reach_zone", "zone": {"x": round(cx(28)), "y": 28, "radius": 18}}
lv["timeTarget"] = {"parSec": 125, "goldSec": 95, "failAfterSec": None}
# karşıdan gelen balıkçı: kendi sancağında (batı şeridi) güneye iner
route = [[round(cx(y) - hw(y) * 0.08), y] for y in range(40, 600, 28)]
lv["traffic"] = [{"id": "fisher_in", "shipId": "fishing", "route": route, "speed": 2.4, "loop": False, "startDelaySec": 8}]
lv["trafficScenario"] = "head_on"
lv["scoringProfile"] = {"includesColreg": True}
lv["tutorialHints"] = [
    {"atSec": 0, "textKey": "hint.engine_lever"},
    {"atSec": 7, "textKey": "hint.helm"},
    {"atSec": 20, "textKey": "hint.first_boat"},
    {"atSec": 28, "textKey": "hint.wreck"},
    {"atSec": 36, "textKey": "hint.avoid_rock"},
    {"atSec": 60, "textKey": "hint.astern"},
]
json.dump(lv, open("src/data/levels/proto_001.json", "w"), ensure_ascii=False, indent=2)
