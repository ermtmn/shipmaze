import { GAME_VERSION } from './core/version';
import { KNOT } from './core/math';
import { loadContent } from './data/content';
import { loadSave, writeSave, type KeyValueStore } from './data/save/save';
import type { LevelConfig, SaveGame } from './data/types';
import { DevKeyboard } from './input/devKeyboard';
import { TiltSensor } from './input/sensor';
import { rudderTargetFromTilt, TiltFilter } from './input/tilt';
import type { Mission } from './rules/mission';
import { GameSession } from './game';
import { t } from './ui/i18n';
import './ui/style.css';

const params = new URLSearchParams(location.search);
const DEV = params.get('dev') === '1';

const content = loadContent();
const app = document.getElementById('app')!;
const gameRoot = document.createElement('div');
gameRoot.id = 'game';
const overlay = document.createElement('div');
overlay.id = 'overlay';
app.replaceChildren(gameRoot, overlay);

function safeStorage(): KeyValueStore | null {
  try {
    const s = window.localStorage;
    s.getItem('x');
    return s;
  } catch {
    return null;
  }
}
const store = safeStorage();
const memoryStore = new Map<string, string>();
const kv: KeyValueStore = store ?? { getItem: (k) => memoryStore.get(k) ?? null, setItem: (k, v) => void memoryStore.set(k, v) };
const loaded = loadSave(kv, () => crypto.randomUUID?.() ?? `p-${Date.now()}`);
let save: SaveGame = loaded.save;
function persist() {
  try {
    save = writeSave(kv, save);
  } catch (e) {
    console.error('Kayıt yazılamadı', e);
  }
}

const sensor = new TiltSensor();
const dev = DEV ? new DevKeyboard() : null;
dev?.attach();
let session: GameSession | null = null;
let calibRaf = 0;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function show(html: string, cls = ''): HTMLElement {
  cancelAnimationFrame(calibRaf);
  overlay.className = `screen ${cls}`;
  overlay.innerHTML = `<div class="screen-card">${html}</div>`;
  overlay.hidden = false;
  return overlay;
}
function hide() {
  overlay.hidden = true;
  overlay.innerHTML = '';
}
function on(id: string, fn: () => void) {
  const b = overlay.querySelector<HTMLElement>(`[data-act="${id}"]`);
  b?.addEventListener('click', fn);
}

// ---------- Ekranlar ----------

function homeScreen() {
  endSession();
  const errors = content.errors.length
    ? `<p class="err">İçerik hatası: ${content.errors.map(esc).join('<br>')}</p>`
    : '';
  const recovered = loaded.recovered ? `<p class="err">Bozuk kayıt yedeklendi, yeni kayıt açıldı.</p>` : '';
  show(
    `<h1 class="title"><small>CAPTAIN'S CHALLENGE</small>ShipMaze</h1>
     <svg class="hero-ship" viewBox="0 0 200 150" aria-hidden="true">
       <defs><radialGradient id="hw" cx="50%" cy="30%" r="70%"><stop offset="0" stop-color="#e8fbff" stop-opacity=".55"/><stop offset="1" stop-color="#e8fbff" stop-opacity="0"/></radialGradient></defs>
       <path d="M100 52 L60 150 L140 150 Z" fill="url(#hw)"/>
       <path d="M100 6 C112 20 114 34 114 48 L113 92 L87 92 L86 48 C86 34 88 20 100 6Z" fill="#f7f9fb" stroke="#1d3340" stroke-width="2"/>
       <path d="M100 18 C107 28 108 38 108 46 L108 84 L92 84 L92 46 C92 38 93 28 100 18Z" fill="#cfe3e8"/>
       <rect x="93" y="48" width="14" height="13" rx="2" fill="#26404d"/><rect x="94" y="47" width="12" height="4" fill="#7fd3e6"/>
       <circle cx="88" cy="42" r="2.4" fill="#ef476f"/><circle cx="112" cy="42" r="2.4" fill="#06d6a0"/>
     </svg>
     ${errors}${recovered}
     <button class="btn primary" data-act="play">${t('app.play')}</button>
     <button class="btn" data-act="calib">${t('app.calibrate')}</button>
     ${DEV ? `<p class="dev-note">${t('app.devmode')}</p>` : ''}
     <p class="muted">v${GAME_VERSION} · ${t('app.disclaimer')}</p>`,
    'home',
  );
  on('play', () => void ensureSensor(() => (save.settings.tilt.calibrated ? levelSelect() : calibrationScreen(levelSelect))));
  on('calib', () => void ensureSensor(() => calibrationScreen(homeScreen)));
}

