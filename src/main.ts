import { GameAudio } from './audio/audio';
import { GAME_VERSION } from './core/version';
import { KNOT } from './core/math';
import { loadContent } from './data/content';
import { CAREER_COUNT, careerLevel, careerList, reconcileShips, type CareerMeta } from './data/career';
import { loadSave, writeSave, type KeyValueStore } from './data/save/save';
import type { LevelConfig, MapConfig, SaveGame, ShipConfig } from './data/types';
import { BOAT_UNLOCK_ORDER, buildCustom } from './world/levelgen';
import { DevKeyboard } from './input/devKeyboard';
import type { Mission } from './rules/mission';
import { scoreMission } from './rules/scoring';
import { GameSession } from './game';
import { deviceSummary, initNative, openMail, requestStoreReview, SUPPORT_EMAIL } from './services/native';
import { HangarPreview } from './ui/hangar3d';
import { getLanguage, loc, setLanguage, t, type Lang } from './ui/i18n';
import { careerChartTile, TILE_H } from './ui/careerChart';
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
  return s.role === 'player' && (DEV || save.unlockedShips.includes(s.id) || s.unlockRule.type === 'default');
}

/**
 * Tamamlanmış bölümlere göre açılması gereken oyuncu teknelerini ekler (D-16). Eski kayıtlar (eski gemi
 * listesi) da tamamladıkları bölümlere göre yeni teknelere kavuşur; kayıt yapısı değişmez.
 */
function reconcileUnlockedShips(): void {
  save.unlockedShips = reconcileShips(content.ships, save.completedLevels, save.unlockedShips);
}

/** Bölüm bitince kilidi açılan gemiler. */
function unlockShipsFor(levelId: string): ShipConfig[] {
  const opened = content.ships.filter((s) => s.role === 'player' && s.unlockRule.type === 'level' && s.unlockRule.levelId === levelId && !save.unlockedShips.includes(s.id));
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

/** Kariyer haritası geometrisi: 99 durak, aşağıdan yukarı kıvrımlı rota. */
const MAP_W = 360, MAP_STEP = 74, MAP_H = 70 + CAREER_COUNT * MAP_STEP + 40;
const mapPos = (n: number) => ({ x: MAP_W / 2 + Math.sin(n * 0.62) * 108 + Math.sin(n * 0.21) * 22, y: MAP_H - 50 - (n - 1) * MAP_STEP });
const BANDS = [[1, 10], [11, 20], [21, 30], [31, 40], [41, 50], [51, 70], [71, 90], [91, 99]] as const;

function mapPathSamples(): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let n = 2; n <= CAREER_COUNT; n++) {
    const q = mapPos(n - 1), p = mapPos(n);
    const c1 = { x: q.x, y: q.y - MAP_STEP * 0.5 }, c2 = { x: p.x, y: p.y + MAP_STEP * 0.5 };
    for (let k = 0; k < 12; k++) {
      const t = k / 12, u = 1 - t;
      pts.push({
        x: u * u * u * q.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p.x,
        y: u * u * u * q.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p.y,
      });
    }
  }
  // rotanın başı ve sonu harita kenarına uzanır
  const first = mapPos(1), last = mapPos(CAREER_COUNT);
  for (let y = first.y; y < MAP_H + 40; y += 8) pts.push({ x: first.x, y });
  for (let y = last.y; y > -40; y -= 8) pts.push({ x: last.x, y });
  return pts;
}

/**
 * Haritanın oyun görünümlü zemini: ekran çözünürlüğünde karolar (D-20). Önce görünen karo çizilir,
 * diğerleri sırayla (görünene yakın olan önce) arka arkaya; çizilen karolar önbellekte kalır.
 */
