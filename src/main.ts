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

function show(html: string, cls = ''): HTMLElement {
  overlay.className = `screen ${cls}`;
  overlay.innerHTML = `<div class="screen-card">${html}</div>`;
  overlay.hidden = false;
  overlay.scrollTop = 0;
  return overlay;
}
function hide() {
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
     <button class="btn" data-act="settings">${t('app.settings')}</button>
     ${DEV ? `<p class="dev-note">${t('app.devmode')}</p>` : ''}
     <p class="muted">v${GAME_VERSION} · ${t('app.disclaimer')}</p>`,
    'home',
  );
  on('play', levelSelect);
  on('settings', () => settingsScreen(homeScreen));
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
        <span class="lv-main"><span class="lv-title">${esc(lv.title.tr)}</span><span class="lv-ship">${esc(ship.displayName.tr)}${open ? '' : ` · ${t('levels.locked')}`}</span></span>
        <span class="lv-meta">${stars(st)}${best !== undefined ? `<small>${best}</small>` : ''}</span>
      </button>`;
    })
    .join('');
  show(`<h2>${t('app.levels')}</h2><div class="level-list">${cards}</div><button class="btn ghost" data-act="home">←</button>`);
  overlay.querySelectorAll<HTMLElement>('[data-level]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock();
      briefing(content.levels.find((l) => l.id === b.dataset.level)!);
    }),
  );
  on('home', homeScreen);
}

function briefing(level: LevelConfig) {
  const ship = shipById(level.shipIds[0]!);
  const w = level.weatherTimeline[0]!;
  const later = level.weatherTimeline.slice(1).map((k) => t(`weather.${k.type}`)).join(' → ');
  const goalText = level.goal.type === 'dock' ? t('brief.goal.dock') : t('brief.goal.reach_zone');
  const current = level.currents.length ? ` · akıntı ${level.currents.map((c) => `${(c.speed / KNOT).toFixed(1)} kn`).join(', ')}` : '';
  const locked = !shipUnlocked(ship);
  show(
    `<p class="muted">${t('app.levels')} ${level.order}</p>
     <h2>${esc(level.title.tr)}</h2>
     <dl class="brief">
       <dt>${t('brief.goal')}</dt><dd>${goalText}</dd>
       <dt>${t('brief.ship')}</dt><dd>${esc(ship.displayName.tr)} · ${ship.dimensions.length} m · su çekimi ${ship.draft} m · en çok ${(ship.movement.maxSpeed / KNOT).toFixed(0)} kn</dd>
       <dt>${t('brief.weather')}</dt><dd>${t(`weather.${w.type}`)} · rüzgâr ${w.windSpeed} m/s${current}${later ? ` · sonra: ${later}` : ''}</dd>
       <dt>${t('brief.target_time')}</dt><dd>${level.timeTarget.parSec} sn (altın ${level.timeTarget.goldSec} sn)</dd>
     </dl>
     ${locked ? `<p class="err">${esc(ship.displayName.tr)}: ${t('levels.locked')}</p>` : `<button class="btn primary" data-act="go">${t('brief.start')}</button>`}
     <button class="btn ghost" data-act="back">←</button>`,
  );
  on('go', () => startLevel(level));
  on('back', levelSelect);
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
