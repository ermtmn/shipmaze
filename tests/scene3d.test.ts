import { describe, expect, it } from 'vitest';
import type { MapConfig } from '../src/data/types';
import { WorldMap } from '../src/world/map';
import { buildHeightField, heightAt, sampleHeight } from '../src/world/terrain';
import { CameraRig, chooseMode, FULL_MIN_SHIP_PX, shipPixels, ZOOM_MAX, ZOOM_MIN } from '../src/ui/camera3d';
import cove from '../src/data/maps/map_cove.json';
import strait from '../src/data/maps/map_strait.json';

const w = new WorldMap(cove as MapConfig);

describe('Yükseklik alanı (3D arazi)', () => {
  it('su altı yükseklik = −fiziksel derinlik (görülen sığlık = oturtan sığlık)', () => {
    for (const [x, y] of [[84, 180], [100, 61], [60, 150], [77, 240]] as const) {
      expect(sampleHeight(w, x, y)).toBeCloseTo(-w.depthAt(x, y), 6);
    }
  });
  it('kara ve kaya su üstünde', () => {
    expect(sampleHeight(w, 5, 150)).toBeGreaterThan(0);
    expect(sampleHeight(w, 78, 120)).toBeGreaterThan(0);
  });
  it('ızgara haritayı pay ile kaplar, örnekleme tutarlı', () => {
    const f = buildHeightField(w, 120);
    expect(f.originX).toBeLessThan(0);
    expect(f.originX + (f.cols - 1) * f.cell).toBeGreaterThan(160);
    expect(heightAt(f, 84, 180)).toBeLessThan(-3);
  });
});

describe('Hibrit 3D kamera', () => {
  const phone = { width: 390, height: 700 };
  it('küçük koy tam görünümde ve gemi okunur', () => {
    const c = chooseMode(160, 280, 8, phone);
    expect(c.mode).toBe('full');
    expect(shipPixels(8, c.distance, phone)).toBeGreaterThanOrEqual(FULL_MIN_SHIP_PX);
  });
  it('büyük harita takip modunda', () => {
    expect(chooseMode((strait as MapConfig).size.w, (strait as MapConfig).size.h, 8, phone).mode).toBe('follow');
  });
  it('büyük gemide kamera uzaklaşır', () => {
    expect(chooseMode(2000, 3000, 70, phone).distance).toBeGreaterThan(chooseMode(2000, 3000, 8, phone).distance);
  });
  it('yakınlaştırma sınırlı', () => {
    const r = new CameraRig();
    r.setZoom(10);
    expect(r.zoom).toBe(ZOOM_MAX);
    r.setZoom(0.01);
    expect(r.zoom).toBe(ZOOM_MIN);
  });
  it('kamera hedefin güneyinde ve yukarıda (kuzey yukarı)', () => {
    const r = new CameraRig();
    r.configure(700, 1100, 8, phone, { x: 300, y: 500 });
    const p = r.position();
    expect(p.y).toBeGreaterThan(0);
    expect(p.z).toBeGreaterThan(500);
    expect(p.x).toBeCloseTo(300, 6);
  });
  it('bölüm başında kamera gemiyi arkadan görür; güneye giden gemide kamera kuzeyde (D-13)', () => {
    const r = new CameraRig();
    r.configure(700, 1100, 8, phone, { x: 300, y: 500 });
    r.faceHeading(180);
    expect(r.yaw).toBe(180);
    expect(r.position().z).toBeLessThan(500);
    const r2 = new CameraRig();
    r.flip();
    expect(r2.yaw).toBe(0); // bir önceki bölümdeki çevirme yeni bölüme taşınmaz
  });
});

describe('Tam görünüm sınırı', () => {
  it('büyük feribot haritası, gemi büyük olsa da takip modunda', () => {
    expect(chooseMode(1400, 2000, 70, { width: 390, height: 844 }).mode).toBe('follow');
  });
});

describe('kamera yakınlaştırma odağı (D-82)', () => {
  it('tam yakınlaştırmada hızlı giderken de odak teknenin yakınında kalır', () => {
    const rig = new CameraRig();
    rig.configure(3000, 3000, 8, { width: 400, height: 860 }, { x: 1000, y: 1000 });
    rig.setZoom(0.3);
    for (let i = 0; i < 600; i++) rig.update({ x: 1000, y: 1000 }, 0, 15, 1 / 60);
    const off = Math.hypot(rig.target.x - 1000, rig.target.y - 1000);
    expect(off).toBeLessThanOrEqual(rig.distance * 0.18 + 0.01);
    rig.setZoom(1);
    for (let i = 0; i < 600; i++) rig.update({ x: 1000, y: 1000 }, 0, 15, 1 / 60);
    expect(Math.hypot(rig.target.x - 1000, rig.target.y - 1000)).toBeGreaterThan(15);
  });
});

