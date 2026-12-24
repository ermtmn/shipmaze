import { GameAudio } from './audio/audio';
import { GAME_VERSION } from './core/version';
import { KNOT } from './core/math';
import { loadContent } from './data/content';
import { CAREER_COUNT, careerLevel, careerList, reconcileShips, type CareerMeta } from './data/career';
import { createNewSave, loadSave, migrateSave, writeSave, type KeyValueStore } from './data/save/save';
import type { LevelConfig, MapConfig, SaveGame, ShipConfig } from './data/types';
import { BOAT_UNLOCK_ORDER, buildCustom } from './world/levelgen';
import { DevKeyboard } from './input/devKeyboard';
import type { Mission } from './rules/mission';
import { scoreMission } from './rules/scoring';
import { GameSession } from './game';
import { deviceSummary, initNative, isNative, openExternal, openMail, PRIVACY_URL, TERMS_URL, requestStoreReview, SUPPORT_EMAIL, WRITE_REVIEW_URL } from './services/native';
import { applyOwned, CAPTAIN_PACK_ID, FakePurchaseService, FALLBACK_PRICE, InstantPurchaseService, NativePurchaseService, PRODUCT_IDS, REMOVE_ADS_ID, type ProductId, type PurchaseService } from './services/purchases';
import { HangarPreview } from './ui/hangar3d';
import { afterInterstitial, continueNeedsAd, countCompletedLevel, rewardGranted, shouldShowInterstitial } from './services/adPolicy';
import { FakeAdService, InstantAdService, type AdService } from './services/ads';
import { ADS_LIVE, AdMobService } from './services/admob';
import { createTransfer, diagnose, redeemTransfer, deleteRemoteData, getBoard, reportName, submitRun, syncProfile, type BoardEntry } from './services/backend';
import { dailyMission as buildDaily, hash32 } from './data/daily';
import { ReplayRecorder, type LevelRef } from './replay/replay';
import { checkName } from './core/nameFilter';
import { activeLivery, LIVERIES, liveryOpen, nextStreakReward, openLiveries, rankKeyOf, rankLivery, type Livery } from './rules/livery';
import { completeDaily, currentStreak } from './rules/streak';
import { askReminderPermission, syncReminders } from './services/reminders';
import { awardBadges, BADGES, missionBadges, rankFor, RANKS, saveBadges, totalStars } from './rules/progress';
import { getLanguage, loc, setLanguage, t, type Lang } from './ui/i18n';
import { careerChartTile, TILE_H, type ChartTextures, type ChartTex } from './ui/careerChart';
import { chartSprites, type ChartSprites } from './ui/natureSprites';
import { badgeSVG, logoSVG } from './ui/logo';
import './ui/style.css';

const params = new URLSearchParams(location.search);
const DEV = params.get('dev') === '1';

const content = loadContent();
const app = document.getElementById('app')!;
const gameRoot = document.createElement('div');
gameRoot.id = 'game';
/**
 * Tablet ölçeği (D-68, iPad): arayüz telefon için tasarlandı (~430×900 mantıksal piksel). Büyük ekranda menü ve
 * HUD bu boyutta yerleşip `transform: scale` ile büyütülür; böylece dokunma hedefleri ve yazılar orantılı kalır.
 * transform, getBoundingClientRect'e yansıdığı için dümen ve gaz kolu hesapları değişmez.
 */
export const uiScale = (w: number, h: number): number => Math.round(Math.min(1.7, Math.max(1, Math.min(w / 430, h / 900))) * 100) / 100;
/** Büyük yazı (D-70): menüler ek %15 büyür, HUD yazıları büyür. */
let largeText = false;
function applyUiScale() {
  const s = uiScale(window.innerWidth, window.innerHeight);
  const so = Math.round(s * (largeText ? 1.15 : 1) * 100) / 100;
  const root = document.documentElement;
  root.style.setProperty('--ui', String(s));
  root.style.setProperty('--uio', String(so));
  root.classList.toggle('ui-scaled', s > 1.03);
  root.classList.toggle('ov-scaled', so > 1.03);
  root.classList.toggle('large-text', largeText);
}
applyUiScale();
window.addEventListener('resize', applyUiScale);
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
// Reklam (Faz 6-A): şimdilik sahte servis; testte anında biter. Uygulama açılışı sayılır (ilk oturum reklamsız).
const admob = isNative() && params.get('test') !== '1' ? new AdMobService() : null;
const ads: AdService = admob ?? (params.get('test') === '1'
  ? new InstantAdService()
  : new FakeAdService(app, () => ({ ad: t('ad.test'), skip: t('ad.skip'), closeIn: (n) => t('ad.close_in', { n }), rewardIn: (n) => t('ad.reward_in', { n }) })));
const nativeShop = isNative() && params.get('test') !== '1' ? new NativePurchaseService() : null;
const shop: PurchaseService = nativeShop ?? (params.get('test') === '1'
  ? new InstantPurchaseService()
  : new FakePurchaseService(app, () => ({ title: t('shop.fake_title'), body: (price) => t('shop.fake_body', { price }), buy: t('shop.fake_buy'), cancel: t('shop.cancel') }), (() => { try { return window.localStorage; } catch { return null; } })()));
