import { GameAudio } from './audio/audio';
import { GAME_VERSION } from './core/version';
import { KNOT } from './core/math';
import { loadContent } from './data/content';
import { CAREER_COUNT, careerLevel, careerList, type CareerMeta } from './data/career';
import { loadSave, writeSave, type KeyValueStore } from './data/save/save';
import type { LevelConfig, SaveGame, ShipConfig } from './data/types';
import { DevKeyboard } from './input/devKeyboard';
import type { Mission } from './rules/mission';
import { scoreMission } from './rules/scoring';
import { GameSession } from './game';
import { initNative } from './services/native';
import { HangarPreview } from './ui/hangar3d';
import { getLanguage, loc, setLanguage, t, type Lang } from './ui/i18n';
import { logoSVG } from './ui/logo';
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
const career: CareerMeta[] = careerList(content);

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
/** Kartsız tam ekran (ana menü). */
function showRaw(html: string, cls: string): HTMLElement {
  hangarPreview?.dispose();
  hangarPreview = null;
  overlay.className = `screen ${cls}`;
  overlay.innerHTML = html;
  overlay.hidden = false;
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


// ---------- İlerleme (D-07: 99 bölüm, sırayla açılır; seçim yok) ----------

const isDone = (m: CareerMeta) => save.completedLevels.includes(m.id);
/** Oynanacak bölüm: tamamlanmamış ilk bölüm; hepsi bittiyse sonuncusu. */
function currentOrder(): number {
  return career.find((m) => !isDone(m))?.order ?? CAREER_COUNT;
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

function applyLanguage(l: Lang) {
  setLanguage(l);
  save.settings.language = l;
  persist();
}

// ---------- Ekranlar ----------

const langToggle = () =>
  `<div class="lang-toggle" role="group" aria-label="${t('menu.language')}">${(['tr', 'en'] as const).map((l) => `<button data-lang="${l}" class="${getLanguage() === l ? 'on' : ''}">${l.toUpperCase()}</button>`).join('')}</div>`;

function bindLang(rerender: () => void) {
  overlay.querySelectorAll<HTMLElement>('[data-lang]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock();
      applyLanguage(b.dataset.lang as Lang);
      rerender();
    }),
  );
}

/** İlk açılış: kaptan adı (sıralama listesinde görünecek, Faz 6). */
function nameScreen(after: () => void) {
  endSession();
  showRaw(
    `<div class="name-screen">
       <div class="menu-top">${langToggle()}</div>
       ${logoSVG('logo logo-big')}
       <h2>${t('menu.name_title')}</h2>
       <p class="muted">${t('menu.name_sub')}</p>
       <input id="cap-name" maxlength="16" autocomplete="nickname" placeholder="${esc(t('menu.name_placeholder'))}" value="${esc(save.playerName)}">
       <button class="btn primary big" data-act="start" disabled>${t('menu.start')}</button>
       <p class="muted small">${t('app.disclaimer')}</p>
     </div>`,
    'menu',
  );
  const inp = overlay.querySelector<HTMLInputElement>('#cap-name')!;
  const btn = overlay.querySelector<HTMLButtonElement>('[data-act="start"]')!;
  const valid = () => inp.value.trim().length >= 2;
  btn.disabled = !valid();
  inp.addEventListener('input', () => (btn.disabled = !valid()));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && valid()) btn.click(); });
  bindLang(() => nameScreen(after));
  on('start', () => {
    save.playerName = inp.value.trim().slice(0, 16);
    persist();
    after();
  });
}