/** Sensörü bir dokunuş içinden başlatır (iOS izin şartı). Başarısızsa sahte başarı göstermez. */
async function ensureSensor(next: () => void) {
  if (sensor.status === 'active') return next();
  show(`<h2>${t('sensor.title')}</h2><p>${t('sensor.requesting')}</p>`);
  const status = await sensor.start();
  if (status === 'active') return next();
  const msg = status === 'denied' ? t('sensor.denied') : status === 'insecure' ? t('sensor.insecure') : t('sensor.unsupported');
  show(
    `<h2>${t('sensor.title')}</h2>
     <p class="err">${msg}</p>
     <button class="btn primary" data-act="retry">${t('sensor.retry')}</button>
     ${DEV ? `<button class="btn" data-act="dev">${t('sensor.dev_continue')}</button>` : ''}
     <button class="btn ghost" data-act="home">←</button>`,
  );
  on('retry', () => void ensureSensor(next));
  on('dev', next);
  on('home', homeScreen);
}

function currentRawTilt(): number {
  return dev && sensor.status !== 'active' ? dev.tilt : sensor.rawTilt;
}

function calibrationScreen(next: () => void) {
  const tilt = save.settings.tilt;
  show(
    `<h2>${t('calib.title')}</h2>
     <p>${t('calib.body')}</p>
     <div class="calib-gauge" aria-hidden="true">
       <span class="rudder-port">${t('hud.port')}</span>
       <div class="rudder-bar"><div class="rudder-center"></div><div class="rudder-actual" id="calib-needle"></div></div>
       <span class="rudder-stbd">${t('hud.stbd')}</span>
     </div>
     <p class="calib-readout" id="calib-readout">—</p>
     <button class="btn primary" data-act="set">${t('calib.set')}</button>
     <p class="muted small">${t('calib.check')}</p>
     <label class="slider">${t('calib.sensitivity')} <input type="range" id="sens" min="0.8" max="2.5" step="0.1" value="${tilt.sensitivity}"><span id="sens-val">${tilt.sensitivity.toFixed(1)}</span></label>
     <button class="btn" data-act="done" ${tilt.calibrated ? '' : 'disabled'}>${t('calib.done')}</button>`,
  );
  const needle = overlay.querySelector<HTMLElement>('#calib-needle')!;
  const readout = overlay.querySelector<HTMLElement>('#calib-readout')!;
  const sens = overlay.querySelector<HTMLInputElement>('#sens')!;
  const sensVal = overlay.querySelector<HTMLElement>('#sens-val')!;
  const done = overlay.querySelector<HTMLButtonElement>('[data-act="done"]')!;
  const filter = new TiltFilter();
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (dev && sensor.status !== 'active') dev.update(dt);
    const f = filter.update(currentRawTilt(), dt);
    const r = rudderTargetFromTilt(f, tilt, 35);
    needle.style.left = `${50 + (r / 35) * 50}%`;
    readout.textContent = `${r === 0 ? '0°' : `${Math.abs(Math.round(r))}° ${r > 0 ? t('hud.stbd') : t('hud.port')}`}  (eğim ${f.toFixed(1)}°)`;
    calibRaf = requestAnimationFrame(loop);
  };
  calibRaf = requestAnimationFrame(loop);
  on('set', () => {
    tilt.neutralDeg = Math.round((filter.value ?? currentRawTilt()) * 10) / 10;
    tilt.calibrated = true;
    done.disabled = false;
    persist();
  });
  sens.addEventListener('input', () => {
    tilt.sensitivity = Number(sens.value);
    sensVal.textContent = tilt.sensitivity.toFixed(1);
  });
  on('done', () => {
    persist();
    next();
  });
}

function levelSelect() {
  endSession();
  const cards = content.levels
    .map((lv) => {
      const done = save.completedLevels.includes(lv.id);
      return `<button class="level-card ${done ? 'done' : ''}" data-level="${esc(lv.id)}">
        <span class="lv-num">${lv.order}</span>
        <span class="lv-title">${esc(lv.title.tr)}</span>
        <span class="lv-meta">${done ? '✓' : ''} ${lv.timeTarget.parSec} sn</span>
      </button>`;
    })
    .join('');
  show(`<h2>${t('app.levels')}</h2><div class="level-list">${cards}</div><button class="btn ghost" data-act="home">←</button>`);
  overlay.querySelectorAll<HTMLElement>('[data-level]').forEach((b) =>
    b.addEventListener('click', () => briefing(content.levels.find((l) => l.id === b.dataset.level)!)),
  );
  on('home', homeScreen);
}

