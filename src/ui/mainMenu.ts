import { TICK_RATE } from '../sim/config';
import type { LevelDef } from '../sim/types';
import type { RenderContext } from '../render/scene';
import { createGameRenderContext } from '../game/graphics';
import { useLevelTheme } from '../render/style';
import { levels } from '../levels';
import { ARENAS, footprint, type ArenaInfo } from '../levels/arenas';
import { playground } from '../levels/playground';
import { medalFor, RecordStore } from '../game/records';
import { loadSettings, saveSettings } from '../game/settings';
import { formatTicks } from './raceHud';
import { onlineEnabled } from '../net/client/serverUrl';
import { Guide } from './guide';
import { Locker } from './locker';
import { SettingsMenu } from './settingsMenu';

const NAMES: Record<string, string> = {
  playground: 'Playground',
  'course-1': 'Course 1',
  'duel-1': 'Plaza',
  'duel-2': 'Twin Spires',
  'duel-3': 'Sky Crown',
  foundry: 'Foundry',
  'test-room': 'Test room',
  'aim-range': 'Aim training',
};

export function levelName(level: LevelDef): string {
  return NAMES[level.id] ?? level.id;
}

function goTo(levelId: string, bot?: string, aim?: string): void {
  const botPart = bot ? `&bot=${encodeURIComponent(bot)}` : '';
  const aimPart = aim ? `&aim=${encodeURIComponent(aim)}` : '';
  window.location.href = `?level=${encodeURIComponent(levelId)}${botPart}${aimPart}`;
}

/** Opens an online game; keeps `server`, `lag` and `jitter` from the menu's URL. */
function goOnline(room: string): void {
  const params = new URLSearchParams({ online: room });
  const current = new URLSearchParams(window.location.search);
  for (const key of ['server', 'lag', 'jitter']) {
    const value = current.get(key);
    if (value !== null) params.set(key, value);
  }
  window.location.href = `?${params.toString()}`;
}

const ARENA_KEY = 'kickflip.arena';
const BOT_KEY = 'kickflip.botLevel';
const BOT_LEVELS = ['easy', 'medium', 'hard', 'insane'] as const;
/** Set once the guide was opened: until then it carries a "new" badge. */
const GUIDE_SEEN_KEY = 'kickflip.guideSeen';

function load(key: string, ok: (v: string) => boolean, fallback: string): string {
  try {
    const v = localStorage.getItem(key);
    if (v !== null && ok(v)) return v;
  } catch {
    // Storage blocked.
  }
  return fallback;
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered.
  }
}

function guideSeen(): boolean {
  return load(GUIDE_SEEN_KEY, () => true, '') === '1';
}

const ONLINE_ROW = `
  <div class="menu-row">
    <div class="menu-row-text"><b>Versus a friend</b><small>Private room with a six-digit code</small></div>
    <div class="menu-online">
      <button class="seg-button" data-click="create">Create</button>
      <input class="online-code-input" inputmode="numeric" maxlength="6" placeholder="Code" aria-label="Room code">
      <button class="seg-button" data-click="join">Join</button>
    </div>
  </div>`;

function courseMeta(level: LevelDef, records: RecordStore): string {
  const best = records.load(level);
  if (!best || !level.course) return `${levelName(level)} · no time yet`;
  const medal = medalFor(best.ticks / TICK_RATE, level.course.medals);
  const badge = medal ? ` <span class="medal-badge ${medal}">${medal}</span>` : '';
  return `${levelName(level)} · best ${formatTicks(best.ticks)}${badge}`;
}

function title(level: string): string {
  return `${level.charAt(0).toUpperCase()}${level.slice(1)}`;
}

/**
 * Main menu (SPEC M6, redesigned in M21): the selected duel arena turns slowly behind the
 * menu in its own light, its name and facts on the right. Duel first (arena, difficulty,
 * play), practice below, how to play / locker / settings as links.
 */
