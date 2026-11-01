import { defaultConfig, TICK_RATE } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { pickQuality } from '../game/graphics';
import { QUALITY } from '../render/quality';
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
import { VERSION } from './version';
import { arenaThumb } from './arenaThumb';
import { MenuPreview } from './menuPreview';
import { xpBadgeHtml } from './xpLine';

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
  return NAMES[level.id] ?? level.name ?? level.id;
}

function goTo(levelId: string, bot?: string, aim?: string, mode?: string): void {
  const botPart = bot ? `&bot=${encodeURIComponent(bot)}` : '';
  const aimPart = aim ? `&aim=${encodeURIComponent(aim)}` : '';
  const modePart = mode ? `&mode=${encodeURIComponent(mode)}` : '';
  window.location.href = `?level=${encodeURIComponent(levelId)}${modePart}${botPart}${aimPart}`;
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
const MODE_KEY = 'kickflip.menuMode';
const RANDOM_KEY = 'kickflip.randomMap';
const BOT_LEVELS = ['easy', 'medium', 'hard', 'insane'] as const;
const MODES = ['duel', 'brawl', 'practice'] as const;
/** The map tile that picks one at random when Play is pressed. */
const RANDOM = 'random';
type MenuMode = (typeof MODES)[number];
/** Set once the guide was opened: until then it carries a "new" badge. */
const GUIDE_SEEN_KEY = 'kickflip.guideSeen';
/** Map card accent per arena mood. */
const MOOD_COLORS: Record<string, string> = {
  Noon: '#ffc94a',
  Sunset: '#ff8a4a',
  Dusk: '#8aa4ff',
  Haze: '#9fc0d0',
};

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
  <div class="menu-row online-row">
    <div class="menu-row-text"><b>Versus a friend</b><small>Private room with a six-digit code</small></div>
    <div class="menu-online">
      <button class="seg-button" data-click="create">Create</button>
      <input class="online-code-input" inputmode="numeric" maxlength="6" placeholder="Code" aria-label="Room code">
      <button class="seg-button" data-click="join">Join</button>
    </div>
  </div>`;

function courseMeta(level: LevelDef, records: RecordStore): string {
  const course = level.course;
  if (!course) return '';
  const best = records.load(level);
  const gold = `gold ${course.medals.gold} s`;
  if (!best) return `Time trial · no time yet · ${gold}`;
  const medal = medalFor(best.ticks / TICK_RATE, course.medals);
  const badge = medal ? ` <span class="medal-badge ${medal}">${medal}</span>` : '';
  return `Time trial · best ${formatTicks(best.ticks)}${badge} · ${gold}`;
}

function title(level: string): string {
  return `${level.charAt(0).toUpperCase()}${level.slice(1)}`;
}

function arenaCards(): string {
  const cards = ARENAS.map((a) => {
    const [w, d] = footprint(a.level);
    const mood = MOOD_COLORS[a.mood] ?? '#ffc94a';
    return `<button class="arena-card" data-arena="${a.level.id}" style="--mood:${mood}">
        <img alt="" src="${arenaThumb(a.level, mood)}">
        <b>${a.name}</b><small>${a.size} · ${w}×${d} m</small>
      </button>`;
  });
  cards.push(`<button class="arena-card random" data-arena="${RANDOM}" style="--mood:#c9c2b2">
      <span class="random-mark">?</span>
      <b>Random</b><small>Any arena</small>
    </button>`);
  return cards.join('');
}

/** The modes in the left column; Team Deathmatch shows as coming (room for it, v3 M28). */
const MODE_CARDS: { mode: MenuMode | null; name: string; text: string; color: string }[] = [
  { mode: 'duel', name: 'Duel', text: '1 vs 1 against a bot', color: '#ffc94a' },
  { mode: 'brawl', name: 'Brawl', text: 'Free for all · first to 20', color: '#ff6a3d' },
  { mode: null, name: 'Team Deathmatch', text: '4 vs 4', color: '#5fb4ff' },
  { mode: 'practice', name: 'Practice', text: 'Playground · time trials · aim', color: '#8fe07a' },
];

function practicePane(records: RecordStore): string {
  const courses = Object.values(levels).filter((l) => l.course);
  return `
    <button class="menu-row link" data-level="${playground.id}">
      <span class="menu-row-text"><b>Playground</b><small>Free movement, recoil jumps, targets</small></span>
      <span class="menu-chevron">›</span>
    </button>
    ${courses
      .map(
        (l) => `<button class="menu-row link" data-level="${l.id}">
          <span class="menu-row-text"><b>${levelName(l)}</b><small>${courseMeta(l, records)}</small></span>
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
    </div>`;
}

/**
 * Main menu (SPEC M6; v2 M27 rebuilt like Valorant and CoD): the selected arena turns
 * slowly behind everything. A slim top bar (brand, Play / Locker / How to play / Settings,
 * the player's level); the game modes in a column on the left; along the bottom the
 * selected mode's maps as tiles with a top-down picture (and Random), the difficulty and
 * one big Play button that says what it starts. Practice lists its entries instead. One
 * page, no back buttons; new modes and screens get their place in the column and the bar.
 */
export function startMainMenu(root: HTMLElement): void {
  const records = new RecordStore();
  let arena = load(ARENA_KEY, (v) => ARENAS.some((a) => a.level.id === v), 'duel-1');
  let bot = load(BOT_KEY, (v) => (BOT_LEVELS as readonly string[]).includes(v), 'medium');
  let mode = load(MODE_KEY, (v) => (MODES as readonly string[]).includes(v), 'duel') as MenuMode;
  let random = load(RANDOM_KEY, () => true, '') === '1';
  const kills = defaultConfig.rules.brawlKills;
  const info = (): ArenaInfo =>
    ARENAS.find((a) => a.level.id === arena) ?? (ARENAS[0] as ArenaInfo);

  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas menu-canvas';
  root.insertBefore(canvas, root.firstChild);
  const menu = document.createElement('div');
  menu.className = 'menu-screen main-menu mm';
  menu.innerHTML = `
    <div class="mm-fade"></div>
    <div class="mm-shade"></div>
    <header class="mm-top">
      <div class="mm-brand"><b>RECOIL</b><small>Every shot moves you.</small></div>
      <nav class="mm-nav">
        <button class="mm-tab active" data-click="play-tab">Play</button>
        <button class="mm-tab" data-click="locker">Locker</button>
        <button class="mm-tab" data-click="guide">How to play${guideSeen() ? '' : ' <span class="new-badge">new</span>'}</button>
        <button class="mm-tab" data-click="settings">Settings</button>
      </nav>
      <div class="mm-player">${xpBadgeHtml()}</div>
    </header>
    <aside class="mm-side">
      <h3>Game mode</h3>
      <div class="mode-cards">${MODE_CARDS.map((m) =>
        m.mode
          ? `<button class="mode-card" data-mode="${m.mode}" style="--mode:${m.color}"><b>${m.name}</b><small>${m.text}</small></button>`
          : `<button class="mode-card soon" disabled style="--mode:${m.color}"><b>${m.name}</b><small>${m.text}</small><i>Soon</i></button>`,
      ).join('')}</div>
      ${onlineEnabled() ? ONLINE_ROW : ''}
    </aside>
    <section class="mm-practice" data-view="practice"><h3>Practice</h3>${practicePane(records)}</section>
    <aside class="arena-info" data-view="fight"></aside>
    <footer class="mm-bottom" data-view="fight">
      <div class="mm-maps"><h3>Map</h3><div class="arena-cards">${arenaCards()}</div></div>
      <div class="mm-launch">
        <h3>Bot difficulty</h3>
        <div class="segmented bot-levels">${BOT_LEVELS.map(
          (l) =>
            `<button class="seg-button${l === 'insane' ? ' insane' : ''}" data-bot="${l}">${title(l)}</button>`,
        ).join('')}</div>
        <button class="menu-button primary play-button" data-click="play">
          <span class="play-main">Play</span><small class="play-sub"></small>
        </button>
      </div>
    </footer>
    <div class="mm-version">${VERSION}</div>`;
  root.appendChild(menu);
  const infoEl = menu.querySelector('.arena-info') as HTMLElement;
  const playMain = menu.querySelector('.play-main') as HTMLElement;
  const playSub = menu.querySelector('.play-sub') as HTMLElement;

  const quality = QUALITY[pickQuality(loadSettings().quality, false)];
  const preview = new MenuPreview(canvas, menu.querySelector('.mm-fade') as HTMLElement, quality);

  /** Everything that depends on the mode, the arena and the difficulty. */
  const describe = (): void => {
    const a = info();
    const brawl = mode === 'brawl';
    const where = random ? 'Random arena' : a.name;
    playMain.textContent = brawl ? 'Play Brawl' : 'Play Duel';
    playSub.textContent = brawl
      ? `${where} · ${random ? 'bots by arena' : `you + ${a.brawlBots} bots`} · first to ${kills}`
      : `${where} · 1 vs 1 · ${title(bot)} bot`;
    menu.querySelectorAll<HTMLElement>('[data-mode]').forEach((el) => {
      el.classList.toggle('active', el.dataset.mode === mode);
    });
    menu.querySelectorAll<HTMLElement>('[data-view]').forEach((el) => {
      el.hidden = (el.dataset.view === 'practice') !== (mode === 'practice');
    });
    menu.querySelectorAll<HTMLElement>('[data-arena]').forEach((el) => {
      const on = random ? el.dataset.arena === RANDOM : el.dataset.arena === arena;
      el.classList.toggle('active', on);
    });
    menu.querySelectorAll<HTMLElement>('[data-bot]').forEach((el) => {
      el.classList.toggle('active', el.dataset.bot === bot);
    });
    const online = menu.querySelector<HTMLElement>('.online-row');
    if (online) online.hidden = mode !== 'duel';
  };
  const showArena = (): void => {
    const a = info();
    preview.show(a.level);
    const [w, d] = footprint(a.level);
    infoEl.innerHTML = `
      <div class="arena-tag">${a.size} · ${w} × ${d} m · ${a.mood}</div>
      <div class="arena-name">${a.name}</div>
      <p>${a.blurb}</p>`;
    infoEl.classList.remove('enter');
    void infoEl.offsetWidth;
    infoEl.classList.add('enter');
    describe();
  };
  const play = (): void => {
    const pool = ARENAS.map((x) => x.level.id);
    const id = random ? (pool[Math.floor(Math.random() * pool.length)] ?? arena) : arena;
    goTo(id, bot, undefined, mode === 'brawl' ? 'brawl' : undefined);
  };
  showArena();
  // Meanwhile every arena gets ready in the background: a later switch is instant.
  preview.warm(
    ARENAS.map((a) => a.level),
    quality.lightTexel,
  );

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
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!el || el.disabled) return;
    if (el.dataset.mode) {
      mode = el.dataset.mode as MenuMode;
      store(MODE_KEY, mode);
      describe();
    } else if (el.dataset.arena === RANDOM) {
      random = true;
      store(RANDOM_KEY, '1');
      describe();
    } else if (el.dataset.arena) {
      random = false;
      store(RANDOM_KEY, '');
      if (el.dataset.arena !== arena) {
        arena = el.dataset.arena;
        store(ARENA_KEY, arena);
        showArena();
      } else describe();
    } else if (el.dataset.bot) {
      bot = el.dataset.bot;
      store(BOT_KEY, bot);
      describe();
    } else if (el.dataset.click === 'play') play();
    else if (el.dataset.level) goTo(el.dataset.level, undefined, el.dataset.aim);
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

  const frame = (now: number): void => {
    // Behind the guide, the locker or the settings the backdrop rests (they have their own).
    if (!menu.hidden) preview.render(now);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