function briefing(level: LevelConfig) {
  const ship = content.ships.find((s) => s.id === level.shipIds[0])!;
  const w = level.weatherTimeline[0]!;
  const goalText = level.goal.type === 'dock' ? t('brief.goal.dock') : t('brief.goal.reach_zone');
  const current = level.currents.length ? ` · akıntı ${level.currents.map((c) => `${(c.speed / KNOT).toFixed(1)} kn`).join(', ')}` : '';
  show(
    `<p class="muted">${t('app.levels')} ${level.order}</p>
     <h2>${esc(level.title.tr)}</h2>
     <dl class="brief">
       <dt>${t('brief.goal')}</dt><dd>${goalText}</dd>
       <dt>${t('brief.ship')}</dt><dd>${esc(ship.displayName.tr)} · ${ship.dimensions.length} m · su çekimi ${ship.draft} m</dd>
       <dt>${t('brief.weather')}</dt><dd>${t(`weather.${w.type}`)} · rüzgâr ${w.windSpeed} m/s${current}</dd>
       <dt>${t('brief.target_time')}</dt><dd>${level.timeTarget.parSec} sn (altın ${level.timeTarget.goldSec} sn)</dd>
     </dl>
     <button class="btn primary" data-act="go">${t('brief.start')}</button>
     <button class="btn ghost" data-act="back">←</button>`,
  );
  on('go', () => startLevel(level));
  on('back', levelSelect);
}

function startLevel(level: LevelConfig) {
  endSession();
  hide();
  const ship = content.ships.find((s) => s.id === level.shipIds[0])!;
  const map = content.maps.find((m) => m.id === level.mapId)!;
  session = new GameSession({
    root: gameRoot,
    level,
    ship,
    map,
    settings: save.settings,
    sensor,
    dev,
    onEnd: (m) => resultScreen(m),
    onPause: () => pauseScreen(level),
  });
  session.start();
}

function pauseScreen(level: LevelConfig) {
  session?.pause();
  show(
    `<h2>${t('pause.title')}</h2>
     <button class="btn primary" data-act="resume">${t('pause.resume')}</button>
     <button class="btn" data-act="restart">${t('pause.restart')}</button>
     <button class="btn" data-act="calib">${t('pause.calibrate')}</button>
     <button class="btn ghost" data-act="levels">${t('pause.levels')}</button>`,
    'dim',
  );
  on('resume', () => {
    hide();
    session?.resume();
  });
  on('restart', () => startLevel(level));
  on('calib', () =>
    calibrationScreen(() => {
      hide();
      session?.resume();
    }),
  );
  on('levels', levelSelect);
}

function resultScreen(m: Mission) {
  const ok = m.status === 'success';
  const lv = m.level;
  if (ok && !save.completedLevels.includes(lv.id)) {
    save.completedLevels = [...save.completedLevels, lv.id];
    persist();
  }
  const idx = content.levels.findIndex((l) => l.id === lv.id);
  const next = content.levels[idx + 1];
  const hullPct = Math.round(
    (100 * (Object.values(m.state.hp) as number[]).reduce((a, b) => a + b, 0)) /
      (Object.values(m.ship.hpByZone) as number[]).reduce((a, b) => a + b, 0),
  );
  const timeClass = ok && m.time <= lv.timeTarget.goldSec ? 'gold' : ok && m.time <= lv.timeTarget.parSec ? 'ok' : '';
  show(
    `<h2 class="${ok ? 'ok' : 'err'}">${ok ? t('result.success') : t('result.failed')}</h2>
     ${!ok && m.failReason ? `<p>${t(`result.fail.${m.failReason}`)}</p>` : ''}
     <dl class="brief">
       <dt>${t('result.time')}</dt><dd class="${timeClass}">${m.time.toFixed(1)} sn</dd>
       <dt>${t('result.par')}</dt><dd>${lv.timeTarget.parSec} sn · ${t('result.gold')} ${lv.timeTarget.goldSec} sn</dd>
       <dt>${t('result.collisions')}</dt><dd>${m.collisions}</dd>
       <dt>${t('result.hull')}</dt><dd>%${hullPct}</dd>
     </dl>
     <p class="muted small">Puan ve yıldızlar Faz 2'de eklenecek.</p>
     ${ok && next ? `<button class="btn primary" data-act="next">${t('result.next')}</button>` : ''}
     <button class="btn ${ok && next ? '' : 'primary'}" data-act="retry">${t('result.retry')}</button>
     <button class="btn ghost" data-act="levels">${t('result.levels')}</button>`,
    'dim',
  );
  on('next', () => briefing(next!));
  on('retry', () => startLevel(lv));
  on('levels', levelSelect);
}

function endSession() {
  session?.destroy();
  session = null;
}

// Dikey ekran kilidi (destekleyen tarayıcılarda); desteklenmezse CSS uyarısı devrede.
(screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('portrait').catch(() => undefined);

homeScreen();
