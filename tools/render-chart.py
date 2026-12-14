"""Menü haritası karolarını 3× çözünürlükte WebP olarak üretir (D-58).
Kullanım: npx vite --port 5173 & ; python3 tools/render-chart.py  (Playwright gerekir)
Harita, durak yerleri ya da çizim kodu değişirse yeniden çalıştırılmalı (imza uyuşmazsa oyun telefonda çizer)."""
import base64, json, os, sys
from playwright.sync_api import sync_playwright

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'chart')
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173/?test=1&chartgen=1'
os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.goto(URL)
    pg.wait_for_function('window.__chartTile', timeout=60000)
    sig = pg.evaluate('window.__chartSig'); count = pg.evaluate('window.__chartCount')
    total = 0
    for i in range(count):
        data = pg.evaluate(f'window.__chartTile({i})')
        raw = base64.b64decode(data.split(',', 1)[1])
        open(os.path.join(OUT, f't{i}.webp'), 'wb').write(raw)
        total += len(raw)
        print(i, len(raw) // 1024, 'KB', flush=True)
    json.dump({'sig': sig, 'count': count, 'k': 3, 'ext': 'webp'}, open(os.path.join(OUT, 'manifest.json'), 'w'))
    print('toplam', total // 1024, 'KB')
    b.close()