/** Kariyer haritası: 99 durak, kıvrımlı rota, konu bölgeleri. */
function careerMapSVG(cur: number): string {
  const STEP = 74, W = 360, top = 70;
  const H = top + CAREER_COUNT * STEP + 40;
  const pos = (n: number) => ({ x: W / 2 + Math.sin(n * 0.62) * 108 + Math.sin(n * 0.21) * 22, y: H - 50 - (n - 1) * STEP });
  let path = '';
  for (let n = 1; n <= CAREER_COUNT; n++) {
    const p = pos(n);
    if (n === 1) path += `M${p.x.toFixed(1)} ${p.y}`;
    else {
      const q = pos(n - 1);
      path += ` C${q.x.toFixed(1)} ${q.y - STEP * 0.5} ${p.x.toFixed(1)} ${p.y + STEP * 0.5} ${p.x.toFixed(1)} ${p.y}`;
    }
  }
  const curP = pos(cur);
  // konu bölgeleri (müfredat bantları)
  const bands = [[1, 10, '#1f6f8b'], [11, 20, '#1a6280'], [21, 30, '#175775'], [31, 40, '#164e6b'], [41, 50, '#124560'], [51, 70, '#0d2f4a'], [71, 90, '#11384f'], [91, 99, '#3a2f12']] as const;
  const bandSvg = bands
    .map(([a, b, c]) => {
      const y0 = pos(b).y - STEP / 2, y1 = pos(a).y + STEP / 2;
      const theme = career[a - 1]!.themeKey;
      return `<rect x="0" y="${y0}" width="${W}" height="${y1 - y0}" fill="${c}"/>
        <text x="12" y="${y1 - 10}" class="band-label">${esc(t(theme))}</text>
        <line x1="0" x2="${W}" y1="${y1}" y2="${y1}" stroke="#ffffff" stroke-opacity=".08" stroke-dasharray="4 6"/>`;
    })
    .join('');
  // süs: adacıklar
  let isles = '';
  for (let k = 0; k < 40; k++) {
    const y = top + ((k * 173) % (H - top));
    const x = (k * 97) % 2 ? 22 + ((k * 31) % 40) : W - 22 - ((k * 37) % 40);
    isles += `<ellipse cx="${x}" cy="${y}" rx="${14 + (k % 4) * 5}" ry="${8 + (k % 3) * 3}" fill="#c8b27a" opacity=".55"/><ellipse cx="${x}" cy="${y - 2}" rx="${9 + (k % 4) * 4}" ry="${5 + (k % 3) * 2}" fill="#4f7d3d" opacity=".7"/>`;
  }
  let waves = '';
  for (let k = 0; k < 160; k++) {
    const x = 20 + ((k * 89) % (W - 40)), y = top + ((k * 211) % (H - top));
    waves += `<path d="M${x} ${y} q5 -4 10 0 q5 4 10 0" fill="none" stroke="#bfefff" stroke-opacity=".18" stroke-width="1.5"/>`;
  }
  const nodes = career
    .map((m) => {
      const p = pos(m.order);
      const done = isDone(m);
      const st = save.stars[m.id] ?? 0;
      const isCur = m.order === cur;
      const cls = done ? 'done' : isCur ? 'cur' : 'locked';
      const night = m.timeOfDay === 'night' ? '<circle r="5" cx="14" cy="-14" fill="#c9d6ff"/><circle r="4" cx="16" cy="-16" fill="#0d2f4a"/>' : '';
      const starsTxt = done ? `<text y="33" class="node-stars">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</text>` : '';
      return `<g class="node ${cls}" data-level="${esc(m.id)}" data-order="${m.order}" transform="translate(${p.x.toFixed(1)} ${p.y})">
        <circle r="${isCur ? 22 : 18}" class="node-c"/>
        <text y="5" class="node-n">${m.order}</text>${starsTxt}${night}
      </g>`;
    })
    .join('');
  const ship = `<g transform="translate(${curP.x.toFixed(1)} ${curP.y - 40})"><g class="map-ship"><path d="M0 -14 C6 -7 6.5 0 6 10 L-6 10 C-6.5 0 -6 -7 0 -14Z" fill="#fff" stroke="#0d2b3a" stroke-width="1.6"/><rect x="-3" y="-2" width="6" height="5" fill="#1d3f50"/></g></g>
    <g transform="translate(${curP.x.toFixed(1)} ${curP.y + 34})"><rect x="-44" y="-11" width="88" height="20" rx="10" fill="#ffd166"/><text y="4" class="here">${t('menu.you_are_here')}</text></g>`;
  return `<svg class="career-map" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
    ${bandSvg}${waves}${isles}
    <path d="${path}" fill="none" stroke="#0b1d29" stroke-opacity=".55" stroke-width="9" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="#f3e4b8" stroke-width="3" stroke-dasharray="7 8" stroke-linecap="round"/>
    ${nodes}${ship}
  </svg>`;
}