export function startMainMenu(root: HTMLElement): void {
  const records = new RecordStore();
  const courses = Object.values(levels).filter((l) => l.course);
  let arena = load(ARENA_KEY, (v) => ARENAS.some((a) => a.level.id === v), 'duel-1');
  let bot = load(BOT_KEY, (v) => (BOT_LEVELS as readonly string[]).includes(v), 'medium');
  const info = (): ArenaInfo =>
    ARENAS.find((a) => a.level.id === arena) ?? (ARENAS[0] as ArenaInfo);

  const menu = document.createElement('div');
  menu.className = 'menu-screen main-menu';
  menu.innerHTML = `
    <div class="menu-panel main-panel">
      <header class="menu-title">
        <h1>RECOIL</h1>
        <p class="menu-tagline">Every shot moves you.</p>
      </header>
      <section class="menu-section">
        <h3>Duel versus bot</h3>
        <div class="arena-cards">${ARENAS.map(
          (a) => `<button class="arena-card" data-arena="${a.level.id}">
              <b>${a.name}</b><small>${a.size}</small>
            </button>`,
        ).join('')}</div>
        <div class="bot-row">
          <div class="segmented bot-levels">${BOT_LEVELS.map(
            (l) =>
              `<button class="seg-button${l === 'insane' ? ' insane' : ''}" data-bot="${l}">${title(l)}</button>`,
          ).join('')}</div>
          <button class="menu-button primary play-button" data-click="play">Play</button>
        </div>
        ${onlineEnabled() ? ONLINE_ROW : ''}
      </section>
      <section class="menu-section">
        <h3>Brawl</h3>
        <div class="menu-row">
          <div class="menu-row-text"><b>Everyone against everyone</b><small>You and 6 bots, first to 20 kills</small></div>
          <div class="segmented">
            <button class="seg-button" data-click="brawl" data-brawl="foundry">Foundry</button>
            <button class="seg-button" data-click="brawl" data-brawl="duel-3">Sky Crown</button>
          </div>
        </div>
      </section>
      <section class="menu-section">
        <h3>Practice</h3>
        <button class="menu-row link" data-level="${playground.id}">
          <span class="menu-row-text"><b>Playground</b><small>Free movement, recoil jumps, targets</small></span>
          <span class="menu-chevron">›</span>
        </button>
        ${courses
          .map(
            (l) => `<button class="menu-row link" data-level="${l.id}">
              <span class="menu-row-text"><b>Time trial</b><small>${courseMeta(l, records)}</small></span>
              <span class="menu-chevron">›</span>
            </button>`,
          )
          .join('')}
        <div class="menu-row">
          <div class="menu-row-text"><b>Aim training</b><small>30-second warm-up rounds</small></div>
          <div class="segmented">
            <button class="seg-button" data-level="aim-range" data-aim="flick">Flick</button>
            <button class="seg-button" data-level="aim-range" data-aim="tracking">Tracking</button>
          </div>
        </div>
      </section>
      <nav class="menu-links">
        <button class="menu-link" data-click="guide">How to play${guideSeen() ? '' : ' <span class="new-badge">new</span>'}</button>
        <button class="menu-link" data-click="locker">Locker</button>
        <button class="menu-link" data-click="settings">Settings</button>
      </nav>
      <footer class="menu-bottom">
        <span>Mouse &amp; keyboard · Esc pauses</span>
        <span class="menu-version">v1.0</span>
      </footer>
    </div>
    <aside class="arena-info"></aside>`;
  root.appendChild(menu);
  const infoEl = menu.querySelector('.arena-info') as HTMLElement;

  // The arena preview: a canvas per arena look (its own light), cross-faded on a change.
  let ctx: RenderContext | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let shownAt = performance.now();
  let radius = 60;
  const showArena = (): void => {
    const a = info();
    useLevelTheme(a.level);
    const next = document.createElement('canvas');
    next.className = 'game-canvas menu-canvas';
    root.insertBefore(next, root.firstChild);
    const nextCtx = createGameRenderContext(next, a.level, loadSettings().quality, false);
    nextCtx.setFog(90, 320);
    if (ctx && canvas) {
      const old = canvas;
      const oldCtx = ctx;
      old.classList.add('leaving');
      root.appendChild(old); // fades out on top of the new one
      root.appendChild(menu);
      setTimeout(() => {
        oldCtx.dispose();
        old.remove();
      }, 700);
    }
    ctx = nextCtx;
    canvas = next;
    shownAt = performance.now();
    const [w, d] = footprint(a.level);
    radius = Math.max(w, d) * 0.62 + 18;
    menu.querySelectorAll<HTMLElement>('[data-arena]').forEach((el) => {
      el.classList.toggle('active', el.dataset.arena === arena);
    });
    infoEl.innerHTML = `
      <div class="arena-tag">${a.size} · ${w} × ${d} m · ${a.mood}</div>
      <div class="arena-name">${a.name}</div>
      <p>${a.blurb}</p>`;
    infoEl.classList.remove('enter');
    void infoEl.offsetWidth;
    infoEl.classList.add('enter');
  };
  const showBot = (): void => {
    menu.querySelectorAll<HTMLElement>('[data-bot]').forEach((el) => {
      el.classList.toggle('active', el.dataset.bot === bot);
    });
  };
  showArena();
  showBot();
  window.addEventListener('resize', () => ctx?.resize());

  const settingsMenu = new SettingsMenu(root, loadSettings(), saveSettings, () => {
    settingsMenu.setVisible(false);
    menu.hidden = false;
  });
  const guide = new Guide(root, () => {
    guide.setVisible(false);
    menu.hidden = false;
  });
  const locker = new Locker(root, () => {
    locker.setVisible(false);
    menu.hidden = false;
  });
  menu.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!el) return;
    if (el.dataset.arena) {
      if (el.dataset.arena === arena) return;
      arena = el.dataset.arena;
      store(ARENA_KEY, arena);
      showArena();
    } else if (el.dataset.bot) {
      bot = el.dataset.bot;
      store(BOT_KEY, bot);
      showBot();
    } else if (el.dataset.click === 'play') goTo(arena, bot);
    else if (el.dataset.click === 'brawl' && el.dataset.brawl) {
      window.location.href = `?level=${el.dataset.brawl}&mode=brawl&bot=${encodeURIComponent(bot)}`;
    } else if (el.dataset.level) goTo(el.dataset.level, undefined, el.dataset.aim);
    else if (el.dataset.click === 'create') goOnline('create');
    else if (el.dataset.click === 'join') {
      const code = (menu.querySelector('.online-code-input') as HTMLInputElement).value.trim();
      if (/^\d{6}$/.test(code)) goOnline(code);
    } else if (el.dataset.click === 'settings') {
      menu.hidden = true;
      settingsMenu.setVisible(true);
    } else if (el.dataset.click === 'guide') {
      menu.hidden = true;
      guide.setVisible(true);
      el.querySelector('.new-badge')?.remove();
      store(GUIDE_SEEN_KEY, '1');
    } else if (el.dataset.click === 'locker') {
      menu.hidden = true;
      locker.setVisible(true);
    }
  });

  // A slow cinematic orbit; a new arena flies in from further out and higher up.
  const start = performance.now();
  const frame = (now: number): void => {
    if (ctx) {
      const { camera } = ctx;
      const a = ((now - start) / 1000) * 0.05;
      const fly = Math.max(0, 1 - (now - shownAt) / 1800);
      const ease = fly * fly * (3 - 2 * fly);
      const r = radius * (1 + 0.6 * ease);
      const y = radius * 0.36 + 18 * ease + Math.sin(a * 2) * 2;
      camera.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
      // Look a little left of the arena: it shows to the right of the menu panel.
      const shift = radius * 0.32;
      camera.lookAt(-Math.cos(a) * shift, 2, Math.sin(a) * shift);
      ctx.updateScenery(now / 1000);
      ctx.render([]);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
