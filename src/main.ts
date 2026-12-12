import { GameAudio } from './audio/audio';
import { GAME_VERSION } from './core/version';
import { KNOT } from './core/math';
import { loadContent } from './data/content';
import { loadSave, writeSave, type KeyValueStore } from './data/save/save';
import type { LevelConfig, SaveGame, ShipConfig } from './data/types';
import { DevKeyboard } from './input/devKeyboard';
import type { Mission } from './rules/mission';
import { scoreMission } from './rules/scoring';
import { GameSession } from './game';
import { initNative } from './services/native';
import { HangarPreview } from './ui/hangar3d';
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
const toast = document.createElement('div');
toast.id = 'toast';
toast.setAttribute('role', 'status');
app.replaceChildren(gameRoot, overlay, toast);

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

const audio = new GameAudio(save.settings.volumes);
const dev = DEV ? new DevKeyboard() : null;
dev?.attach();
let session: GameSession | null = null;
let toastTimer = 0;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const shipById = (id: string) => content.ships.find((s) => s.id === id)!;

function showToast(msg: string) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2200);
}

let hangarPreview: HangarPreview | null = null;

function show(html: string, cls = ''): HTMLElement {
  hangarPreview?.dispose();
  hangarPreview = null;
  overlay.className = `screen ${cls}`;
  overlay.innerHTML = `<div class="screen-card">${html}</div>`;
  overlay.hidden = false;
  overlay.scrollTop = 0;
  return overlay;
}
function hide() {
  hangarPreview?.dispose();
  hangarPreview = null;
  overlay.hidden = true;
  overlay.innerHTML = '';
}
function on(id: string, fn: () => void) {
  overlay.querySelector<HTMLElement>(`[data-act="${id}"]`)?.addEventListener('click', () => {
    audio.unlock();
    fn();
  });
}

const stars = (n: number) => `<span class="stars" aria-label="${n} ${t('result.stars')}">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')}</span>`;

// ---------- Kilitler (şartname §13, §14) ----------

function levelUnlocked(lv: LevelConfig): boolean {
  if (DEV) return true;
  const idx = content.levels.findIndex((l) => l.id === lv.id);
  return idx <= 0 || save.completedLevels.includes(content.levels[idx - 1]!.id);
}

function shipUnlocked(s: ShipConfig): boolean {
  return DEV || save.unlockedShips.includes(s.id) || s.unlockRule.type === 'default';
}

/** Bölüm bitince kilidi açılan gemiler. */
function unlockShipsFor(levelId: string): ShipConfig[] {
  const opened = content.ships.filter((s) => s.unlockRule.type === 'level' && s.unlockRule.levelId === levelId && !save.unlockedShips.includes(s.id));
  if (opened.length) save.unlockedShips = [...save.unlockedShips, ...opened.map((s) => s.id)];
  return opened;
}

// ---------- Ekranlar ----------