function mountCareerChart(stack: HTMLElement, scroller: HTMLElement): void {
  const nodes = Array.from({ length: CAREER_COUNT }, (_, i) => mapPos(i + 1));
  const bandOf = (y: number) => {
    const n = Math.round((MAP_H - 50 - y) / MAP_STEP) + 1;
    return n >= 51 && n <= 70 ? 'night' : n >= 71 && n <= 90 ? 'storm' : n >= 91 ? 'gold' : 'day';
  };
  const path = mapPathSamples();
  const box = document.createElement('div');
  box.className = 'career-chart';
  stack.prepend(box);
  const count = Math.ceil(MAP_H / TILE_H);
  const scale = (stack.clientWidth * (window.devicePixelRatio || 1)) / MAP_W;
  const slots: HTMLDivElement[] = [];
  for (let i = 0; i < count; i++) {
    const s = document.createElement('div');
    s.className = 'chart-tile';
    const y0 = i * TILE_H, th = Math.min(MAP_H, y0 + TILE_H) - y0;
    s.style.top = `${(y0 / MAP_H) * 100}%`;
    s.style.height = `${(th / MAP_H) * 100}%`;
    box.append(s);
    slots.push(s);
  }
  const done = new Set<number>();
  const draw = (i: number) => {
    if (done.has(i) || !stack.isConnected) return;
    done.add(i);
    slots[i]!.append(careerChartTile(MAP_W, MAP_H, path, nodes, bandOf, i, scale));
  };
  const visibleIdx = () => {
    const mid = ((scroller.scrollTop + scroller.clientHeight / 2) / Math.max(1, stack.clientHeight)) * MAP_H;
    return Math.min(count - 1, Math.max(0, Math.floor(mid / TILE_H)));
  };
  const step = () => {
    if (!stack.isConnected) return;
    const v = visibleIdx();
    const next = [v, v - 1, v + 1, ...Array.from({ length: count }, (_, i) => i).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))].find((i) => i >= 0 && i < count && !done.has(i));
    if (next === undefined) return;
    draw(next);
    setTimeout(step, 16);
  };
  scroller.addEventListener('scroll', () => { const v = visibleIdx(); if (!done.has(v)) draw(v); }, { passive: true });
  setTimeout(step, 30);
}