function homeScreen() {
  endSession();
  if (!save.playerName) return nameScreen(homeScreen);
  audio.startMenuMusic();
  const cur = currentOrder();
  const allDone = career.every(isDone);
  const curMeta = career[cur - 1]!;
  const starsTotal = Object.values(save.stars).reduce<number>((a, b) => a + b, 0);
  const musicOn = save.settings.volumes.music > 0.01;
  const errors = content.errors.length ? `<p class="err">${t('app.content_error')}: ${content.errors.map(esc).join('<br>')}</p>` : '';
  const recovered = loaded.recovered ? `<p class="err">${t('app.save_recovered')}</p>` : '';
  showRaw(
    `<div class="menu-screen">
      <header class="menu-top">
        <div class="captain-chip"><span class="cap-hat">⚓</span><span><b>${esc(t('menu.captain', { name: save.playerName }))}</b><small>★ ${t('menu.stars_total', { n: starsTotal })}</small></span></div>
        <div class="menu-top-r">${langToggle()}<button class="icon-btn" data-act="music" aria-label="${t('menu.music')}" aria-pressed="${musicOn}">${musicOn ? '🔊' : '🔇'}</button></div>
      </header>
      ${logoSVG('logo logo-menu')}
      <div class="menu-progress"><b>${t('menu.progress', { n: cur, total: CAREER_COUNT })}</b><span>${esc(allDone ? t('menu.all_done') : t('menu.next', { title: loc(curMeta.title) }))} · ${esc(loc(shipById(curMeta.shipId).displayName))}</span></div>
      ${errors}${recovered}
      <div class="map-scroll">${careerMapSVG(cur)}</div>
      ${DEV ? `<p class="dev-note">${t('app.devmode')}</p>` : ''}
      <nav class="tabbar">
        <button class="tab" data-act="hangar"><span class="tab-ic">🛳</span>${t('menu.hangar')}</button>
        <button class="tab tab-play" data-act="play"><span class="tab-ic">▶</span>${t('menu.play')}</button>
        <button class="tab" data-act="settings"><span class="tab-ic">⚙</span>${t('menu.settings')}</button>
      </nav>
      <p class="menu-foot">v${GAME_VERSION}</p>
    </div>`,
    'menu',
  );
  // haritayı bulunduğun bölüme kaydır
  const sc = overlay.querySelector<HTMLElement>('.map-scroll')!;
  const node = overlay.querySelector<SVGGElement>(`.node[data-order="${cur}"]`);
  requestAnimationFrame(() => {
    if (node) {
      const nr = node.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      sc.scrollTop += nr.top - sr.top - sr.height * 0.55;
    }
  });
  // geliştirici modunda herhangi bir durak, normalde yalnızca sıradaki durak başlatılır
  overlay.querySelectorAll<SVGGElement>('.node').forEach((g) =>
    g.addEventListener('click', () => {
      const n = Number(g.dataset.order);
      if (DEV || n === cur) playLevel(n);
    }),
  );
  bindLang(homeScreen);
  on('music', () => {
    audio.unlock();
    const v = save.settings.volumes;
    v.music = v.music > 0.01 ? 0 : 0.7;
    audio.setVolumes(v);
    persist();
    homeScreen();
  });
  on('play', () => playLevel(cur));
  on('settings', () => settingsScreen(homeScreen));
  on('hangar', () => hangarScreen());
}