function homeScreen() {
  endSession();
  const errors = content.errors.length ? `<p class="err">İçerik hatası: ${content.errors.map(esc).join('<br>')}</p>` : '';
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
     <button class="btn" data-act="hangar">${t('app.hangar')}</button>
     <button class="btn" data-act="settings">${t('app.settings')}</button>
     ${DEV ? `<p class="dev-note">${t('app.devmode')}</p>` : ''}
     <p class="muted">v${GAME_VERSION} · ${t('app.disclaimer')}</p>`,
    'home',
  );
  on('play', levelSelect);
  on('settings', () => settingsScreen(homeScreen));
  on('hangar', () => hangarScreen());
}

/** Gemi açılma koşulu, oyuncunun anlayacağı dille. */
function unlockText(s: ShipConfig): string {
  if (s.unlockRule.type === 'default') return t('hangar.unlock.default');
  if (s.unlockRule.type === 'level') {
    const lv = content.levels.find((l) => l.id === (s.unlockRule as { levelId: string }).levelId);
    return t('hangar.unlock.level', { n: lv?.order ?? '?', title: lv?.title.tr ?? '' });
  }
  return t('hangar.unlock.other');
}

/** Gemi Hangarı (şartname §3/§13): gemiler, özellikleri ve nasıl açıldıkları. Kariyerde gemiyi bölüm belirler. */
function hangarScreen(selectedId?: string) {
  const ships = [...content.ships].sort((a, b) => a.dimensions.length - b.dimensions.length);
  const sel = ships.find((s) => s.id === selectedId) ?? ships[0]!;
  const max = (f: (s: ShipConfig) => number) => Math.max(...ships.map(f));
  const hull = (s: ShipConfig) => s.hpByZone.bow + s.hpByZone.stern + s.hpByZone.port + s.hpByZone.starboard;
  const stopDist = (s: ShipConfig) => (s.movement.maxSpeed * s.movement.maxSpeed) / (2 * s.movement.deceleration);
  const agility = (s: ShipConfig) => s.rudder.rateDegSec * s.rudder.yawGain / Math.sqrt(s.dimensions.length);
  const bar = (label: string, v: number, m: number, text: string) =>
    `<div class="hg-stat"><span>${label}</span><span class="sl-bar"><b style="width:${Math.max(6, Math.round((v / m) * 100))}%"></b></span><small>${text}</small></div>`;
  const open = shipUnlocked(sel);
  const levels = content.levels.filter((l) => l.shipIds.includes(sel.id)).map((l) => `${l.order}. ${esc(l.title.tr)}`).join(' · ');
  const tabs = ships
    .map((s) => `<button class="hg-tab ${s.id === sel.id ? 'on' : ''} ${shipUnlocked(s) ? '' : 'locked'}" data-ship="${esc(s.id)}">${shipUnlocked(s) ? '' : '🔒 '}${esc(s.displayName.tr)}</button>`)
    .join('');
  show(
    `<h2>${t('app.hangar')}</h2>
     <div class="hg-tabs">${tabs}</div>
     <canvas class="hg-view" aria-label="${esc(sel.displayName.tr)}"></canvas>
     <h3 class="hg-name">${esc(sel.displayName.tr)} ${open ? '' : '<span class="hg-lock">🔒</span>'}</h3>
     <p class="muted hg-unlock">${open ? t('hangar.owned') : esc(unlockText(sel))}</p>
     <p class="hg-dims">${sel.dimensions.length} m × ${sel.dimensions.beam} m · ${t('hangar.draft')} ${sel.draft} m · ${t('hangar.max')} ${(sel.movement.maxSpeed / KNOT).toFixed(0)} kn</p>
     <div class="hg-stats">
       ${bar(t('hangar.speed'), sel.movement.maxSpeed, max((s) => s.movement.maxSpeed), `${(sel.movement.maxSpeed / KNOT).toFixed(0)} kn`)}
       ${bar(t('hangar.agility'), agility(sel), max(agility), `${sel.rudder.rateDegSec}°/s`)}
       ${bar(t('hangar.hull'), hull(sel), max(hull), `${hull(sel)} HP`)}
       ${bar(t('hangar.stopping'), stopDist(sel), max(stopDist), `~${Math.round(stopDist(sel))} m`)}
     </div>
     <p class="muted hg-levels">${t('hangar.levels')}: ${levels || '—'}</p>
     <p class="muted hg-note">${t('hangar.note')}</p>
     <button class="btn ghost" data-act="home">←</button>`,
  );
  hangarPreview = new HangarPreview(overlay.querySelector<HTMLCanvasElement>('.hg-view')!);
  hangarPreview.show(sel, !open);
  overlay.querySelectorAll<HTMLElement>('[data-ship]').forEach((b) => b.addEventListener('click', () => hangarScreen(b.dataset.ship)));
  on('home', homeScreen);
}

function settingsScreen(back: () => void) {
  const v = save.settings.volumes;
  const row = (k: keyof typeof v) => `<label class="slider">${t(`settings.${k}`)} <input type="range" data-vol="${k}" min="0" max="1" step="0.05" value="${v[k]}"><span>${Math.round(v[k] * 100)}</span></label>`;
  show(
    `<h2>${t('settings.title')}</h2>
     ${row('music')}${row('sfx')}${row('ambient')}${row('assistant')}
     <label class="toggle"><input type="checkbox" id="vib" ${save.settings.vibration ? 'checked' : ''}> ${t('settings.vibration')}</label>
     <button class="btn primary" data-act="done">${t('settings.done')}</button>`,
    session ? 'dim' : '',
  );
  overlay.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((inp) =>
    inp.addEventListener('input', () => {
      const k = inp.dataset.vol as keyof typeof v;
      v[k] = Number(inp.value);
      inp.nextElementSibling!.textContent = String(Math.round(v[k] * 100));
      audio.unlock();
      audio.setVolumes(v);
    }),
  );
  on('done', () => {
    save.settings.vibration = overlay.querySelector<HTMLInputElement>('#vib')!.checked;
    persist();
    back();
  });
}

function levelSelect() {
  endSession();
  const cards = content.levels
    .map((lv) => {
      const open = levelUnlocked(lv);
      const st = save.stars[lv.id] ?? 0;
      const best = save.bestScores[lv.id];
      const ship = shipById(lv.shipIds[0]!);
      return `<button class="level-card ${save.completedLevels.includes(lv.id) ? 'done' : ''}" data-level="${esc(lv.id)}" ${open ? '' : 'disabled'}>
        <span class="lv-num">${open ? lv.order : '🔒'}</span>
        <span class="lv-main"><span class="lv-title">${esc(lv.title.tr)}</span><span class="lv-ship">${esc(ship.displayName.tr)} · ${t(`weather.${lv.weatherTimeline[0]!.type}`)} · ${lv.timeTarget.parSec} sn${open ? '' : ` · ${t('levels.locked')}`}</span></span>
        <span class="lv-meta">${stars(st)}${best !== undefined ? `<small>${best}</small>` : ''}</span>
      </button>`;
    })
    .join('');
  show(`<h2>${t('app.levels')}</h2><div class="level-list">${cards}</div><button class="btn ghost" data-act="home">←</button>`);
  overlay.querySelectorAll<HTMLElement>('[data-level]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock();
      // D-04: brifing ekranı yok; bölüm seçilince seyir başlar
      const lv = content.levels.find((l) => l.id === b.dataset.level)!;
      const ship = shipById(lv.shipIds[0]!);
      if (!shipUnlocked(ship)) showToast(`${ship.displayName.tr}: ${t('levels.locked')}`);
      else startLevel(lv);
    }),
  );
  on('home', homeScreen);
}

function startLevel(level: LevelConfig) {
  endSession();
  hide();
  const ship = shipById(level.shipIds[0]!);
  const map = content.maps.find((m) => m.id === level.mapId)!;
  try {
    session = new GameSession({
      root: gameRoot,
      level,
      ship,
      map,
      catalog: Object.fromEntries(content.ships.map((s) => [s.id, s])),
      settings: save.settings,
      audio,
      dev,
      onEnd: (m) => resultScreen(m),
      onPause: () => pauseScreen(level),
      onToast: showToast,
    });
  } catch (e) {
    console.error(e);
    show(`<h2>3D</h2><p class="err">${t('app.webgl')}</p><button class="btn" data-act="home">←</button>`);
    on('home', homeScreen);
    return;
  }
  session.start();
  if (DEV || params.get('test') === '1') (window as unknown as { __game: GameSession }).__game = session;
}

function pauseScreen(level: LevelConfig) {
  session?.pause();
  show(
    `<h2>${t('pause.title')}</h2>
     <button class="btn primary" data-act="resume">${t('pause.resume')}</button>
     <button class="btn" data-act="restart">${t('pause.restart')}</button>
     <button class="btn" data-act="settings">${t('pause.settings')}</button>
     <button class="btn ghost" data-act="levels">${t('pause.levels')}</button>`,
    'dim',
  );
  const resume = () => {
    hide();
    session?.resume();
  };
  on('resume', resume);
  on('restart', () => startLevel(level));
  on('settings', () => settingsScreen(() => pauseScreen(level)));
  on('levels', levelSelect);
}

function eventLine(e: Mission['events'][number]): string | null {
  const d = e.details as Record<string, unknown>;
  const at = `${e.timestamp.toFixed(1)} sn`;
  if (e.type === 'collision') return `${at} · ${t('ev.collision')}: ${t(`ev.with.${d.with}`)}, ${t(`zone.${d.zone}`)} (${(Number(d.speed) / KNOT).toFixed(1)} kn)`;
  if (e.type === 'grounding') return `${at} · ${t('ev.grounding')}: derinlik ${d.depth} m < su çekimi ${d.draft} m`;
  if (e.type === 'system_failure') return `${at} · ${t('ev.system_failure')}: ${t(`sys.${d.system}`)}`;
  if (e.type === 'damage' && d.flooding) return `${at} · ${t('ev.damage')}`;
  if (e.type === 'colreg_violation') return `${at} · ${t('ev.colreg')}: ${t(String(d.reason))}`;
  return null;
}

function colregList(m: Mission): string {
  const recs = m.colreg.records.filter((r) => r.closed);
  if (!recs.length) return '';
  const li = recs.map((r) => `<li data-o="${r.outcome}">${r.startT.toFixed(0)} sn · ${esc(t(`enc.${r.type}`))} — <b>${esc(t(`outcome.${r.outcome}`))}</b>: ${esc(t(r.reasonKey ?? ''))} (en yakın ${Math.round(r.minDist)} m)</li>`);
  return `<details class="events colreg" open><summary>COLREG (${recs.length})</summary><ul>${li.join('')}</ul></details>`;
}

function resultScreen(m: Mission) {
  const ok = m.status === 'success';
  const lv = m.level;
  const score = scoreMission(m);
  let opened: ShipConfig[] = [];
  if (ok) {
    if (!save.completedLevels.includes(lv.id)) save.completedLevels = [...save.completedLevels, lv.id];
    save.stars = { ...save.stars, [lv.id]: Math.max(save.stars[lv.id] ?? 0, score.stars) as 0 | 1 | 2 | 3 };
    save.bestScores = { ...save.bestScores, [lv.id]: Math.max(save.bestScores[lv.id] ?? 0, score.total) };
    opened = unlockShipsFor(lv.id);
    persist();
  }
  const idx = content.levels.findIndex((l) => l.id === lv.id);
  const next = content.levels[idx + 1];
  const lines = score.lines
    .map((l) => `<div class="sline"><span class="sl-name">${t(`score.${l.key}`)}<small>${esc(t(`scoreinfo.${l.key}`, l.reason.values))}</small></span><span class="sl-bar"><b style="width:${Math.round(l.ratio * 100)}%"></b></span><span class="sl-pts">${Math.round(l.points)}/${Math.round(l.max)}</span></div>`)
    .join('');
  const evs = m.events.map(eventLine).filter((x): x is string => !!x);
  show(
    `<h2 class="${ok ? 'ok' : 'err'}">${ok ? t('result.success') : t('result.failed')}</h2>
     ${!ok && m.failReason ? `<p>${t(`result.fail.${m.failReason}`)}</p>` : ''}
     <div class="score-head">${stars(score.stars)}<span class="score-total">${score.total}<small>/100</small></span></div>
     ${opened.map((s) => `<p class="unlock">⚓ ${t('result.new_ship')}: <b>${esc(s.displayName.tr)}</b></p>`).join('')}
     <div class="breakdown" aria-label="${t('result.breakdown')}">${lines}</div>
     ${colregList(m)}
     ${evs.length ? `<details class="events"><summary>${t('result.events')} (${evs.length})</summary><ul>${evs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
     ${ok && next ? `<button class="btn primary" data-act="next">${t('result.next')}</button>` : ''}
     <button class="btn ${ok && next ? '' : 'primary'}" data-act="retry">${t('result.retry')}</button>
     <button class="btn ghost" data-act="levels">${t('result.levels')}</button>`,
    'dim',
  );
  on('next', () => startLevel(next!));
  on('retry', () => startLevel(lv));
  on('levels', levelSelect);
}

function endSession() {
  session?.destroy();
  session = null;
}

// Dikey ekran kilidi (destekleyen tarayıcılarda); desteklenmezse CSS uyarısı devrede.
(screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('portrait').catch(() => undefined);

// Android geri tuşu: seyirde duraklat, menüde ana ekrana dön, ana ekranda uygulamadan çık
void initNative(() => {
  if (session && overlay.hidden) pauseScreen(session.mission.level);
  else if (overlay.classList.contains('home')) void import('@capacitor/app').then(({ App }) => App.exitApp());
  else if (session) overlay.querySelector<HTMLElement>('[data-act="resume"]')?.click();
  else homeScreen();
});

homeScreen();