/** Kariyer haritası: durakların, rotanın ve konu etiketlerinin katmanı (zemin tuval ayrı). */
function careerMapSVG(cur: number): string {
  const W = MAP_W, H = MAP_H, STEP = MAP_STEP, pos = mapPos;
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
  const labels = BANDS.map(([a]) => {
    const y = pos(a).y + STEP / 2 - 8;
    const txt = esc(t(career[a - 1]!.themeKey));
    return `<g transform="translate(10 ${y})"><rect x="0" y="-15" width="${Math.min(W - 20, txt.length * 7.2 + 18)}" height="22" rx="11" fill="#08202e" fill-opacity=".78" stroke="#c9a24a" stroke-opacity=".6"/><text x="9" y="1" class="band-label">${txt}</text></g>`;
  }).join('');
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
        <circle r="${isCur ? 24 : 19}" class="node-halo"/>
        <circle r="${isCur ? 22 : 17}" class="node-c"/>
        <text y="5" class="node-n">${m.order}</text>${starsTxt}${night}
      </g>`;
    })
    .join('');
  const ship = `<g transform="translate(${curP.x.toFixed(1)} ${curP.y - 40})"><g class="map-ship"><path d="M0 -14 C6 -7 6.5 0 6 10 L-6 10 C-6.5 0 -6 -7 0 -14Z" fill="#fff" stroke="#0d2b3a" stroke-width="1.6"/><rect x="-3" y="-2" width="6" height="5" fill="#1d3f50"/></g></g>
    <g transform="translate(${curP.x.toFixed(1)} ${curP.y + 36})"><rect x="-44" y="-11" width="88" height="20" rx="10" fill="#ffd166"/><text y="4" class="here">${t('menu.you_are_here')}</text></g>`;
  return `<svg class="career-map" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
    <path d="${path}" fill="none" stroke="#06202d" stroke-opacity=".5" stroke-width="8" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="#fff3cf" stroke-width="2.6" stroke-dasharray="7 8" stroke-linecap="round"/>
    ${labels}${nodes}${ship}
  </svg>`;
}

/** Sonsuz Deniz ve Günlük Görev ne işe yarar (D-24). */
function modesInfo() {
  const modal = document.createElement('div');
  modal.className = 'rate-modal';
  modal.innerHTML = `<div class="rate-card modes-card">
      <h3>${t('modes.title')}</h3>
      <p><b>🌊 ${t('menu.endless')}</b><br>${t('modes.endless')}</p>
      <p><b>📅 ${t('menu.daily')}</b><br>${t('modes.daily')}</p>
      <p class="muted small">${t('modes.career')}</p>
      <button class="btn primary" data-x="ok">${t('modes.ok')}</button>
    </div>`;
  overlay.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('[data-x="ok"]')!.addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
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
        <div class="menu-top-r">${langToggle()}<button class="icon-btn" data-act="feedback" aria-label="${t('fb.title')}">✉️</button><button class="icon-btn" data-act="music" aria-label="${t('menu.music')}" aria-pressed="${musicOn}">${musicOn ? '🔊' : '🔇'}</button></div>
      </header>
      <div class="menu-head">
        <div class="menu-brand">
          ${logoSVG('logo logo-menu')}
          <div class="menu-progress"><b>${t('menu.progress', { n: cur, total: CAREER_COUNT })}</b><span>${esc(allDone ? t('menu.all_done') : t('menu.next', { title: loc(curMeta.title) }))} · ${esc(loc(shipById(curMeta.shipId).displayName))}</span></div>
        </div>
        <div class="mode-col">
          <button class="mode-chip" data-act="endless"><span>🌊</span><b>${t('menu.endless')}</b><i>${t('menu.endless_desc')}</i><small>${t('menu.endless_best', { n: save.endless.bestStreak })}</small></button>
          <button class="mode-chip" data-act="daily"><span>📅</span><b>${t('menu.daily')}</b><i>${t('menu.daily_desc')}</i><small>${save.daily.date === todayStr() ? `${stars(save.daily.stars)} ${save.daily.best}` : t('menu.daily_new')}</small></button>
          <button class="mode-info" data-act="modes-info" aria-label="${t('modes.title')}">ⓘ ${t('modes.what')}</button>
        </div>
      </div>
      ${errors}${recovered}
      <div class="map-scroll"><div class="map-stack">${careerMapSVG(cur)}</div></div>
      ${DEV ? `<p class="dev-note">${t('app.devmode')}</p>` : ''}
      <nav class="tabbar">
        <button class="tab" data-act="hangar" aria-label="${t('menu.hangar')}" title="${t('menu.hangar')}"><span class="tab-ic">🚤</span></button>
        <button class="tab tab-play" data-act="play" aria-label="${t('menu.play')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg><span class="tab-play-lbl">${t('menu.play')}</span></button>
        <button class="tab" data-act="settings" aria-label="${t('menu.settings')}" title="${t('menu.settings')}"><span class="tab-ic">⚙️</span></button>
      </nav>
      <p class="menu-foot">@azaleasan · v${GAME_VERSION}</p>
    </div>`,
    'menu',
  );
  // haritayı bulunduğun bölüme kaydır
  const sc = overlay.querySelector<HTMLElement>('.map-scroll')!;
  // zemin karoları: menü önce görünsün, görünen karo hemen ardından, diğerleri sırayla dolsun
  const stack = overlay.querySelector<HTMLElement>('.map-stack')!;
  const node = overlay.querySelector<SVGGElement>(`.node[data-order="${cur}"]`);
  requestAnimationFrame(() => {
    if (node) {
      const nr = node.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      sc.scrollTop += nr.top - sr.top - sr.height * 0.55;
    }
    mountCareerChart(stack, sc);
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
  on('endless', () => { audio.unlock(); startEndless(1, 0); });
  on('modes-info', modesInfo);
  on('daily', () => { audio.unlock(); startDaily(); });
  on('settings', () => settingsScreen(homeScreen));
  on('hangar', () => hangarScreen());
  on('feedback', () => feedbackScreen(homeScreen));
}

/** Geri bildirim: oyuncunun e-posta uygulamasını hazır konu ve teknik bilgiyle açar (support@azaleasan.com). */
function feedbackScreen(back: () => void, preset?: 'bug' | 'idea' | 'other') {
  audio.startMenuMusic();
  const cats = (['bug', 'idea', 'other'] as const).map((c) => `<button class="btn ${c === preset ? 'primary' : ''}" data-fb="${c}">${t(`fb.cat.${c}`)}</button>`).join('');
  show(
    `<h2>${t('fb.title')}</h2>
     <p>${t('fb.intro')}</p>
     <div class="fb-cats">${cats}</div>
     <p class="muted small">${t('fb.fallback')} <b class="fb-mail">${SUPPORT_EMAIL}</b> <button class="link-btn" data-act="copy">${t('fb.copy')}</button></p>
     <button class="btn ghost" data-act="back">←</button>`,
    session ? 'dim' : '',
  );
  overlay.querySelectorAll<HTMLElement>('[data-fb]').forEach((b) =>
    b.addEventListener('click', async () => {
      const cat = b.dataset.fb as 'bug' | 'idea' | 'other';
      const dev = await deviceSummary();
      const body = `${t('fb.body_hint')}\n\n\n\n---\n${t('fb.meta')}\n${t('menu.captain', { name: save.playerName })}\nShipMaze v${GAME_VERSION}\n${t('menu.progress', { n: currentOrder(), total: CAREER_COUNT })}\n${getLanguage().toUpperCase()} · ${dev}`;
      await openMail(`[ShipMaze] ${t(`fb.cat.${cat}`)} · v${GAME_VERSION}`, body);
      showToast(t('fb.opened'));
    }),
  );
  on('copy', () => {
    void navigator.clipboard?.writeText(SUPPORT_EMAIL).then(() => showToast(t('fb.copied')), () => undefined);
  });
  on('back', back);
}

/**
 * Tek seferlik puanlama isteği (ilk bölüm bitince). Ödül verilmez — App Store ve Google Play,
 * puan karşılığı ödülü yasaklar. "Beğendim" mağazanın kendi penceresini açar; "Pek değil" geri bildirime gider.
 */
function maybeAskRating() {
  if (save.prompts.rateShown || !save.completedLevels.length) return;
  save.prompts = { rateShown: true };
  persist();
  const modal = document.createElement('div');
  modal.className = 'rate-modal';
  modal.innerHTML = `<div class="rate-card">
      <div class="rate-stars">★★★★★</div>
      <h3>${t('rate.title', { name: esc(save.playerName) })}</h3>
      <p>${t('rate.text')}</p>
      <button class="btn primary" data-rate="yes">${t('rate.yes')}</button>
      <button class="btn" data-rate="no">${t('rate.no')}</button>
      <button class="btn ghost" data-rate="later">${t('rate.later')}</button>
    </div>`;
  overlay.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('[data-rate="yes"]')!.addEventListener('click', async () => {
    close();
    const shown = await requestStoreReview();
    showToast(shown ? t('rate.thanks') : t('rate.thanks_web'));
  });
  modal.querySelector('[data-rate="no"]')!.addEventListener('click', () => {
    close();
    feedbackScreen(homeScreen, 'idea');
  });
  modal.querySelector('[data-rate="later"]')!.addEventListener('click', close);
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
  // Filo (D-18): yalnızca oyuncu tekneleri, açılış sırasıyla
  const orderOf = Object.fromEntries(BOAT_UNLOCK_ORDER.map(([id], i) => [id, i]));
  const ships = content.ships.filter((s) => s.role === 'player').sort((a, b) => (orderOf[a.id] ?? 99) - (orderOf[b.id] ?? 99));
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
  overlay.querySelector<HTMLElement>('.hg-tab.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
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

// ---------- Oyun kipleri: Kariyer / Sonsuz Deniz / Günlük Görev (şartname §3, §7) ----------

type PlayMode =
  | { kind: 'career' }
  | { kind: 'endless'; leg: number; total: number }
  | { kind: 'daily'; date: string };
let mode: PlayMode = { kind: 'career' };
let current: { level: LevelConfig; map: MapConfig } | null = null;

const catalog = () => Object.fromEntries(content.ships.map((s) => [s.id, s]));
const hash32 = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Sonsuz Deniz etabı: her etap yeni tohum, zorluk etapla artar; gemi açılmış gemilerden. */
function endlessLeg(leg: number): { level: LevelConfig; map: MapConfig } {
  const seed = (Math.random() * 2 ** 31) >>> 0;
  const owned = content.ships.filter((s) => s.role === 'player' && shipUnlocked(s));
  const ship = owned[seed % owned.length]!;
  const b = buildCustom({ id: `endless_${seed}`, title: { tr: `Sonsuz Deniz · ${leg}. etap`, en: `Endless Sea · leg ${leg}` }, seed, difficulty: 10 + (leg - 1) * 7, shipId: ship.id }, catalog());
  return { level: b.level, map: b.map };
}

/** Günlük görev: tarih + sürüm (ana.ara) ile sabit tohum → herkes için aynı gemi, hava, başlangıç. */
function dailyMission(date: string): { level: LevelConfig; map: MapConfig } {
  const seed = hash32(`${date}|${GAME_VERSION.split('.').slice(0, 2).join('.')}`);
  const ships = content.ships.filter((s) => s.role === 'player').sort((a, b) => a.id.localeCompare(b.id));
  const ship = ships[seed % ships.length]!;
  const b = buildCustom({ id: `daily_${date.replaceAll('-', '')}`, title: { tr: `Günlük Görev · ${date}`, en: `Daily Mission · ${date}` }, seed, difficulty: 25 + (seed % 60), shipId: ship.id }, catalog());
  return { level: b.level, map: b.map };
}

function startEndless(leg: number, total: number) {
  if (leg === 1) {
    save.endless = { ...save.endless, runs: save.endless.runs + 1 };
    persist();
  }
  mode = { kind: 'endless', leg, total };
  startMission(endlessLeg(leg));
}

function startDaily() {
  const date = todayStr();
  mode = { kind: 'daily', date };
  startMission(dailyMission(date));
}

function startLevel(order: number) {
  mode = { kind: 'career' };
  startMission(careerLevel(order, content));
}

function startMission(lm: { level: LevelConfig; map: MapConfig }) {
  endSession();
  hide();
  audio.stopMenuMusic();
  current = lm;
  const { level, map } = lm;
  const ship = shipById(level.shipIds[0]!);
  try {
    session = new GameSession({
      root: gameRoot,
      level,
      ship,
      map,
      catalog: catalog(),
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
  on('restart', () => (current ? startMission(current) : startLevel(level.order)));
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
  if (mode.kind !== 'career') return modeResultScreen(m);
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
  if (ok) setTimeout(maybeAskRating, 900);
}

/** Sonsuz Deniz / Günlük Görev sonuç ekranı. */
function modeResultScreen(m: Mission) {
  const ok = m.status === 'success';
  const score = scoreMission(m);
  const md = mode;
  let head = '', buttons = '';
  if (md.kind === 'endless') {
    const total = md.total + (ok ? score.total : 0);
    const legs = ok ? md.leg : md.leg - 1;
    if (legs > save.endless.bestStreak || total > save.endless.bestScore) {
      save.endless = { ...save.endless, bestStreak: Math.max(save.endless.bestStreak, legs), bestScore: Math.max(save.endless.bestScore, total) };
      persist();
    }
    head = ok
      ? `<p class="unlock">🌊 ${t('result.streak', { n: legs })} · ${t('result.run_score', { n: total })}</p>`
      : `<p class="err">${t('result.streak_over', { n: legs })} · ${t('result.run_score', { n: total })}</p>`;
    head += `<p class="muted">${t('result.endless_best', { n: save.endless.bestStreak })}</p>`;
    buttons = ok
      ? `<button class="btn primary" data-act="cont">${t('result.continue')}</button><button class="btn ghost" data-act="home">${t('result.menu')}</button>`
      : `<button class="btn primary" data-act="again">${t('result.endless_again')}</button><button class="btn ghost" data-act="home">${t('result.menu')}</button>`;
    on('cont', () => startEndless(md.leg + 1, total));
  } else if (md.kind === 'daily') {
    if (ok) {
      const same = save.daily.date === md.date;
      const best = Math.max(same ? save.daily.best : 0, score.total);
      const stars = Math.max(same ? save.daily.stars : 0, score.stars) as 0 | 1 | 2 | 3;
      save.daily = { date: md.date, best, stars };
      persist();
    }
    head = `<p class="muted">${t('result.daily_best', { n: save.daily.date === md.date ? save.daily.best : 0 })}</p><p class="muted small">${t('daily.online_note')}</p>`;
    buttons = `<button class="btn primary" data-act="retry">${t('result.retry')}</button><button class="btn ghost" data-act="home">${t('result.menu')}</button>`;
  }
  const lines = score.lines
    .map((l) => `<div class="sline"><span class="sl-name">${t(`score.${l.key}`)}<small>${esc(t(`scoreinfo.${l.key}`, l.reason.values))}</small></span><span class="sl-bar"><b style="width:${Math.round(l.ratio * 100)}%"></b></span><span class="sl-pts">${Math.round(l.points)}/${Math.round(l.max)}</span></div>`)
    .join('');
  show(
    `<p class="muted">${esc(loc(m.level.title))} · ${esc(loc(m.ship.displayName))}</p>
     <h2 class="${ok ? 'ok' : 'err'}">${ok ? t('result.success') : t('result.failed')}</h2>
     ${!ok && m.failReason ? `<p>${t(`result.fail.${m.failReason}`)}</p>` : ''}
     <div class="score-head">${stars(score.stars)}<span class="score-total">${score.total}<small>/100</small></span></div>
     ${head}
     <div class="breakdown">${lines}</div>
     ${colregList(m)}
     ${buttons}`,
    'dim',
  );
  on('again', () => startEndless(1, 0));
  on('retry', () => current && startMission(current));
  on('home', homeScreen);
}

function endSession() {
  session?.destroy();
  session = null;
}

// Dil: kayıttaki tercih; ilk açılışta cihaz dili Türkçe değilse İngilizce
reconcileUnlockedShips();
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