/** Gemi açılma koşulu, oyuncunun anlayacağı dille. */
function unlockText(s: ShipConfig): string {
  if (s.unlockRule.type === 'default') return t('hangar.unlock.default');
  if (s.unlockRule.type === 'level') {
    const m = career.find((l) => l.id === (s.unlockRule as { levelId: string }).levelId);
    return t('hangar.unlock.level', { n: m?.order ?? '?', title: m ? loc(m.title) : '' });
  }
  return t('hangar.unlock.other');
}

/** Gemi Hangarı (şartname §3/§13): gemiler, özellikleri ve nasıl açıldıkları. Kariyerde gemiyi bölüm belirler. */
function hangarScreen(selectedId?: string) {
  audio.startMenuMusic();
  const ships = [...content.ships].sort((a, b) => a.dimensions.length - b.dimensions.length);
  const sel = ships.find((s) => s.id === selectedId) ?? ships[0]!;
  const max = (f: (s: ShipConfig) => number) => Math.max(...ships.map(f));
  const hull = (s: ShipConfig) => s.hpByZone.bow + s.hpByZone.stern + s.hpByZone.port + s.hpByZone.starboard;
  const stopDist = (s: ShipConfig) => (s.movement.maxSpeed * s.movement.maxSpeed) / (2 * s.movement.deceleration);
  const agility = (s: ShipConfig) => (s.rudder.rateDegSec * s.rudder.yawGain) / Math.sqrt(s.dimensions.length);
  const bar = (label: string, v: number, m: number, text: string) =>
    `<div class="hg-stat"><span>${label}</span><span class="sl-bar"><b style="width:${Math.max(6, Math.round((v / m) * 100))}%"></b></span><small>${text}</small></div>`;
  const open = shipUnlocked(sel);
  const used = career.filter((l) => l.shipId === sel.id).length;
  const tabs = ships
    .map((s) => `<button class="hg-tab ${s.id === sel.id ? 'on' : ''} ${shipUnlocked(s) ? '' : 'locked'}" data-ship="${esc(s.id)}">${shipUnlocked(s) ? '' : '🔒 '}${esc(loc(s.displayName))}</button>`)
    .join('');
  show(
    `<h2>${t('app.hangar')}</h2>
     <div class="hg-tabs">${tabs}</div>
     <canvas class="hg-view" aria-label="${esc(loc(sel.displayName))}"></canvas>
     <h3 class="hg-name">${esc(loc(sel.displayName))} ${open ? '' : '<span class="hg-lock">🔒</span>'}</h3>
     <p class="muted hg-unlock">${open ? t('hangar.owned') : esc(unlockText(sel))}</p>
     <p class="hg-dims">${sel.dimensions.length} m × ${sel.dimensions.beam} m · ${t('hangar.draft')} ${sel.draft} m · ${t('hangar.max')} ${(sel.movement.maxSpeed / KNOT).toFixed(0)} kn</p>
     <div class="hg-stats">
       ${bar(t('hangar.speed'), sel.movement.maxSpeed, max((s) => s.movement.maxSpeed), `${(sel.movement.maxSpeed / KNOT).toFixed(0)} kn`)}
       ${bar(t('hangar.agility'), agility(sel), max(agility), `${sel.rudder.rateDegSec}°/s`)}
       ${bar(t('hangar.hull'), hull(sel), max(hull), `${hull(sel)} HP`)}
       ${bar(t('hangar.stopping'), stopDist(sel), max(stopDist), `~${Math.round(stopDist(sel))} m`)}
     </div>
     <p class="muted hg-levels">${t('hangar.levels')}: ${t('hangar.levels_count', { n: used })}</p>
     <p class="muted hg-note">${t('hangar.note')}</p>
     <button class="btn ghost" data-act="home">←</button>`,
    'hangar',
  );
  hangarPreview = new HangarPreview(overlay.querySelector<HTMLCanvasElement>('.hg-view')!);
  hangarPreview.show(sel, !open);
  overlay.querySelectorAll<HTMLElement>('[data-ship]').forEach((b) => b.addEventListener('click', () => hangarScreen(b.dataset.ship)));
  on('home', homeScreen);
}