save.ads = { ...save.ads, sessions: save.ads.sessions + 1, firstSessionAt: save.ads.firstSessionAt || Date.now() };
persist();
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
function nameScreen(after: () => void, draft?: string) {
  endSession();
  showRaw(
    `<div class="name-screen">
       <div class="menu-top">${langToggle()}</div>
       ${logoSVG('logo logo-big')}
       <h2>${t('menu.name_title')}</h2>
       <p class="muted">${t('menu.name_sub')}</p>
       <input id="cap-name" maxlength="16" autocomplete="nickname" placeholder="${esc(t('menu.name_placeholder'))}" value="${esc(draft ?? save.playerName)}">
       <p class="name-err small" aria-live="polite"></p>
       <button class="btn primary big" data-act="start" disabled>${t('menu.start')}</button>
     </div>`,
    'menu',
  );
  const inp = overlay.querySelector<HTMLInputElement>('#cap-name')!;
  const btn = overlay.querySelector<HTMLButtonElement>('[data-act="start"]')!;
  const err = overlay.querySelector<HTMLElement>('.name-err')!;
  const valid = () => checkName(inp.value) === null;
  const refresh = () => {
    const p = checkName(inp.value);
    btn.disabled = p !== null;
    err.textContent = p && p !== 'short' ? t(`name.${p}`) : '';
  };
  refresh();
  inp.addEventListener('input', refresh);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && valid()) btn.click(); });
  bindLang(() => nameScreen(after, inp.value));
  on('start', () => {
    save.playerName = inp.value.trim().slice(0, 16);
    persist();
    pushProfile();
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
 * Haritanın oyun görünümlü zemini: ekran çözünürlüğünde karolar (D-20). Çizilen karolar oturum boyunca
 * önbellekte kalır; menü yeniden çizildiğinde (dil, geri dönüş) aynı zemin aynı karede geri takılır (D-38).
 * İlk açılışta görünen karolar tamamlanana kadar zemin gizli kalır, sonra bir kerede belirir (kesik görünmez).
 */
let chartCache: { box: HTMLDivElement; slots: HTMLDivElement[]; done: Set<number>; scale: number; ready: boolean; sprites: ChartSprites | null | undefined } | null = null;

/**
 * D-58: menü haritasının zemini önceden, 3× çözünürlükte çizilip WebP karolar olarak gelir (public/chart/).
 * İmza (harita boyutu, karo yüksekliği, durak yerleri, çizim sürümü) uyuşmazsa telefonda çizime düşülür.
 */
const CHART_ART_VERSION = 4;
function chartSig(): string {
  const nodes = Array.from({ length: CAREER_COUNT }, (_, i) => mapPos(i + 1)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(';');
  return String(hash32(`${MAP_W}|${MAP_H}|${TILE_H}|${CHART_ART_VERSION}|${nodes}`));
}
interface ChartManifest { sig: string; count: number; k: number; ext: string }
let chartManifestP: Promise<ChartManifest | null> | null = null;
function chartManifest(): Promise<ChartManifest | null> {
  chartManifestP ??= fetch(`${import.meta.env.BASE_URL}chart/manifest.json`)
    .then((r) => (r.ok ? (r.json() as Promise<ChartManifest>) : null))
    .then((m) => (m && m.sig === chartSig() && m.count === Math.ceil(MAP_H / TILE_H) ? m : null))
    .catch(() => null);
  return chartManifestP;
}

/** Önceden çizilmiş karolarla zemin: görünen karolar hemen, diğerleri tembel yüklenir. */
function mountPrerenderedChart(stack: HTMLElement, scroller: HTMLElement, man: ChartManifest): void {
  const count = man.count;
  if (!chartCache || chartCache.scale !== -1) {
    const box = document.createElement('div');
    box.className = 'career-chart';
    const slots: HTMLDivElement[] = [];
    for (let i = 0; i < count; i++) {
      const sl = document.createElement('div');
      sl.className = 'chart-tile';
      const y0 = i * TILE_H, th = Math.min(MAP_H, y0 + TILE_H) - y0;
      sl.style.top = `${(y0 / MAP_H) * 100}%`;
      sl.style.height = `${(th / MAP_H) * 100}%`;
      box.append(sl);
      slots.push(sl);
    }
    chartCache = { box, slots, done: new Set(), scale: -1, ready: false, sprites: null };
  }
  const cache = chartCache;
  stack.prepend(cache.box);
  if (cache.ready) { cache.box.classList.add('ready'); return; }
  const h = Math.max(1, stack.clientHeight);
  const a = Math.floor((scroller.scrollTop / h) * MAP_H / TILE_H), b = Math.floor(((scroller.scrollTop + scroller.clientHeight) / h) * MAP_H / TILE_H);
  const vis: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    if (cache.done.has(i)) continue;
    cache.done.add(i);
    const img = new Image();
    img.decoding = 'async';
    img.alt = '';
    const near = i >= a - 1 && i <= b + 1;
    if (!near) img.loading = 'lazy';
    if (i >= a && i <= b) vis.push(new Promise((r) => { img.onload = img.onerror = () => r(); }));
    img.src = `${import.meta.env.BASE_URL}chart/t${i}.${man.ext}`;
    cache.slots[i]!.append(img);
  }
  void Promise.race([Promise.all(vis), new Promise((r) => setTimeout(r, 1500))]).then(() => {
    cache.ready = true;
    cache.box.classList.add('ready');
  });
}

function mountCareerChart(stack: HTMLElement, scroller: HTMLElement): void {
  if (chartCache?.scale === -1) {
    void chartManifest().then((m) => { if (m) mountPrerenderedChart(stack, scroller, m); });
    return;
  }
  if (!chartCache) {
    void chartManifest().then((m) => {
      if (!stack.isConnected) return;
      if (m) mountPrerenderedChart(stack, scroller, m);
      else mountDrawnChart(stack, scroller);
    });
    return;
  }
  mountDrawnChart(stack, scroller);
}

function mountDrawnChart(stack: HTMLElement, scroller: HTMLElement): void {
  const scale = (stack.clientWidth * (window.devicePixelRatio || 1)) / MAP_W;
  const count = Math.ceil(MAP_H / TILE_H);
  if (!chartCache || Math.abs(chartCache.scale - scale) > 0.01) {
    const box = document.createElement('div');
    box.className = 'career-chart';
    const slots: HTMLDivElement[] = [];
    for (let i = 0; i < count; i++) {
      const sl = document.createElement('div');
      sl.className = 'chart-tile';
      const y0 = i * TILE_H, th = Math.min(MAP_H, y0 + TILE_H) - y0;
      sl.style.top = `${(y0 / MAP_H) * 100}%`;
      sl.style.height = `${(th / MAP_H) * 100}%`;
      box.append(sl);
      slots.push(sl);
    }
    chartCache = { box, slots, done: new Set(), scale, ready: false, sprites: undefined };
  }
  const cache = chartCache;
  stack.prepend(cache.box);
  const nodes = Array.from({ length: CAREER_COUNT }, (_, i) => mapPos(i + 1));
  const bandOf = (y: number) => {
    const n = Math.round((MAP_H - 50 - y) / MAP_STEP) + 1;
    return n >= 51 && n <= 70 ? 'night' : n >= 71 && n <= 90 ? 'storm' : n >= 91 ? 'gold' : 'day';
  };
  const path = mapPathSamples();
  const draw = (i: number) => {
    if (cache.done.has(i)) return;
    cache.done.add(i);
    cache.slots[i]!.append(careerChartTile(MAP_W, MAP_H, path, nodes, bandOf, i, scale, cache.sprites));
  };
  const visible = (): number[] => {
    const h = Math.max(1, stack.clientHeight);
    const a = Math.floor((scroller.scrollTop / h) * MAP_H / TILE_H);
    const b = Math.floor(((scroller.scrollTop + scroller.clientHeight) / h) * MAP_H / TILE_H);
    const out: number[] = [];
    for (let i = Math.max(0, a); i <= Math.min(count - 1, b); i++) out.push(i);
    return out;
  };
  const mid = () => { const v = visible(); return v[Math.floor(v.length / 2)] ?? 0; };
  const setReady = () => { cache.ready = true; cache.box.classList.add('ready'); };
  if (cache.ready) cache.box.classList.add('ready');
  // görünenler önce (karede bir), hepsi bitince zemin belirir; geri kalanlar arada sırada (müzik takılmasın)
  const step = () => {
    if (!cache.box.isConnected) return;
    const v = visible();
    const pending = v.filter((i) => !cache.done.has(i));
    if (pending.length) {
      draw(pending[0]!);
      requestAnimationFrame(step);
      return;
    }
    if (!cache.ready) setReady();
    const c = mid();
    const next = Array.from({ length: count }, (_, i) => i).sort((a, b) => Math.abs(a - c) - Math.abs(b - c)).find((i) => !cache.done.has(i));
    if (next === undefined) return;
    draw(next);
    setTimeout(step, 60);
  };
  scroller.addEventListener('scroll', () => { if (cache.sprites !== undefined) for (const i of visible()) draw(i); }, { passive: true });
  // D-46/D-48: ilk çizimden önce hazır harita resimleri yüklenir (açılışta başlar; en çok 1,5 sn beklenir)
  if (cache.sprites !== undefined) requestAnimationFrame(step);
  else void Promise.race([chartSprites(), new Promise<null>((r) => setTimeout(() => r(null), 1500))]).then((sp) => {
    if (cache.sprites === undefined) cache.sprites = sp;
    requestAnimationFrame(step);
  });
}

/** D-84: geçilen durağın balmumu mühür biçimi (16 köşeli, hafif dalgalı). */
const SEAL_PTS = Array.from({ length: 16 }, (_, k) => { const r = k % 2 ? 18.5 : 16.5, a = (k * Math.PI) / 8; return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`; }).join(' ');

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
    return `<g transform="translate(10 ${y})"><rect x="0" y="-15" width="${Math.min(W - 20, txt.length * 7 + 20)}" height="22" rx="4" fill="#f1dfb4" fill-opacity=".94" stroke="#2a1d12" stroke-width=".9"/><text x="9" y="1" class="band-label">${txt}</text></g>`;
  }).join('');
  const nodes = career
    .map((m) => {
      const p = pos(m.order);
      const done = isDone(m);
      const st = save.stars[m.id] ?? 0;
      const isCur = m.order === cur;
      const cls = done ? 'done' : isCur ? 'cur' : save.ads.unlockAll ? 'open' : 'locked';
      const night = m.timeOfDay === 'night' ? '<circle r="5" cx="14" cy="-14" fill="#c9d6ff"/><circle r="4" cx="16" cy="-16" fill="#0d2f4a"/>' : '';
      const starsTxt = done ? `<text y="-25" class="node-stars">${'★'.repeat(st)}<tspan class="empty">${'★'.repeat(3 - st)}</tspan></text>` : '';
      return `<g class="node ${cls}" data-level="${esc(m.id)}" data-order="${m.order}" transform="translate(${p.x.toFixed(1)} ${p.y})">
        <circle r="${isCur ? 27 : 19}" class="node-halo"/>
        ${done ? `<polygon class="node-c" points="${SEAL_PTS}"/><circle r="12.5" class="node-ring"/>` : `<circle r="${isCur ? 22 : 16}" class="node-c"/>${isCur ? '<circle r="17.5" class="node-ring"/>' : ''}`}
        <text y="5" class="node-n">${m.order}</text>${starsTxt}${night}
      </g>`;
    })
    .join('');
  const ship = `<g transform="translate(${curP.x.toFixed(1)} ${curP.y - 40})"><g class="map-ship"><path d="M0 -14 C6 -7 6.5 0 6 10 L-6 10 C-6.5 0 -6 -7 0 -14Z" fill="#f4ead2" stroke="#2a1d12" stroke-width="1.6"/><rect x="-3" y="-2" width="6" height="5" fill="#a8321f"/></g></g>
    <g transform="translate(${curP.x.toFixed(1)} ${curP.y + 36})"><rect x="-44" y="-11" width="88" height="20" rx="4" fill="#f1dfb4" stroke="#5e1a10" stroke-width="1"/><text y="4" class="here">${t('menu.you_are_here')}</text></g>`;
  return `<svg class="career-map" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
    <path d="${path}" fill="none" stroke="#f1dfb4" stroke-opacity=".55" stroke-width="7" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="#7a1f12" stroke-width="3" stroke-dasharray="0.1 7" stroke-linecap="round"/>
    ${labels}${nodes}${ship}
  </svg>`;
}

type Page = 'home' | 'fleet' | 'settings' | 'board' | 'rank';

/**
 * Alt gezinme çubuğu (D-38): solda Filo, sağda Ayarlar; ortada ana sayfada OYNA, diğer sayfalarda HARİTA
 * (ana sayfaya döner). Bulunulan sayfanın düğmesi vurgulu.
 */
function tabbar(active: Page): string {
  const center = active === 'home'
    ? `<button class="tab tab-play" data-act="play" aria-label="${t('menu.play')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg><span class="tab-play-lbl">${t('menu.play')}</span></button>`
    : `<button class="tab tab-play tab-map" data-nav="home" aria-label="${t('menu.map')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z M9 4v13.5 M15 6.5V20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span class="tab-play-lbl">${t('menu.map')}</span></button>`;
  const side = (p: Page, ic: string, label: string) =>
    `<button class="tab ${active === p ? 'on' : ''}" data-nav="${p}" aria-label="${label}" aria-current="${active === p ? 'page' : 'false'}"><span class="tab-ic">${ic}</span><span class="tab-lbl">${label}</span></button>`;
  // D-89: solda Filo + Sıralama, sağda Rütbe + Ayarlar
  return `<nav class="tabbar tabbar5"><div class="tab-side">${side('fleet', '🚤', t('menu.hangar'))}${side('board', '🏆', t('menu.board'))}</div>${center}<div class="tab-side">${side('rank', '⚓', t('menu.rank'))}${side('settings', '⚙️', t('menu.settings'))}</div></nav>`;
}

function bindTabbar(active: Page) {
  overlay.querySelectorAll<HTMLElement>('.tabbar [data-nav]').forEach((b) =>
    b.addEventListener('click', () => {
      audio.unlock();
      const p = b.dataset.nav as Page;
      if (p === active) return;
      if (p === 'home') homeScreen();
      else if (p === 'fleet') hangarScreen();
      else if (p === 'board') boardPage();
      else if (p === 'rank') rankScreen(homeScreen);
      else settingsScreen(homeScreen);
    }),
  );
}

/**
 * Menü sayfaları için ortak çerçeve (D-44): üstte sabit başlık (rozet + tam ad, dil, geri bildirim, müzik), ortada
 * sayfa, altta gezinme çubuğu ve sürüm satırı. Sayfalar arasında geçişte başlık yeniden kurulmaz (yerinde kalır);
 * yalnız orta bölüm ve alt çubuk değişir. Dil değişince sayfa baştan çizilir.
 */
function menuHeader(): string {
  const musicOn = save.settings.volumes.music > 0.01;
  return `<header class="menu-top">
      <div class="brand"><svg class="brand-ic" viewBox="-104 -104 208 208" aria-hidden="true">${badgeSVG()}</svg><span class="brand-name">Captain's Challenge:<b>ShipMaze</b></span></div>
      <div class="menu-top-r">${langToggle()}${save.ads.unlockAll ? '' : `<button class="icon-btn store-btn" data-act="store" aria-label="${t('shop.section')}">🛒</button>`}<button class="icon-btn" data-act="feedback" aria-label="${t('fb.title')}">✉️</button><button class="icon-btn" data-act="music" aria-label="${t('menu.music')}" aria-pressed="${musicOn}">${musicIcon()}</button></div>
    </header>`;
}

function pageShell(active: Page, body: string, rerender: () => void): void {
  hangarPreview?.dispose();
  hangarPreview = null;
  const inner = `<div class="page-slot page-${active}">${body}</div>${tabbar(active)}<p class="menu-foot">@azaleasan · v${GAME_VERSION}${isNative() && !ADS_LIVE ? ' · test' : ''}</p>`;
  const wrap = overlay.classList.contains('menu') && !overlay.hidden ? overlay.querySelector<HTMLElement>('.menu-screen > .page-wrap') : null;
  if (wrap && overlay.dataset.lang === getLanguage()) {
    wrap.innerHTML = inner;
  } else {
    showRaw(`<div class="menu-screen">${menuHeader()}<div class="page-wrap">${inner}</div></div>`, 'menu');
    overlay.dataset.lang = getLanguage();
    // başlık düğmeleri: bir kez bağlanır, sayfa değişse de yerinde kalır
    bindLang(() => { overlay.dataset.lang = ''; currentRerender(); });
    overlay.querySelector<HTMLElement>('.menu-top [data-act="feedback"]')?.addEventListener('click', () => { audio.unlock(); feedbackScreen(() => currentRerender()); });
    overlay.querySelector<HTMLElement>('.menu-top [data-act="store"]')?.addEventListener('click', () => { audio.unlock(); storeModal(() => currentRerender()); });
    overlay.querySelector<HTMLElement>('.menu-top [data-act="music"]')?.addEventListener('click', (e) => {
      audio.unlock();
      const v = save.settings.volumes;
      v.music = v.music > 0.01 ? 0 : 0.7;
      audio.setVolumes(v);
      persist();
      const b = e.currentTarget as HTMLElement;
      b.textContent = musicIcon();
      b.setAttribute('aria-pressed', String(v.music > 0.01));
      const sl = overlay.querySelector<HTMLInputElement>('[data-vol="music"]');
      if (sl) { sl.value = String(v.music); sl.nextElementSibling!.textContent = String(Math.round(v.music * 100)); }
    });
  }
  overlay.dataset.page = active;
  currentRerender = rerender;
  bindTabbar(active);
}
let currentRerender: () => void = () => homeScreen();

/** Süren seri rozeti (D-95): 2 günden itibaren görünür. */
function streakTag(): string {
  const n = currentStreak(save.daily, todayStr());
  return n >= 2 ? `<span class="streak-tag">🔥${n}</span> ` : '';
}

const swatch = (l: Livery, cls = '') => `<i class="sw ${cls}" style="--c1:${l.top ?? '#f4f1ea'};--c2:${l.stripe ?? '#1d4f91'}"></i>`;
const liveryHow = (l: Livery): string => (!l.need ? '' : 'rank' in l.need ? t('paint.need_rank', { rank: t(`rank.${rankKeyOf(l)}`) }) : t('paint.need_streak', { n: l.need.streak }));

/** Hatırlatmaları kayıttaki tercihe ve bugünün durumuna göre kurar (D-96). */
const refreshReminders = () => void syncReminders(save.settings.reminders, save.daily.lastDone === todayStr(), { title: t('remind.title'), body: t('remind.body') });

/** Hatırlatmayı aç/kapa; telefon izin vermezse kapalı kalır. Sonuçta açık mı? */
async function setReminders(on: boolean): Promise<boolean> {
  const ok = on && (await askReminderPermission());
  save.settings = { ...save.settings, reminders: ok };
  save.prompts = { ...save.prompts, reminderAsked: true };
  persist();
  refreshReminders();
  if (on && !ok) showToast(t(isNative() ? 'remind.denied' : 'remind.phone_only'));
  return ok;
}

/** İlk günlük görev bitince bir kez sorulur; hayır denirse bir daha sorulmaz (ayarlardan açılabilir). */
function maybeAskReminder() {
  if (!isNative() || save.prompts.reminderAsked || save.settings.reminders || overlay.hidden) return;
  const modal = modalCard(`<h3>🔔 ${t('remind.ask_title')}</h3><p>${t('remind.ask')}</p>
    <button class="btn primary" data-r="yes">${t('remind.yes')}</button><button class="btn ghost" data-r="no">${t('remind.no')}</button>`);
  modal.querySelector('[data-r="yes"]')!.addEventListener('click', () => { modal.remove(); void setReminders(true).then((ok) => { if (ok) showToast(t('remind.on')); }); });
  modal.querySelector('[data-r="no"]')!.addEventListener('click', () => { modal.remove(); save.prompts = { ...save.prompts, reminderAsked: true }; persist(); });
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

function musicIcon(): string {
  return save.settings.volumes.music > 0.01 ? '🔊' : '🔇';
}

function homeScreen() {
  endSession();
  if (!save.prompts.privacySeen) return privacyScreen(homeScreen);
  if (!save.playerName) return nameScreen(homeScreen);
  audio.startMenuMusic();
  // yeniden çizimde (dil değişimi) harita kaydırma yeri korunur
  const prevScroll = overlay.dataset.page === 'home' ? overlay.querySelector<HTMLElement>('.map-scroll')?.scrollTop : undefined;
  const cur = currentOrder();
  const allDone = career.every(isDone);
  const curMeta = career[cur - 1]!;
  const starsTotal = Object.values(save.stars).reduce<number>((a, b) => a + b, 0);
  const errors = content.errors.length ? `<p class="err">${t('app.content_error')}: ${content.errors.map(esc).join('<br>')}</p>` : '';
  const recovered = loaded.recovered ? `<p class="err">${t('app.save_recovered')}</p>` : '';
  const nextTxt = allDone ? t('menu.all_done') : `${loc(curMeta.title)} · ${loc(shipById(curMeta.shipId).displayName)}`;
  pageShell(
    'home',
    `<div class="menu-grid">
        <button class="mbox" data-act="play"><span class="mbox-ic">🧭</span><b>${t('menu.progress', { n: cur, total: CAREER_COUNT })}</b><small>${esc(nextTxt)}</small></button>
        <button class="mbox" data-act="rank"><span class="mbox-ic">⚓</span><b>${esc(t('menu.captain', { name: save.playerName }))}</b><small>${t(`rank.${rankFor(starsTotal).rank.key}`)} · ★ ${starsTotal}</small></button>
        <button class="mbox" data-act="endless"><span class="mbox-ic">🌊</span><b>${t('menu.endless')}</b><small>${t('menu.endless_best', { n: save.endless.bestStreak })}</small></button>
        <button class="mbox" data-act="daily"><span class="mbox-ic">📅</span><b>${t('menu.daily')}</b><small>${streakTag()}${save.daily.date === todayStr() ? `${'★'.repeat(save.daily.stars)}${'☆'.repeat(3 - save.daily.stars)} ${save.daily.best}` : t('menu.daily_new')}</small></button>
        <button class="mbox-info" data-act="modes-info" aria-label="${t('modes.title')}">ⓘ</button>
      </div>
      ${errors}${recovered}
      <div class="map-scroll"><div class="map-stack">${careerMapSVG(cur)}</div></div>
      ${DEV ? `<p class="dev-note">${t('app.devmode')}</p>` : ''}`,
    homeScreen,
  );
  const sc = overlay.querySelector<HTMLElement>('.map-scroll')!;
  const stack = overlay.querySelector<HTMLElement>('.map-stack')!;
  const node = overlay.querySelector<SVGGElement>(`.node[data-order="${cur}"]`);
  // Haritayı aynı karede yerleştir: önbellekteki zemin hemen takılır, böylece yeniden çizimde göz kırpma olmaz
  if (prevScroll !== undefined) sc.scrollTop = prevScroll;
  else if (node) {
    const nr = node.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    sc.scrollTop += nr.top - sr.top - sr.height * 0.55;
  }
  mountCareerChart(stack, sc);
  // D-80: geçilmiş bölümler ve sıradaki durak oynanabilir; açılmamış duraklar kilitli (geliştirici modunda hepsi açık)
  overlay.querySelectorAll<SVGGElement>('.node').forEach((g) =>
    g.addEventListener('click', () => {
      const n = Number(g.dataset.order);
      if (DEV || n === cur || save.ads.unlockAll || g.classList.contains('done')) playLevel(n);
      else lockedOffer(homeScreen);
    }),
  );
  overlay.querySelectorAll<HTMLElement>('[data-act="play"]').forEach((b) => b.addEventListener('click', () => { audio.unlock(); playLevel(cur); }));
  on('endless', () => { audio.unlock(); startEndless(1, 0); });
  on('modes-info', modesInfo);
  on('daily', () => { audio.unlock(); startDaily(); });
  on('rank', () => rankScreen(homeScreen));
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
     <button class="btn back-btn" data-act="back"><span aria-hidden="true">←</span> ${t('app.back')}</button>`,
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
 * Tek seferlik puanlama isteği (RATE_AFTER_LEVEL. bölüm ya da sonrası bitince, D-104). Ödül verilmez — App Store ve
 * Google Play, puan karşılığı ödülü yasaklar.
 */
const RATE_AFTER_LEVEL = 3;
function maybeAskRating() {
  if (save.prompts.rateShown) return;
  save.prompts = { ...save.prompts, rateShown: true };
  persist();
  // Apple yalnız kendi penceresine izin verir (5.6.1): önünde kendi sorumuz ya da eleme yok. TestFlight'ta görünmeyebilir.
  void requestStoreReview();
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

/**
 * Filom (D-18, D-38): solda sabit tekne listesi (10 tekne, kaydırma yok), sağda seçilen teknenin 3D görüntüsü ve
 * özellikleri. Seçim yerinde güncellenir (ekran ve 3D görünüm yeniden kurulmaz). Altta ortak gezinme çubuğu.
 */
function hangarScreen(selectedId?: string) {
  endSession();
  audio.startMenuMusic();
  const orderOf = Object.fromEntries(BOAT_UNLOCK_ORDER.map(([id], i) => [id, i]));
  const ships = content.ships.filter((s) => s.role === 'player').sort((a, b) => (orderOf[a.id] ?? 99) - (orderOf[b.id] ?? 99));
  const max = (f: (s: ShipConfig) => number) => Math.max(...ships.map(f));
  const hull = (s: ShipConfig) => s.hpByZone.bow + s.hpByZone.stern + s.hpByZone.port + s.hpByZone.starboard;
  const stopDist = (s: ShipConfig) => (s.movement.maxSpeed * s.movement.maxSpeed) / (2 * s.movement.deceleration);
  const agility = (s: ShipConfig) => (s.rudder.rateDegSec * s.rudder.yawGain) / Math.sqrt(s.dimensions.length);
  const bar = (label: string, v: number, m: number, text: string) =>
    `<div class="hg-stat"><span>${label}</span><small>${text}</small><span class="sl-bar"><b style="width:${Math.max(6, Math.round((v / m) * 100))}%"></b></span></div>`;
  const detail = (sel: ShipConfig) => {
    const open = shipUnlocked(sel);
    const used = career.filter((l) => l.shipId === sel.id).length;
    return `<h3 class="hg-name">${esc(loc(sel.displayName))} ${open ? '' : '<span class="hg-lock">🔒</span>'}</h3>
      <p class="hg-unlock">${open ? t('hangar.owned') : esc(unlockText(sel))}</p>
      <p class="hg-dims">${sel.dimensions.length} m × ${sel.dimensions.beam} m · ${t('hangar.draft')} ${sel.draft} m</p>
      <div class="hg-stats">
        ${bar(t('hangar.speed'), sel.movement.maxSpeed, max((s) => s.movement.maxSpeed), `${(sel.movement.maxSpeed / KNOT).toFixed(0)} kn`)}
        ${bar(t('hangar.agility'), agility(sel), max(agility), `${sel.rudder.rateDegSec}°/s`)}
        ${bar(t('hangar.hull'), hull(sel), max(hull), `${hull(sel)} HP`)}
        ${bar(t('hangar.stopping'), stopDist(sel), max(stopDist), `~${Math.round(stopDist(sel))} m`)}
      </div>
      <p class="hg-levels">${t('hangar.levels')}: ${t('hangar.levels_count', { n: used })}</p>`;
  };
  let sel = ships.find((s) => s.id === selectedId) ?? ships[0]!;
  const list = ships
    .map((s, i) => `<li><button class="fl-item ${s.id === sel.id ? 'on' : ''} ${shipUnlocked(s) ? '' : 'locked'}" data-ship="${esc(s.id)}"><span class="fl-n">${i + 1}</span><span class="fl-name">${esc(loc(s.displayName))}</span>${shipUnlocked(s) ? '' : '<span class="fl-lock">🔒</span>'}</button></li>`)
    .join('');
  pageShell(
    'fleet',
    `<div class="fleet">
        <ul class="fleet-list">${list}</ul>
        <div class="fleet-main">
          <canvas class="hg-view" aria-label="${esc(loc(sel.displayName))}"></canvas>
          <div class="paints" role="group" aria-label="${t('paint.title')}">${LIVERIES.map((l) => `<button class="paint ${liveryOpen(l, save) ? '' : 'locked'} ${activeLivery(save).id === l.id ? 'on' : ''}" data-paint="${l.id}" aria-label="${t(`paint.${l.id}`)}${liveryOpen(l, save) ? '' : ` · ${liveryHow(l)}`}">${swatch(l)}</button>`).join('')}</div>
          <p class="paint-note">${t('paint.current', { name: t(`paint.${activeLivery(save).id}`) })}</p>
          <div class="fleet-detail">${detail(sel)}</div>
          <p class="hg-note">${t('hangar.note')}</p>
        </div>
      </div>`,
    () => hangarScreen(sel.id),
  );
  hangarPreview = new HangarPreview(overlay.querySelector<HTMLCanvasElement>('.hg-view')!);
  hangarPreview.show(sel, !shipUnlocked(sel), activeLivery(save));
  const note = overlay.querySelector<HTMLElement>('.paint-note')!;
  overlay.querySelectorAll<HTMLElement>('[data-paint]').forEach((b) =>
    b.addEventListener('click', () => {
      const l = LIVERIES.find((x) => x.id === b.dataset.paint)!;
      const open = liveryOpen(l, save);
      // kilitli boya da teknede denenir; yalnız açık olan seçilip kaydedilir
      hangarPreview?.show(sel, !shipUnlocked(sel), l);
      note.textContent = open ? t('paint.current', { name: t(`paint.${l.id}`) }) : `🔒 ${t(`paint.${l.id}`)} · ${liveryHow(l)}`;
      if (!open) return;
      save.cosmetics = { paint: l.id };
      persist();
      overlay.querySelectorAll('.paint').forEach((x) => x.classList.toggle('on', x === b));
    }),
  );
  const box = overlay.querySelector<HTMLElement>('.fleet-detail')!;
  overlay.querySelectorAll<HTMLElement>('[data-ship]').forEach((b) =>
    b.addEventListener('click', () => {
      const s2 = ships.find((x) => x.id === b.dataset.ship);
      if (!s2 || s2.id === sel.id) return;
      sel = s2;
      overlay.querySelectorAll('.fl-item').forEach((x) => x.classList.toggle('on', x === b));
      box.innerHTML = detail(sel);
      hangarPreview?.show(sel, !shipUnlocked(sel), activeLivery(save));
      note.textContent = t('paint.current', { name: t(`paint.${activeLivery(save).id}`) });
    }),
  );
}

/**
 * Ayarlar. Menüden açılınca Filom gibi tam sayfa + alt gezinme çubuğu (D-38), değişiklikler anında kaydedilir.
 * Seyir sırasında (duraklatma) eski kart görünümü ve "Kaydet" ile geri dönüş.
 */
function settingsScreen(back: () => void) {
  const inGame = !!session;
  if (!inGame) audio.startMenuMusic();
  const v = save.settings.volumes;
  const row = (k: keyof typeof v) => `<label class="slider">${t(`settings.${k}`)} <input type="range" data-vol="${k}" min="0" max="1" step="0.05" value="${v[k]}"><span>${Math.round(v[k] * 100)}</span></label>`;
  const modes = (['off', 'basic', 'full'] as const).map((m) => `<button data-assist="${m}" class="${save.settings.assistantMode === m ? 'on' : ''}">${t(`settings.assist.${m}`)}</button>`).join('');
  // menüde dil seçimi üst başlıkta; seyirde kaptan adı değiştirilemez (D-45)
  const body = `${inGame ? `<div class="set-row"><span>${t('settings.language')}</span>${langToggle()}</div>` : ''}
     <label class="set-name">${t('settings.name')} <input id="set-name" maxlength="16" value="${esc(save.playerName)}" ${inGame ? 'disabled' : ''}>${inGame ? `<small class="muted">${t('settings.name_locked')}</small>` : ''}</label>
     <div class="set-row col"><span>${t('settings.assistant_mode')}</span><div class="seg">${modes}</div><small class="muted">${t('settings.assist_help')}</small></div>
     <div class="set-row col"><span>${t('settings.graphics')}</span><div class="seg">${(['auto', 'high', 'saver'] as const).map((g) => `<button data-gfx="${g}" class="${save.settings.graphics === g ? 'on' : ''}">${t(`settings.gfx.${g}`)}</button>`).join('')}</div><small class="muted">${t('settings.gfx_help')}</small></div>
     ${inGame ? '' : `<label class="toggle"><input type="checkbox" data-remind ${save.settings.reminders ? 'checked' : ''}><span>🔔 ${t('remind.setting')}</span></label>`}
     ${row('music')}${row('sfx')}${row('ambient')}${row('assistant')}
     <section class="set-sec"><h3>${t('settings.access')}</h3>
       <label class="toggle"><input type="checkbox" data-a11y="largeText" ${save.settings.largeText ? 'checked' : ''}><span>${t('settings.large_text')}</span></label>
       <label class="toggle"><input type="checkbox" data-a11y="colorBlindShapes" ${save.settings.colorBlindShapes ? 'checked' : ''}><span>${t('settings.colorblind')}</span></label>
       <small class="muted">${t('settings.colorblind_help')}</small></section>
     ${inGame ? '' : extraSettings()}`;
  if (inGame) {
    show(`<h2>${t('settings.title')}</h2>${body}<button class="btn primary" data-act="done">${t('settings.done')}</button>`, 'dim');
  } else {
    pageShell('settings', `<div class="page-body settings-body"><h2 class="page-h">${t('settings.title')}</h2>${body}</div>`, () => settingsScreen(back));
  }
  const commit = () => {
    if (inGame) return persist();
    const nm = overlay.querySelector<HTMLInputElement>('#set-name')!.value.trim();
    const prob = checkName(nm);
    if (prob && nm !== save.playerName) {
      showToast(t(`name.${prob}`));
      overlay.querySelector<HTMLInputElement>('#set-name')!.value = save.playerName;
    } else if (nm.slice(0, 16) !== save.playerName) {
      save.playerName = nm.slice(0, 16);
      pushProfile();
    }
    persist();
  };
  overlay.querySelector<HTMLInputElement>('#set-name')!.addEventListener('change', commit);
  overlay.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const k = inp.dataset.vol as keyof typeof v;
      v[k] = Number(inp.value);
      inp.nextElementSibling!.textContent = String(Math.round(v[k] * 100));
      audio.unlock();
      audio.setVolumes(v);
    });
    inp.addEventListener('change', () => persist());
  });
  overlay.querySelectorAll<HTMLElement>('[data-assist]').forEach((b) =>
    b.addEventListener('click', () => {
      save.settings.assistantMode = b.dataset.assist as typeof save.settings.assistantMode;
      overlay.querySelectorAll('[data-assist]').forEach((x) => x.classList.toggle('on', x === b));
      if (session) session.setAssistantMode(save.settings.assistantMode);
      persist();
    }),
  );
  overlay.querySelectorAll<HTMLElement>('[data-gfx]').forEach((b) =>
    b.addEventListener('click', () => {
      save.settings = { ...save.settings, graphics: b.dataset.gfx as typeof save.settings.graphics };
      overlay.querySelectorAll('[data-gfx]').forEach((x) => x.classList.toggle('on', x === b));
      session?.setGraphics(save.settings.graphics);
      persist();
    }),
  );
  overlay.querySelector<HTMLInputElement>('[data-remind]')?.addEventListener('change', (e) => {
    const inp = e.currentTarget as HTMLInputElement;
    void setReminders(inp.checked).then((ok) => { inp.checked = ok; });
  });
  overlay.querySelectorAll<HTMLInputElement>('[data-a11y]').forEach((inp) =>
    inp.addEventListener('change', () => {
      const k = inp.dataset.a11y as 'largeText' | 'colorBlindShapes';
      save.settings = { ...save.settings, [k]: inp.checked };
      persist();
      applyA11y();
      if (k === 'colorBlindShapes') session?.setColorBlind(inp.checked);
    }),
  );
  if (!inGame) bindExtraSettings(() => settingsScreen(back));
  if (inGame) {
    bindLang(() => { commit(); settingsScreen(back); });
    on('done', () => { commit(); back(); });
  }
}

/** Satın alma: başarıda hak kaydedilir, reklamlar durur (D-90). */
async function buyProduct(id: ProductId, after: () => void) {
  audio.unlock();
  const r = await shop.buy(id);
  if (r === 'purchased') {
    save.ads = applyOwned(save.ads, new Set([id]));
    persist();
    pushProfile();
    showToast(t(id === CAPTAIN_PACK_ID ? 'shop.pack_thanks' : 'shop.thanks'));
    if (save.ads.unlockAll) overlay.querySelector('.menu-top [data-act="store"]')?.remove();
    after();
  } else if (r === 'failed') showToast(t('shop.failed'));
}

/** Üst çubuktaki 🛒 düğmesi: iki ürün + geri yükleme, ayarlara girmeden (D-91). */
function storeModal(after: () => void) {
  const modal = document.createElement('div');
  modal.className = 'rate-modal';
  const pack = save.ads.unlockAll
    ? `<p class="set-ok">${t('shop.pack_owned')}</p>`
    : `<button class="btn primary shop-pack" data-sb="${CAPTAIN_PACK_ID}">${t('shop.pack', { price: FALLBACK_PRICE[CAPTAIN_PACK_ID] })}</button><small class="muted">${t('shop.pack_desc')}</small>`;
  const noAds = save.ads.removeAds ? '' : `<button class="btn" data-sb="${REMOVE_ADS_ID}">${t('shop.remove', { price: FALLBACK_PRICE[REMOVE_ADS_ID] })}</button><small class="muted">${t('shop.remove_desc')}</small>`;
  modal.innerHTML = `<div class="rate-card store-card"><h3>🛒 ${t('shop.section')}</h3>${pack}${noAds}
    <button class="link-btn" data-sx="restore">${t('shop.restore')}</button>
    <button class="btn ghost" data-sx="close">${t('app.ok')}</button></div>`;
  overlay.appendChild(modal);
  for (const id of PRODUCT_IDS) {
    void shop.price(id).then((p) => {
      const b = modal.querySelector<HTMLElement>(`[data-sb="${id}"]`);
      if (p && b) b.textContent = t(id === CAPTAIN_PACK_ID ? 'shop.pack' : 'shop.remove', { price: p });
    });
  }
  const close = () => modal.remove();
  modal.querySelector('[data-sx="close"]')!.addEventListener('click', close);
  modal.querySelectorAll<HTMLElement>('[data-sb]').forEach((b) => b.addEventListener('click', () => { close(); void buyProduct(b.dataset.sb as ProductId, after); }));
  modal.querySelector('[data-sx="restore"]')!.addEventListener('click', async () => {
    close();
    const owned = await shop.restore();
    if (owned.size) {
      save.ads = applyOwned(save.ads, owned);
      persist();
      if (save.ads.unlockAll) overlay.querySelector('.menu-top [data-act="store"]')?.remove();
      after();
    }
    showToast(owned.size ? t('shop.restored') : t('shop.nothing'));
  });
}

/** Kilitli durağa dokununca: sıradaki bölümü geç ya da Kaptan Paketi ile hepsini aç (D-90). */
function lockedOffer(after: () => void) {
  const modal = document.createElement('div');
  modal.className = 'rate-modal';
  modal.innerHTML = `<div class="rate-card"><h3>🔒 ${t('menu.level_locked_title')}</h3><p>${t('menu.level_locked')}</p>
    <button class="btn primary" data-o="pack">${t('shop.pack', { price: FALLBACK_PRICE[CAPTAIN_PACK_ID] })}</button>
    <small class="muted">${t('shop.pack_desc')}</small>
    <button class="btn ghost" data-o="no">${t('app.ok')}</button></div>`;
  overlay.appendChild(modal);
  void shop.price(CAPTAIN_PACK_ID).then((p) => {
    const b = modal.querySelector<HTMLElement>('[data-o="pack"]');
    if (p && b) b.textContent = t('shop.pack', { price: p });
  });
  modal.querySelector('[data-o="no"]')!.addEventListener('click', () => modal.remove());
  modal.querySelector('[data-o="pack"]')!.addEventListener('click', () => { modal.remove(); void buyProduct(CAPTAIN_PACK_ID, after); });
}

/** Ayarlar sayfasının alt bölümleri: reklam kaldırma (REQ-036), gizlilik (REQ-037), değerlendirme. */
function extraSettings(): string {
  // D-90: Kaptan Paketi (tüm bölümler + reklamsız) üstte; ayrıca yalnız reklam kaldırma
  const pack = save.ads.unlockAll
    ? `<p class="set-ok">${t('shop.pack_owned')}</p>`
    : `<button class="btn primary shop-pack" data-buy="${CAPTAIN_PACK_ID}">${t('shop.pack', { price: FALLBACK_PRICE[CAPTAIN_PACK_ID] })}</button><small class="muted">${t('shop.pack_desc')}</small>`;
  const ads = save.ads.removeAds
    ? (save.ads.unlockAll ? '' : `<p class="set-ok">${t('shop.owned')}</p>`)
    : `<button class="btn" data-buy="${REMOVE_ADS_ID}">${t('shop.remove', { price: FALLBACK_PRICE[REMOVE_ADS_ID] })}</button><small class="muted">${t('shop.remove_desc')}</small>`;
  const shopHtml = pack + ads;
  return `<section class="set-sec"><h3>${t('shop.section')}</h3>${shopHtml}<button class="btn ghost" data-act="restore">${t('shop.restore')}</button></section>
    <section class="set-sec"><h3>${t('transfer.section')}</h3>
      <button class="btn" data-act="diag">📡 ${t('diag.title')}</button>
      <button class="btn" data-act="tx-make">📤 ${t('transfer.make')}</button>
      <button class="btn" data-act="tx-use">📥 ${t('transfer.use')}</button>
      <small class="muted">${t('transfer.help')}</small></section>
    <section class="set-sec"><h3>${t('privacy.section')}</h3>
      <button class="btn" data-act="policy">${t('privacy.policy')}</button>
      <button class="btn" data-act="terms">${t('privacy.terms')}</button>
      <button class="btn" data-act="consent">${t('privacy.ads_consent')}</button>
      <button class="btn danger" data-act="delete">${t('privacy.delete')}</button></section>
    <section class="set-sec"><h3>${t('settings.more')}</h3>
      <button class="btn" data-act="rate">${t('settings.rate')}</button></section>`;
}

function bindExtraSettings(rerender: () => void) {
  for (const id of PRODUCT_IDS) {
    void shop.price(id).then((p) => {
      const b = overlay.querySelector<HTMLElement>(`[data-buy="${id}"]`);
      if (p && b) b.textContent = t(id === CAPTAIN_PACK_ID ? 'shop.pack' : 'shop.remove', { price: p });
    });
  }
  overlay.querySelectorAll<HTMLElement>('[data-buy]').forEach((b) => b.addEventListener('click', () => void buyProduct(b.dataset.buy as ProductId, rerender)));
  on('restore', async () => {
    const owned = await shop.restore();
    if (owned.size) {
      save.ads = applyOwned(save.ads, owned);
      persist();
      rerender();
    }
    showToast(owned.size ? t('shop.restored') : t('shop.nothing'));
  });
  on('policy', () => void openExternal(PRIVACY_URL));
  on('terms', () => void openExternal(TERMS_URL));
  on('consent', () => {
    if (!admob) return showToast(t('privacy.ads_consent_soon'));
    void admob.showPrivacyOptions().then((shown) => { if (!shown) showToast(t('privacy.ads_consent_none')); });
  });
  on('rate', () => {
    if (isNative()) void openExternal(WRITE_REVIEW_URL);
    else showToast(t('rate.thanks_web'));
  });
  on('delete', () => confirmDelete(rerender));
  on('tx-make', () => makeTransferCode());
  on('diag', connectionTest);
  on('tx-use', () => useTransferCode(rerender));
}

function modalCard(html: string): HTMLElement {
  const modal = document.createElement('div');
  modal.className = 'rate-modal';
  modal.innerHTML = `<div class="rate-card">${html}</div>`;
  overlay.appendChild(modal);
  return modal;
}

const transferError = (reason: string) =>
  reason === 'offline' ? t('board.offline') : /no_code|not.found/i.test(reason) ? t('transfer.no_code') : /expired|deadline/i.test(reason) ? t('transfer.expired') : /too_fast|exhausted/i.test(reason) ? t('transfer.too_fast') : !isNative() ? t('board.phone_only') : t('transfer.failed');

/** Sıralama bağlantı testi (D-109): takılan adımı ve gerçek hatayı gösterir; ekran görüntüsüyle destek alınır. */
function connectionTest() {
  if (!isNative()) return showToast(t('board.phone_only'));
  const modal = modalCard(`<h3>📡 ${t('diag.title')}</h3><div class="diag"></div><p class="muted small" data-x="note">${t('board.loading')}</p><button class="btn" data-x="ok">${t('settings.done')}</button>`);
  modal.querySelector('[data-x="ok"]')!.addEventListener('click', () => modal.remove());
  const list = modal.querySelector('.diag')!;
  let bad = 0;
  void diagnose((r) => {
    if (!r.ok) bad++;
    list.insertAdjacentHTML('beforeend', `<p style="text-align:left;margin:6px 0">${r.ok ? '✅' : '❌'} <b>${t(`diag.${r.step}`)}</b>${r.ok ? '' : `<br><span class="small" style="word-break:break-word">${esc(r.detail)}</span>`}</p>`);
  }).then(() => { modal.querySelector('[data-x="note"]')!.textContent = `${bad ? t('diag.bad') : t('diag.ok')} · v${GAME_VERSION}`; });
}

/** Aktarma kodu oluştur (D-66): bu cihazın ilerlemesi 24 saatliğine sunucuda bekler. */
function makeTransferCode() {
  if (!isNative()) return showToast(t('board.phone_only'));
  const modal = modalCard(`<h3>📤 ${t('transfer.make')}</h3><p class="muted">${t('board.loading')}</p>`);
  void createTransfer(save).then((r) => {
    const card = modal.querySelector('.rate-card')!;
    if (!r.ok) {
      card.innerHTML = `<h3>📤 ${t('transfer.make')}</h3><p>${transferError(r.reason)}</p><button class="btn" data-x="ok">${t('settings.done')}</button>`;
    } else {
      const pretty = `${r.code.slice(0, 4)}-${r.code.slice(4)}`;
      const until = new Date(r.expiresAt).toLocaleString(getLanguage() === 'tr' ? 'tr-TR' : 'en-US', { dateStyle: 'short', timeStyle: 'short' });
      card.innerHTML = `<h3>📤 ${t('transfer.make')}</h3><p class="tx-code">${pretty}</p><p class="muted small">${t('transfer.made', { until })}</p><button class="btn primary" data-x="ok">${t('settings.done')}</button>`;
    }
    card.querySelector('[data-x="ok"]')!.addEventListener('click', () => modal.remove());
  });
}

/** Aktarma kodu gir: onaydan sonra bu cihazdaki ilerlemenin yerine gelen ilerleme yazılır. */
function useTransferCode(rerender: () => void) {
  if (!isNative()) return showToast(t('board.phone_only'));
  const modal = modalCard(`<h3>📥 ${t('transfer.use')}</h3><p class="muted small">${t('transfer.warn')}</p>
    <input id="tx-in" maxlength="9" autocapitalize="characters" autocomplete="off" placeholder="XXXX-XXXX">
    <button class="btn primary" data-x="go" disabled>${t('transfer.go')}</button><button class="btn ghost" data-x="no">${t('shop.cancel')}</button>`);
  const inp = modal.querySelector<HTMLInputElement>('#tx-in')!;
  const go = modal.querySelector<HTMLButtonElement>('[data-x="go"]')!;
  const clean = () => inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  inp.addEventListener('input', () => (go.disabled = clean().length !== 8));
  modal.querySelector('[data-x="no"]')!.addEventListener('click', () => modal.remove());
  go.addEventListener('click', () => {
    go.disabled = true;
    void redeemTransfer(clean()).then((r) => {
      if (!r.ok) {
        go.disabled = false;
        return showToast(transferError(r.reason));
      }
      try {
        const got = migrateSave(r.save);
        got.prompts = { ...got.prompts, privacySeen: true };
        got.ads = { ...got.ads, removeAds: save.ads.removeAds, unlockAll: save.ads.unlockAll };
        save = got;
        persist();
        pushProfile();
        modal.remove();
        showToast(t('transfer.done', { name: save.playerName }));
        rerender();
      } catch {
        showToast(t('transfer.failed'));
      }
    });
  });
}

/** "Verilerimi sil" (REQ-037): yerel kayıt sıfırlanır; sunucu kaydı Firebase bağlanınca deleteMyData ile silinir. */
function confirmDelete(cancel: () => void) {
  const modal = document.createElement('div');
  modal.className = 'rate-modal';
  modal.innerHTML = `<div class="rate-card"><h3>${t('privacy.delete')}</h3><p>${t('privacy.delete_confirm')}</p>
    <button class="btn danger" data-del="yes">${t('privacy.delete_yes')}</button>
    <button class="btn ghost" data-del="no">${t('shop.cancel')}</button></div>`;
  overlay.appendChild(modal);
  modal.querySelector('[data-del="no"]')!.addEventListener('click', () => { modal.remove(); cancel(); });
  modal.querySelector('[data-del="yes"]')!.addEventListener('click', () => {
    modal.remove();
    void deleteRemoteData();
    const fresh = createNewSave(crypto.randomUUID?.() ?? `p-${Date.now()}`);
    fresh.settings.language = save.settings.language;
    fresh.prompts.privacySeen = true;
    save = fresh;
    persist();
    showToast(t('privacy.deleted'));
    homeScreen();
  });
}

/** İlk açılış gizlilik bilgisi (REQ-037): bir kez, dil seçimiyle birlikte. */
function privacyScreen(after: () => void) {
  endSession();
  showRaw(
    `<div class="name-screen privacy-screen">
       <div class="menu-top">${langToggle()}</div>
       ${logoSVG('logo logo-big')}
       <h2>${t('privacy.title')}</h2>
       <ul class="privacy-list"><li>${t('privacy.p1')}</li><li>${t('privacy.p2')}</li><li>${t('privacy.p3')}</li><li>${t('privacy.p4')}</li></ul>
       <p class="muted small">${t('privacy.accept')}</p>
       <div><button class="link-btn" data-act="policy">${t('privacy.policy')}</button> · <button class="link-btn" data-act="terms">${t('privacy.terms')}</button></div>
       <button class="btn primary big" data-act="ok">${t('privacy.ok')}</button>
     </div>`,
    'menu',
  );
  bindLang(() => privacyScreen(after));
  on('policy', () => void openExternal(PRIVACY_URL));
  on('terms', () => void openExternal(TERMS_URL));
  on('ok', () => {
    save.prompts = { ...save.prompts, privacySeen: true };
    persist();
    // izin pencereleri (UMP, ATT) gizlilik bilgisinden hemen sonra
    void admob?.start();
    after();
  });
}

// ---------- Rütbe ve rozetler (D-69) ----------

const careerIdToOrder = new Map(career.map((c) => [c.id, c.order]));
const progressCtx = () => ({ orderOf: (id: string) => careerIdToOrder.get(id), playerShipCount: content.ships.filter((x) => x.role === 'player').length });
const progressed = new WeakSet<Mission>();

/** Bölüm sonunda (bir kez): yeni rozetleri ve rütbe atlamayı kaydet, sırayla göster. */
function progressAfter(m: Mission) {
  if (progressed.has(m)) return;
  progressed.add(m);
  const before = rankFor(starsBefore ?? totalStars(save)).index;
  const fresh = awardBadges(save, [...saveBadges(save, progressCtx()), ...missionBadges(m)]);
  const after = rankFor(totalStars(save));
  save.xp = Object.values(save.bestScores).reduce<number>((a, b) => a + b, 0);
  persist();
  const notes = [
    ...(after.index > before ? [t('rank.up', { rank: t(`rank.${after.rank.key}`) })] : []),
    ...openLiveries(save).filter((id) => !liveriesBefore.includes(id)).map((id) => t('paint.new', { name: t(`paint.${id}`) })),
    ...fresh.map((id) => t('badge.new', { name: t(`badge.${id}`) })),
  ];
  notes.forEach((msg, i) => setTimeout(() => showToast(msg), 900 + i * 2600));
}
/** Bölüm başlarken yıldız toplamı (rütbe atlamayı anlamak için). */
let starsBefore: number | null = null;
let liveriesBefore: string[] = [];

function rankScreen(back: () => void) {
  const stars = totalStars(save);
  const r = rankFor(stars);
  const have = new Set(save.achievements);
  const ladder = RANKS.map((k, i) => `<li class="${i < r.index ? 'past' : i === r.index ? 'now' : ''}"><span>${t(`rank.${k.key}`)}</span>${rankLivery(i) ? `<span class="rk-paint">${swatch(rankLivery(i)!)}${t(`paint.${rankLivery(i)!.id}`)}</span>` : ''}<small>★ ${k.minStars}</small></li>`).join('');
  const badges = BADGES.map((b) => {
    const ok = have.has(b.id);
    return `<li class="${ok ? 'got' : 'locked'}"><span class="bd-ic" aria-hidden="true">${ok ? b.icon : '🔒'}</span><b>${t(`badge.${b.id}`)}</b><small>${t(`badge.${b.id}.how`)}</small>${ok ? `<em class="sr">${t('badge.earned')}</em>` : ''}</li>`;
  }).join('');
  pageShell(
    'rank',
    `<div class="page-body rank-body">
      <h2 class="page-h">${esc(t('menu.captain', { name: save.playerName }))}</h2>
      <div class="rank-card"><span class="rank-ic">⚓</span><div><b>${t(`rank.${r.rank.key}`)}</b><small>★ ${stars} / 297</small>
        <div class="rank-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(r.progress * 100)}"><i style="width:${Math.round(r.progress * 100)}%"></i></div>
        <small>${r.next ? t('rank.next', { rank: t(`rank.${r.next.key}`), n: r.next.minStars - stars }) : t('rank.max')}</small></div></div>
      <h3 class="rank-h">🔥 ${t('streak.title')}</h3>
      <div class="streak-card"><p><b>${t('streak.now', { n: currentStreak(save.daily, todayStr()) })}</b> · ${t('streak.best', { n: save.daily.bestStreak })}</p>
        <ul>${LIVERIES.filter((l) => l.need && 'streak' in l.need).map((l) => `<li class="${liveryOpen(l, save) ? 'got' : ''}">${swatch(l)}<b>${t('streak.days', { n: (l.need as { streak: number }).streak })}</b><small>${t(`paint.${l.id}`)}</small></li>`).join('')}</ul>
        <small class="muted">${t('streak.help')}</small></div>
      <h3 class="rank-h">${t('rank.ladder')}</h3><ol class="rank-ladder">${ladder}</ol>
      <h3 class="rank-h">${t('badge.title')} · ${have.size}/${BADGES.length}</h3><ul class="badges">${badges}</ul>
      <button class="btn back-btn" data-act="rback"><span>←</span>${t('app.back')}</button>
    </div>`,
    () => rankScreen(back),
  );
  on('rback', back);
}

// ---------- Sıralama (D-64) ----------

/** Bu seyir için gönderim durumu (aynı sonuç ekranı yeniden çizilirse tekrar gönderilmez). */
let submitted: { rec: ReplayRecorder; text: string } | null = null;

function boardSlot(ok: boolean): string {
  if (!recorder || !recorderRef) return '';
  const done = submitted?.rec === recorder ? submitted.text : ok ? t('board.sending') : '';
  return `<div class="board-slot"><p class="muted small" id="board-msg">${esc(done)}</p><button class="btn" data-act="board">🏆 ${t('board.title')}</button></div>`;
}

function bindBoard(ok: boolean, total: number, rerender: () => void) {
  const rec = recorder, ref = recorderRef;
  if (!rec || !ref) return;
  on('board', () => leaderboardScreen(boardOf(ref), rerender));
  if (!ok || submitted?.rec === rec) return;
  const setMsg = (text: string) => {
    submitted = { rec, text };
    const el = overlay.querySelector('#board-msg');
    if (el) el.textContent = text;
  };
  if (!isNative()) return setMsg(t('board.phone_only'));
  if (rec.overflow) return setMsg(t('board.too_long'));
  setMsg(t('board.sending'));
  void submitRun(rec.log(), total).then((r) => {
    if (r.ok) setMsg(r.best ? (r.rank ? t('board.rank', { n: r.rank }) : t('board.saved')) : t('board.not_best'));
    // yalnız sunucu kaydı gerçekten reddettiyse "doğrulanamadı" denir; sunucu hatası ayrı söylenir (D-106)
    else setMsg(r.reason === 'offline' ? t('board.offline') : /update_required/.test(r.reason) ? t('board.update') : /^(not_success|score_mismatch)|invalid.argument/i.test(r.reason) ? t('board.rejected') : t('board.server'));
  });
}

const BLOCK_KEY = 'shipmaze.blocked';
function blocked(): string[] {
  try { return JSON.parse(localStorage.getItem(BLOCK_KEY) ?? '[]') as string[]; } catch { return []; }
}
function setBlocked(list: string[]) {
  try { localStorage.setItem(BLOCK_KEY, JSON.stringify(list.slice(-500))); } catch { /* yok say */ }
}

/** D-89: alt çubuktan Sıralama sayfası — günlük görev ya da açılmış bir kariyer bölümü seçilir. */
let boardSel: { kind: 'daily' | 'career'; order: number } | null = null;
function boardPage() {
  const maxOrder = Math.max(1, Math.min(CAREER_COUNT, currentOrder()));
  boardSel ??= { kind: 'daily', order: Math.max(1, maxOrder - 1) };
  boardSel.order = Math.min(maxOrder, Math.max(1, boardSel.order));
  const sel = boardSel;
  const board = sel.kind === 'daily' ? `daily_${todayStr()}` : `career_${sel.order}`;
  const pick = sel.kind === 'career'
    ? `<div class="board-pick"><button class="icon-btn" data-step="-1" ${sel.order <= 1 ? 'disabled' : ''} aria-label="◀">◀</button><span>${esc(boardTitle(board))}</span><button class="icon-btn" data-step="1" ${sel.order >= maxOrder ? 'disabled' : ''} aria-label="▶">▶</button></div>`
    : `<p class="muted small board-sub">${esc(boardTitle(board))}</p>`;
  pageShell('board', `<div class="board-page"><h2>🏆 ${t('board.title')}</h2>
    <div class="seg seg2"><button data-bsel="daily" class="${sel.kind === 'daily' ? 'on' : ''}">📅 ${t('menu.daily')}</button><button data-bsel="career" class="${sel.kind === 'career' ? 'on' : ''}">🧭 ${t('board.career_tab')}</button></div>
    ${pick}<div class="board-list"><p class="muted">${t('board.loading')}</p></div></div>`, boardPage);
  overlay.querySelectorAll<HTMLElement>('[data-bsel]').forEach((b) => b.addEventListener('click', () => { sel.kind = b.dataset.bsel as 'daily' | 'career'; boardPage(); }));
  overlay.querySelectorAll<HTMLElement>('[data-step]').forEach((b) => b.addEventListener('click', () => { sel.order += Number(b.dataset.step); boardPage(); }));
  fillBoard(board, boardPage);
}

/** İlk 50; engellenen oyuncular gizli. Her satırda bildir / engelle (App Store 1.2). */
function leaderboardScreen(board: string, back: () => void) {
  show(`<h2>🏆 ${t('board.title')}</h2><p class="muted small">${esc(boardTitle(board))}</p><div class="board-list"><p class="muted">${t('board.loading')}</p></div><button class="btn ghost" data-act="bback">${t('app.back')}</button>`, 'dim');
  on('bback', back);
  fillBoard(board, () => leaderboardScreen(board, back));
}

function fillBoard(board: string, reopen: () => void) {
  if (!isNative()) {
    overlay.querySelector('.board-list')!.innerHTML = `<p class="muted">${t('board.phone_only')}</p>`;
    return;
  }
  void Promise.all([getBoard(board), import('./services/backend').then((b) => b.signIn())]).then(([rows, me]) => {
    const list = overlay.querySelector('.board-list');
    if (!list) return;
    if (!rows) {
      list.innerHTML = `<p class="muted">${t('board.offline')}</p><button class="btn" data-x="diag">📡 ${t('diag.title')}</button>`;
      list.querySelector('[data-x="diag"]')!.addEventListener('click', connectionTest);
      return;
    }
    const hide = new Set(blocked());
    const vis = rows.filter((r) => !hide.has(r.uid));
    if (!vis.length) { list.innerHTML = `<p class="muted">${t('board.empty')}</p>`; return; }
    list.innerHTML = `<ol class="board">${vis.map((r: BoardEntry, i) => `<li class="${r.uid === me ? 'me' : ''}"><span class="b-rank">${i + 1}</span><span class="b-name">${esc(r.name)}</span><span class="b-score">${r.score}</span><span class="b-time">${r.timeSec.toFixed(1)} sn</span>${r.uid === me ? '<span></span>' : `<button class="b-more" data-uid="${esc(r.uid)}" aria-label="${t('board.more')}">⋯</button>`}</li>`).join('')}</ol>`;
    list.querySelectorAll<HTMLElement>('.b-more').forEach((b) => b.addEventListener('click', () => boardActions(b.dataset.uid!, board, reopen)));
  });
}

function boardActions(uid: string, board: string, rerender: () => void) {
  const modal = document.createElement('div');
  modal.className = 'rate-modal';
  modal.innerHTML = `<div class="rate-card"><h3>${t('board.more')}</h3>
    <button class="btn" data-b="report">🚩 ${t('board.report')}</button>
    <button class="btn" data-b="block">🚫 ${t('board.block')}</button>
    <button class="btn ghost" data-b="no">${t('shop.cancel')}</button></div>`;
  overlay.appendChild(modal);
  const close = () => modal.remove();
  modal.querySelector('[data-b="no"]')!.addEventListener('click', close);
  modal.querySelector('[data-b="report"]')!.addEventListener('click', () => {
    close();
    void reportName(uid, board).then((ok) => showToast(ok ? t('board.reported') : t('board.offline')));
  });
  modal.querySelector('[data-b="block"]')!.addEventListener('click', () => {
    close();
    setBlocked([...blocked(), uid]);
    showToast(t('board.blocked'));
    rerender();
  });
}

function boardTitle(board: string): string {
  if (board.startsWith('daily_')) return t('board.daily', { date: board.slice(6) });
  const n = Number(board.slice(7));
  return t('board.career', { n, title: loc(careerLevel(n, content).level.title) });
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
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Sonsuz Deniz etabı: her etap yeni tohum, zorluk etapla artar; gemi açılmış gemilerden. */
function endlessLeg(leg: number): { level: LevelConfig; map: MapConfig } {
  const seed = (Math.random() * 2 ** 31) >>> 0;
  const owned = content.ships.filter((s) => s.role === 'player' && shipUnlocked(s));
  const ship = owned[seed % owned.length]!;
  const b = buildCustom({ id: `endless_${seed}`, title: { tr: `Sonsuz Deniz · ${leg}. etap`, en: `Endless Sea · leg ${leg}` }, seed, difficulty: 10 + (leg - 1) * 7, shipId: ship.id }, catalog());
  return { level: b.level, map: b.map };
}

/** Günlük görev (paylaşılan kod; sunucu da aynısını kurar). */
function dailyMission(date: string): { level: LevelConfig; map: MapConfig } {
  return buildDaily(date, GAME_VERSION, content.ships);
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
  startMission(dailyMission(date), { kind: 'daily', date });
}

function startLevel(order: number) {
  mode = { kind: 'career' };
  startMission(careerLevel(order, content), { kind: 'career', order });
}

/** Sıralama tablosu kimliği: kariyer bölümü ya da günün görevi. */
const boardOf = (ref: LevelRef) => (ref.kind === 'career' ? `career_${ref.order}` : `daily_${ref.date}`);
/** Son seyrin kaydı (yalnız kariyer ve günlük görevde). */
let recorder: ReplayRecorder | null = null;
let recorderRef: LevelRef | null = null;

function startMission(lm: { level: LevelConfig; map: MapConfig }, ref?: LevelRef) {
  endSession();
  // dokunur dokunmaz tepki (D-75): önce "hazırlanıyor" katmanı çizilsin, sahne kurulumu bir sonraki karede
  show(`<div class="loading"><span class="loading-ic">⚓</span><p>${esc(loc(lm.level.title))}</p></div>`, 'dim');
  const token = ++missionToken;
  requestAnimationFrame(() => setTimeout(() => { if (token === missionToken) buildMission(lm, ref); }, 0));
}
let missionToken = 0;

function buildMission(lm: { level: LevelConfig; map: MapConfig }, ref?: LevelRef) {
  hide();
  audio.stopMenuMusic();
  current = lm;
  const { level, map } = lm;
  const ship = shipById(level.shipIds[0]!);
  recorderRef = ref ?? null;
  starsBefore = totalStars(save);
  liveriesBefore = openLiveries(save);
  recorder = ref ? new ReplayRecorder(ref, ship.id, GAME_VERSION) : null;
  try {
    session = new GameSession({
      recorder: recorder ?? undefined,
      root: gameRoot,
      level,
      ship,
      map,
      catalog: catalog(),
      settings: save.settings,
      livery: activeLivery(save),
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
     <button class="btn" data-act="levels">${t('pause.menu')}</button>`,
    'dim',
  );
  const resume = () => {
    hide();
    session?.resume();
  };
  on('resume', resume);
  on('restart', () => (current ? startMission(current, recorderRef ?? undefined) : startLevel(level.order)));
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

/** Sonuç ekranından çıkış: gerekiyorsa önce geçiş reklamı (doğal ara, REQ-034). */
function leaveResult(careerOrder: number | null, go: () => void) {
  if (!shouldShowInterstitial(save.ads, { careerOrder })) return go();
  void ads.showInterstitial().then((shown) => {
    if (shown) {
      save.ads = afterInterstitial(save.ads);
      persist();
    }
    go();
  });
}

/** Kaza/batma sonrası "devam et" düğmesi (D-31). Görev izin vermiyorsa boş. */
function reviveButton(m: Mission): string {
  if (!m.canRevive() || !session) return '';
  const label = continueNeedsAd(save.ads) ? t('result.revive_ad') : t('result.revive_free');
  // D-91: reklamsız devam için küçük, göze batmayan bir bağlantı (reklam kaldırılmadıysa)
  const noAds = continueNeedsAd(save.ads) ? `<button class="link-btn revive-noads" data-act="noads">${t('result.revive_noads', { price: FALLBACK_PRICE[REMOVE_ADS_ID] })}</button>` : '';
  return `<button class="btn primary revive" data-act="revive">${label}</button><p class="muted small">${t('result.revive_note')}</p>${noAds}`;
}

function bindRevive() {
  const link = overlay.querySelector<HTMLElement>('[data-act="noads"]');
  if (link) void shop.price(REMOVE_ADS_ID).then((p) => { if (p) link.textContent = t('result.revive_noads', { price: p }); });
  on('noads', () => void buyProduct(REMOVE_ADS_ID, () => {
    const b = overlay.querySelector<HTMLElement>('[data-act="revive"]');
    if (b) b.textContent = t('result.revive_free');
    overlay.querySelector('[data-act="noads"]')?.remove();
  }));
  on('revive', () => {
    const go = () => { if (session?.revive()) hide(); };
    if (!continueNeedsAd(save.ads)) return go();
    void ads.showRewarded().then((r) => {
      if (rewardGranted(r)) go();
      // reklam bulunamadıysa (dolum yok / çevrimdışı) oyuncu cezalandırılmaz
      else if (r === 'unavailable') { showToast(t('ad.unavailable')); go(); }
      else showToast(t('ad.no_reward'));
    });
  });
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
    save.ads = countCompletedLevel(save.ads);
    persist();
  }
  const next = lv.order < CAREER_COUNT ? lv.order + 1 : null;
  progressAfter(m);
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
     ${boardSlot(ok)}
     ${ok && next ? `<button class="btn primary" data-act="next">${t('result.next')}</button>` : ''}
     ${ok ? '' : reviveButton(m)}
     <button class="btn ${ok && next ? '' : m.canRevive() ? '' : 'primary'}" data-act="retry">${t('result.retry')}</button>
     <button class="btn ghost" data-act="levels">${t('result.menu')}</button>`,
    'dim',
  );
  bindBoard(ok, score.total, () => resultScreen(m));
  on('next', () => leaveResult(lv.order, () => playLevel(next!)));
  on('retry', () => leaveResult(lv.order, () => startLevel(lv.order)));
  on('levels', () => leaveResult(lv.order, homeScreen));
  bindRevive();
  if (ok && lv.order >= RATE_AFTER_LEVEL) setTimeout(maybeAskRating, 900);
}

/** Günlük görev sonucu: seri ve sıradaki ödül. */
function streakLine(): string {
  const n = currentStreak(save.daily, todayStr());
  const next = nextStreakReward(save);
  const goal = next && n < next.days ? `<small>${t('streak.next', { n: next.days - n, name: t(`paint.${next.livery.id}`) })}</small>` : '';
  return `<p class="unlock streak-line">🔥 ${t('streak.now', { n })}${goal}</p>`;
}

/** Sonsuz Deniz / Günlük Görev sonuç ekranı. */
function modeResultScreen(m: Mission) {
  const ok = m.status === 'success';
  const score = scoreMission(m);
  const md = mode;
  if (ok) {
    save.ads = countCompletedLevel(save.ads);
    persist();
  }
  let head = '', buttons = '';
  let nextLeg: (() => void) | null = null;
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
    nextLeg = () => startEndless(md.leg + 1, total);
  } else if (md.kind === 'daily') {
    if (ok) {
      const same = save.daily.date === md.date;
      const best = Math.max(same ? save.daily.best : 0, score.total);
      const stars = Math.max(same ? save.daily.stars : 0, score.stars) as 0 | 1 | 2 | 3;
      save.daily = completeDaily({ ...save.daily, date: md.date, best, stars }, md.date);
      persist();
      refreshReminders();
    }
    head = `<p class="muted">${t('result.daily_best', { n: save.daily.date === md.date ? save.daily.best : 0 })}</p><p class="muted small">${t('daily.same_for_all')}</p>${ok ? streakLine() : ''}${boardSlot(ok)}`;
    buttons = `<button class="btn primary" data-act="retry">${t('result.retry')}</button><button class="btn ghost" data-act="home">${t('result.menu')}</button>`;
  }
  progressAfter(m);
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
     ${ok ? '' : reviveButton(m)}
     ${buttons}`,
    'dim',
  );
  if (md.kind === 'daily') bindBoard(ok, score.total, () => modeResultScreen(m));
  if (md.kind === 'daily' && ok) setTimeout(maybeAskReminder, 1600);
  if (nextLeg) { const go = nextLeg; on('cont', () => leaveResult(null, go)); }
  on('again', () => leaveResult(null, () => startEndless(1, 0)));
  on('retry', () => leaveResult(null, () => current && startMission(current, recorderRef ?? undefined)));
  on('home', () => leaveResult(null, homeScreen));
  bindRevive();
}

function endSession() {
  missionToken++;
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

// harita resimleri ve doğa modelleri açılışta yüklenmeye başlar (menü haritası beklemesin, D-48)
if (save.prompts.privacySeen && !save.ads.removeAds) void admob?.start();
awardBadges(save, saveBadges(save, progressCtx()));
function applyA11y() {
  largeText = save.settings.largeText;
  document.documentElement.classList.toggle('cb-shapes', save.settings.colorBlindShapes);
  applyUiScale();
}
applyA11y();
refreshReminders();
// açılışta App Store'dan reklamsız hakkı (yeniden kurulum / başka cihaz) sessizce kontrol edilir (D-71)
void nativeShop?.check().then((owned) => {
  const next = applyOwned(save.ads, owned);
  if (next.removeAds !== save.ads.removeAds || next.unlockAll !== save.ads.unlockAll) {
    save.ads = next;
    persist();
  }
});
const pushProfile = () => void syncProfile({ name: save.playerName, version: GAME_VERSION, removeAds: save.ads.removeAds });
if (save.prompts.privacySeen && save.playerName) pushProfile();
void chartSprites();
void chartManifest();
// geliştirici aracı (D-58): ?chartgen=1 ile karoları 3× çizip WebP olarak döndürür (tools/render-chart.py)
let texP: Promise<ChartTextures> | null = null;
/** D-59: yalnız geliştirici aracında, vite dev sunucusundan tools/tex/*.jpg (Poly Haven, CC0) */
function chartTextures(): Promise<ChartTextures> {
  const one = (name: string) => new Promise<ChartTex>((res, rej) => {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const g = c.getContext('2d')!; g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const s = [0, 0, 0]; for (let q = 0; q < d.length; q += 4) { s[0]! += d[q]!; s[1]! += d[q + 1]!; s[2]! += d[q + 2]!; }
      const n = d.length / 4;
      res({ w: c.width, h: c.height, d, mean: [s[0]! / n, s[1]! / n, s[2]! / n] });
    };
    im.onerror = rej; im.src = `/tools/tex/${name}.jpg`;
  });
  return (texP ??= Promise.all(['aerial_beach_01', 'leafy_grass', 'grass_ground', 'aerial_ground_rock'].map(one)).then(([sand, grass, forest, rock]) => ({ sand: sand!, grass: grass!, forest: forest!, rock: rock! })));
}
if (params.get('chartgen') === '1') {
  const w = window as unknown as Record<string, unknown>;
  w.__chartSig = chartSig();
  w.__chartCount = Math.ceil(MAP_H / TILE_H);
  w.__chartTile = async (i: number) => {
    const sp = await chartSprites();
    const nodes = Array.from({ length: CAREER_COUNT }, (_, k) => mapPos(k + 1));
    const bandOf = (y: number) => {
      const n = Math.round((MAP_H - 50 - y) / MAP_STEP) + 1;
      return n >= 51 && n <= 70 ? 'night' : n >= 71 && n <= 90 ? 'storm' : n >= 91 ? 'gold' : 'day';
    };
    return careerChartTile(MAP_W, MAP_H, mapPathSamples(), nodes, bandOf, i, 3, sp, 3, await chartTextures()).toDataURL('image/webp', 0.86);
  };
}
void import('./ui/nature3d').then((m) => m.loadNature());
homeScreen();
