# Sanal oyuncu

Oyunu telefon ekranında, dokunarak oynar ve sorunları yazar. Genel robot, `sanal-oyuncu` becerisindeki `scripts/robot_web.py`'dir; bu klasörde yalnız ShipMaze'e özel oynayış vardır.

    npm run build && npx vite preview --port 4173
    # yeni oyuncu: ilk açılıştan başlar, kariyeri sırayla oynar (gerçek dokunuş)
    python3 robot_web.py "http://localhost:4173/?test=1" --ekran iphone --sure 1200 --oyun tools/sanal-oyuncu/oyun_shipmaze.py
    # bütün bölümler, hızlı kip (dokunuşlar sayfa içinde üretilir)
    HIZLI=1 SEVIYE=1-99 python3 robot_web.py "http://localhost:4173/?dev=1&test=1" --sure 3400 --tohum 1 --oyun tools/sanal-oyuncu/oyun_shipmaze.py

`MAÇ` satırı: bölüm, sonuç, süre, puan. Bu oyuncu ortalama bir insandan acemidir; bölümün geçilebilirliğini `tests/content.test.ts` ayrıca kanıtlar.