function settingsScreen(back: () => void) {
  const v = save.settings.volumes;
  const row = (k: keyof typeof v) => `<label class="slider">${t(`settings.${k}`)} <input type="range" data-vol="${k}" min="0" max="1" step="0.05" value="${v[k]}"><span>${Math.round(v[k] * 100)}</span></label>`;
  const modes = (['off', 'basic', 'full'] as const).map((m) => `<button data-assist="${m}" class="${save.settings.assistantMode === m ? 'on' : ''}">${t(`settings.assist.${m}`)}</button>`).join('');
  show(
    `<h2>${t('settings.title')}</h2>
     <div class="set-row"><span>${t('settings.language')}</span>${langToggle()}</div>
     <label class="set-name">${t('settings.name')} <input id="set-name" maxlength="16" value="${esc(save.playerName)}"></label>
     <div class="set-row col"><span>${t('settings.assistant_mode')}</span><div class="seg">${modes}</div><small class="muted">${t('settings.assist_help')}</small></div>
     ${row('music')}${row('sfx')}${row('ambient')}${row('assistant')}
     <label class="toggle"><input type="checkbox" id="vib" ${save.settings.vibration ? 'checked' : ''}> ${t('settings.vibration')}</label>
     <button class="btn primary" data-act="done">${t('settings.done')}</button>`,
    session ? 'dim' : '',
  );
  const commit = () => {
    save.settings.vibration = overlay.querySelector<HTMLInputElement>('#vib')!.checked;
    const nm = overlay.querySelector<HTMLInputElement>('#set-name')!.value.trim();
    if (nm.length >= 2) save.playerName = nm.slice(0, 16);
    persist();
  };
  overlay.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((inp) =>
    inp.addEventListener('input', () => {
      const k = inp.dataset.vol as keyof typeof v;
      v[k] = Number(inp.value);
      inp.nextElementSibling!.textContent = String(Math.round(v[k] * 100));
      audio.unlock();
      audio.setVolumes(v);
    }),
  );
  overlay.querySelectorAll<HTMLElement>('[data-assist]').forEach((b) =>
    b.addEventListener('click', () => {
      save.settings.assistantMode = b.dataset.assist as typeof save.settings.assistantMode;
      overlay.querySelectorAll('[data-assist]').forEach((x) => x.classList.toggle('on', x === b));
      if (session) session.setAssistantMode(save.settings.assistantMode);
    }),
  );
  bindLang(() => { commit(); settingsScreen(back); });
  on('done', () => {
    commit();
    back();
  });
}

function playLevel(order: number) {
  audio.unlock();
  const { level } = careerLevel(order, content);
  const ship = shipById(level.shipIds[0]!);
  if (!shipUnlocked(ship)) {
    showToast(t('menu.ship_locked', { ship: loc(ship.displayName) }));
    return;
  }
  startLevel(order);
}

function startLevel(order: number) {
  endSession();
  hide();
  audio.stopMenuMusic();
  const { level, map } = careerLevel(order, content);
  const ship = shipById(level.shipIds[0]!);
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
     <button class="btn ghost" data-act="levels">${t('pause.menu')}</button>`,
    'dim',
  );
  const resume = () => {
    hide();
    session?.resume();
  };
  on('resume', resume);
  on('restart', () => startLevel(level.order));
  on('settings', () => settingsScreen(() => pauseScreen(level)));
  on('levels', homeScreen);
}

function eventLine(e: Mission['events'][number]): string | null {
  const d = e.details as Record<string, unknown>;
  const at = `${e.timestamp.toFixed(1)} ${t('unit.sec')}`;
  if (e.type === 'collision') return `${at} · ${t('ev.collision')}: ${t(`ev.with.${d.with}`)}, ${t(`zone.${d.zone}`)} (${(Number(d.speed) / KNOT).toFixed(1)} kn)`;
  if (e.type === 'grounding') return `${at} · ${t('ev.grounding')}: ${t('ev.grounding_detail', { d: String(d.depth), dr: String(d.draft) })}`;
  if (e.type === 'system_failure') return `${at} · ${t('ev.system_failure')}: ${t(`sys.${d.system}`)}`;
  if (e.type === 'damage' && d.flooding) return `${at} · ${t('ev.damage')}`;
  if (e.type === 'colreg_violation') return `${at} · ${t('ev.colreg')}: ${t(String(d.reason))}`;
  return null;
}

function colregList(m: Mission): string {
  const recs = m.colreg.records.filter((r) => r.closed);
  if (!recs.length) return '';
  const li = recs.map((r) => `<li data-o="${r.outcome}">${r.startT.toFixed(0)} ${t('unit.sec')} · ${esc(t(`enc.${r.type}`))} — <b>${esc(t(`outcome.${r.outcome}`))}</b>: ${esc(t(r.reasonKey ?? ''))} (${t('result.closest', { d: Math.round(r.minDist) })})</li>`);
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
  const next = lv.order < CAREER_COUNT ? lv.order + 1 : null;
  const lines = score.lines
    .map((l) => `<div class="sline"><span class="sl-name">${t(`score.${l.key}`)}<small>${esc(t(`scoreinfo.${l.key}`, l.reason.values))}</small></span><span class="sl-bar"><b style="width:${Math.round(l.ratio * 100)}%"></b></span><span class="sl-pts">${Math.round(l.points)}/${Math.round(l.max)}</span></div>`)
    .join('');
  const evs = m.events.map(eventLine).filter((x): x is string => !!x);
  show(
    `<p class="muted">${t('menu.progress', { n: lv.order, total: CAREER_COUNT })} · ${esc(loc(lv.title))}</p>
     <h2 class="${ok ? 'ok' : 'err'}">${ok ? t('result.success') : t('result.failed')}</h2>
     ${!ok && m.failReason ? `<p>${t(`result.fail.${m.failReason}`)}</p>` : ''}
     <div class="score-head">${stars(score.stars)}<span class="score-total">${score.total}<small>/100</small></span></div>
     ${opened.map((s) => `<p class="unlock">⚓ ${t('result.new_ship')}: <b>${esc(loc(s.displayName))}</b></p>`).join('')}
     <div class="breakdown" aria-label="${t('result.breakdown')}">${lines}</div>
     ${colregList(m)}
     ${evs.length ? `<details class="events"><summary>${t('result.events')} (${evs.length})</summary><ul>${evs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
     ${ok && next ? `<button class="btn primary" data-act="next">${t('result.next')}</button>` : ''}
     <button class="btn ${ok && next ? '' : 'primary'}" data-act="retry">${t('result.retry')}</button>
     <button class="btn ghost" data-act="levels">${t('result.menu')}</button>`,
    'dim',
  );
  on('next', () => playLevel(next!));
  on('retry', () => startLevel(lv.order));
  on('levels', homeScreen);
}

function endSession() {
  session?.destroy();
  session = null;
}

// Dil: kayıttaki tercih; ilk açılışta cihaz dili Türkçe değilse İngilizce
if (!save.playerName && !navigator.language?.toLowerCase().startsWith('tr')) save.settings.language = 'en';
setLanguage(save.settings.language);

// Ses bağlamı ilk dokunuşta açılır (tarayıcı kuralı); menüdeysek şarkı o an başlar
window.addEventListener('pointerdown', () => audio.unlock(), { once: true, capture: true });

// Dikey ekran kilidi (destekleyen tarayıcılarda); desteklenmezse CSS uyarısı devrede.
(screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('portrait').catch(() => undefined);

// Android geri tuşu: seyirde duraklat, menüde ana ekrana dön, ana ekranda uygulamadan çık
void initNative(() => {
  if (session && overlay.hidden) pauseScreen(session.mission.level);
  else if (overlay.classList.contains('menu')) void import('@capacitor/app').then(({ App }) => App.exitApp());
  else if (session) overlay.querySelector<HTMLElement>('[data-act="resume"]')?.click();
  else homeScreen();
});

homeScreen();
