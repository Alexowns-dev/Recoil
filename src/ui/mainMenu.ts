import { MAP_THUMBS } from './mapThumbs';
import { bootDone } from './boot';
import { ARENA_ROUND_SECONDS, defaultConfig } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { pickQuality } from '../game/graphics';
import { QUALITY } from '../render/quality';
import {
  ARENAS,
  arenasFor,
  footprint,
  ROYALE_INFO,
  type ArenaInfo,
  type ArenaMode,
} from '../levels/arenas';
import { RecordStore } from '../game/records';
import { loadSettings, saveSettings } from '../game/settings';
import { onlineEnabled } from '../net/client/serverUrl';
import { Guide } from './guide';
import { ClipsMenu } from './clipsMenu';
import { ProfileMenu } from './profileMenu';
import { findCardPart, cardParts } from '../game/cards';
import { loadProfile } from '../game/profile';
import { Locker } from './locker';
import { FriendsMenu } from './friendsMenu';
import { InviteCard } from './inviteCard';
import { OnlineMenu } from './onlineMenu';
import { startFriends } from '../game/friendsPresence';
import { MenuStage } from './menuStage';
import { SettingsMenu } from './settingsMenu';
import { legalLinksHtml } from './legalLinks';
import { VERSION } from './version';
import {
  arenaCards,
  MODE_CARDS,
  MODES,
  ONLINE_ROW,
  practicePane,
  RANDOM,
  title,
  type MenuMode,
} from './menuParts';
import { MenuPreview } from './menuPreview';
import { xpBadgeHtml } from './xpLine';

const NAMES: Record<string, string> = {
  playground: 'Playground',
  'course-1': 'Course 1',
  'duel-1': 'Plaza',
  'duel-2': 'Twin Spires',
  'duel-3': 'Sky Crown',
  foundry: 'Foundry',
  freighter: 'Freighter',
  'hollow-farm': 'Hollow Farm',
  'skyline-hotel': 'Skyline Hotel',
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
  leaveTo(`?level=${encodeURIComponent(levelId)}${modePart}${botPart}${aimPart}`);
}

/**
 * Fades the menu to the loading screen's color, then loads `url` (v3 M29 playtest: the
 * page went white): the new page starts on the same dark loading screen.
 */
function leaveTo(url: string): void {
  if (document.querySelector('.page-leave')) return;
  const veil = document.createElement('div');
  veil.className = 'page-leave';
  document.body.appendChild(veil);
  void veil.offsetWidth;
  veil.classList.add('on');
  window.setTimeout(() => {
    window.location.href = url;
  }, 200);
}

/** The top bar's player chip: emblem and name (v3 M30); a click opens the profile. */
function profileChipHtml(): string {
  const p = loadProfile();
  const emblem = findCardPart(cardParts.emblem, p.card.emblem);
  const bg = findCardPart(cardParts.background, p.card.background);
  const name = p.name.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<span class="mm-emblem" style="background:${bg.css}"><svg viewBox="0 0 24 24"><path d="${emblem.path}"/></svg></span><b class="mm-name">${name}</b>`;
}

/** Sets `el`'s text; a change fades the new text in (mode and map switches). */
function swapText(el: HTMLElement, text: string): void {
  if (el.textContent === text) return;
  el.textContent = text;
  el.classList.remove('swap');
  void el.offsetWidth;
  el.classList.add('swap');
}

/** Opens an online game; keeps `server`, `lag` and `jitter` from the menu's URL. */
function goOnline(room: string, level?: string, invite?: string): void {
  const params = new URLSearchParams({ online: room });
  if (level) params.set('level', level);
  if (invite) params.set('invite', invite);
  const current = new URLSearchParams(window.location.search);
  for (const key of ['server', 'lag', 'jitter']) {
    const value = current.get(key);
    if (value !== null) params.set(key, value);
  }
  leaveTo(`?${params.toString()}`);
}

const ARENA_KEY = 'kickflip.arena';
const BOT_KEY = 'kickflip.botLevel';
const MODE_KEY = 'kickflip.menuMode';
const RANDOM_KEY = 'kickflip.randomMap';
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

/**
 * Main menu (SPEC M6; v2 M27 rebuilt like the lobbies of Valorant, CoD and Apex): the
 * selected arena turns slowly behind everything. A slim top bar (brand, Play / Locker /
 * How to play / Settings, the player's level). Below it one compact lobby column: the game
 * mode and the map as cards, the difficulty, one big Play button. A click on the mode or
 * the map card opens a picker over the scene: a grid that grows with any number of maps
 * (hovering a map shows it behind), no sideways scrolling, nothing cut off at the bottom.
 * Practice lists its entries in the column instead of map and difficulty.
 */
export function startMainMenu(root: HTMLElement): void {
  const records = new RecordStore();
  let arena = load(ARENA_KEY, (v) => ARENAS.some((a) => a.level.id === v), 'duel-1');
  let bot = load(BOT_KEY, (v) => (BOT_LEVELS as readonly string[]).includes(v), 'medium');
  let mode = load(MODE_KEY, (v) => (MODES as readonly string[]).includes(v), 'duel') as MenuMode;
  let random = load(RANDOM_KEY, () => true, '') === '1';
  const kills = defaultConfig.rules.brawlKills;
  // The maps of the chosen fight (practice keeps the duel maps behind it).
  const fightOf = (m: MenuMode): ArenaMode => (m === 'practice' || m === 'royale' ? 'duel' : m);
  // Battle Royale has its one island (v4 M34), outside the arena list.
  const pool = (): ArenaInfo[] => (mode === 'royale' ? [ROYALE_INFO] : arenasFor(fightOf(mode)));
  const backdrop = (): LevelDef => info().level;
  // Without a fitting choice: the first map, for Team Deathmatch the newest (Freighter).
  const info = (): ArenaInfo => {
    const maps = pool();
    const fallback = mode === 'tdm' ? maps[maps.length - 1] : maps[0];
    return maps.find((a) => a.level.id === arena) ?? (fallback as ArenaInfo);
  };
  const thumbs = MAP_THUMBS;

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
        <button class="mm-tab" data-click="clips">Clips</button>
        ${onlineEnabled() ? '<button class="mm-tab" data-click="friends">Friends<span class="friends-count" hidden></span></button>' : ''}
        <button class="mm-tab" data-click="guide">How to play${guideSeen() ? '' : ' <span class="new-badge">new</span>'}</button>
        <button class="mm-tab" data-click="settings">Settings</button>
      </nav>
      <div class="mm-player"><button class="mm-profile" data-click="profile" title="Profile">${profileChipHtml()}${xpBadgeHtml()}</button><span class="mm-version">${VERSION}</span></div>
    </header>
    <aside class="mm-lobby">
      <button class="lobby-card mode-pick" data-click="pick-mode">
        <small>Game mode</small><b class="lobby-mode"></b><span class="lobby-mode-text"></span><i>Change</i>
      </button>
      <div class="lobby-fight" data-view="fight">
        <button class="lobby-card map-pick" data-click="pick-map">
          <img class="lobby-map-img" alt="">
          <small>Map</small><b class="lobby-map"></b><span class="lobby-map-text"></span><i>Change</i>
        </button>
        <h3>Bot difficulty</h3>
        <div class="segmented bot-levels">${BOT_LEVELS.map(
          (l) =>
            `<button class="seg-button${l === 'insane' ? ' insane' : ''}" data-bot="${l}">${title(l)}</button>`,
        ).join('')}</div>
        <button class="menu-button primary play-button" data-click="play">
          <span class="play-main">Play</span><small class="play-sub"></small>
        </button>
        ${onlineEnabled() ? ONLINE_ROW : ''}
      </div>
      <div class="lobby-practice" data-view="practice">${practicePane(records)}</div>
    </aside>
    <aside class="arena-info" data-view="fight"></aside>
    ${legalLinksHtml('mm-legal')}
    <div class="mm-picker" data-picker="mode" hidden>
      <div class="picker-panel">
        <header><h2>Game mode</h2><button class="picker-close" data-click="close-picker" aria-label="Close">×</button></header>
        <div class="picker-grid modes">${MODE_CARDS.map((m) =>
          m.mode
            ? `<button class="mode-card" data-mode="${m.mode}" style="--mode:${m.color}"><b>${m.name}</b><small>${m.text}</small></button>`
            : `<button class="mode-card soon" disabled style="--mode:${m.color}"><b>${m.name}</b><small>${m.text}</small><i>Soon</i></button>`,
        ).join('')}</div>
      </div>
    </div>
    <div class="mm-picker" data-picker="map" hidden>
      <div class="picker-panel wide">
        <header><h2>Choose a map</h2><button class="picker-close" data-click="close-picker" aria-label="Close">×</button></header>
        <div class="picker-grid maps arena-cards">${arenaCards(thumbs)}</div>
      </div>
    </div>`;
  root.appendChild(menu);
  // The lobby slides in one card after another (again on every return to the menu).
  menu
    .querySelectorAll<HTMLElement>('.mode-pick, .lobby-fight > *, .lobby-practice > *')
    .forEach((el, i) => el.style.setProperty('--i', String(i)));
  menu.classList.add('mm-in');
  const infoEl = menu.querySelector('.arena-info') as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T => menu.querySelector(sel) as T;
  const playMain = q('.play-main');
  const playSub = q('.play-sub');

  const quality = QUALITY[pickQuality(loadSettings().quality, false)];
  const preview = new MenuPreview(canvas, q('.mm-fade'), quality);
  // `npm run thumbs` asks the backdrop for the map pictures (dev only).
  if (import.meta.env.DEV) {
    const hook = window as unknown as { __menuThumb?: (id: string) => Promise<string> };
    hook.__menuThumb = (id) =>
      preview.capture((ARENAS.find((a) => a.level.id === id) as ArenaInfo).level);
  }

  let picker: 'mode' | 'map' | null = null;
  const openPicker = (which: 'mode' | 'map' | null): void => {
    picker = which;
    menu.querySelectorAll<HTMLElement>('[data-picker]').forEach((el) => {
      el.hidden = el.dataset.picker !== which;
    });
    // Back from hovering maps: the chosen one shows again.
    if (which === null) preview.show(backdrop());
  };

  /** Everything that depends on the mode, the arena and the difficulty. */
  const describe = (): void => {
    const a = info();
    // One island in Battle Royale: no random pick there.
    const pickRandom = random && mode !== 'royale';
    const brawl = mode === 'brawl';
    const tdm = mode === 'tdm';
    const royaleMode = mode === 'royale';
    const card = MODE_CARDS.find((m) => m.mode === mode);
    const where = pickRandom ? 'Random arena' : a.name;
    const times = ARENA_ROUND_SECONDS[a.level.id];
    const duration = royaleMode
      ? 'about 5 min'
      : pickRandom
        ? 'time by arena'
        : `${(times?.[fightOf(mode)] ?? 60) / 60} min`;
    swapText(q('.lobby-mode'), card?.name ?? mode);
    swapText(
      q('.lobby-mode-text'),
      // Battle Royale: one short line (v4 M37 playtest: a word broke onto a second line).
      royaleMode
        ? `Last one of ${a.brawlBots + 1} standing · ${duration}`
        : `${card?.text ?? ''}${mode === 'practice' ? '' : ` · ${duration}`}`,
    );
    q('.mode-pick').style.setProperty('--mode', card?.color ?? '#ffc94a');
    swapText(q('.lobby-map'), where);
    const [w, d] = royaleMode ? [650, 650] : footprint(a.level);
    swapText(
      q('.lobby-map-text'),
      pickRandom ? 'A different arena each time' : `${a.size} · ${w}×${d} m · ${a.mood}`,
    );
    const img = q<HTMLImageElement>('.lobby-map-img');
    img.hidden = pickRandom;
    const src = thumbs.get(a.level.id) ?? '';
    if (!pickRandom && img.getAttribute('src') !== src) {
      img.src = src;
      img.classList.remove('swap');
      void img.offsetWidth;
      img.classList.add('swap');
    }
    swapText(
      playMain,
      royaleMode ? 'Drop in' : brawl ? 'Play Brawl' : tdm ? 'Play TDM' : 'Play Duel',
    );
    swapText(
      playSub,
      royaleMode
        ? `${where} · ${a.brawlBots + 1} players · ${title(bot)} bots`
        : brawl
          ? `${where} · ${pickRandom ? 'bots by arena' : `you + ${a.brawlBots} bots`} · first to ${kills}`
          : tdm
            ? `${where} · ${pickRandom ? 'teams by arena' : `${a.tdmTeamSize ?? 4} vs ${a.tdmTeamSize ?? 4}`} · ${title(bot)} bots · first to ${defaultConfig.rules.tdmKills}`
            : `${where} · 1 vs 1 · ${title(bot)} bot`,
    );
    menu.querySelectorAll<HTMLElement>('[data-mode]').forEach((el) => {
      el.classList.toggle('active', el.dataset.mode === mode);
    });
    menu.querySelectorAll<HTMLElement>('[data-view]').forEach((el) => {
      el.hidden = (el.dataset.view === 'practice') !== (mode === 'practice');
    });
    menu.querySelectorAll<HTMLElement>('[data-arena]').forEach((el) => {
      const on = pickRandom ? el.dataset.arena === RANDOM : el.dataset.arena === a.level.id;
      el.classList.toggle('active', on);
      if (el.dataset.modes) {
        el.hidden = !el.dataset.modes
          .split(' ')
          .includes(mode === 'royale' ? 'royale' : fightOf(mode));
      }
    });
    menu.querySelectorAll<HTMLElement>('[data-bot]').forEach((el) => {
      el.classList.toggle('active', el.dataset.bot === bot);
    });
    const online = menu.querySelector<HTMLElement>('.online-row');
    if (online) online.hidden = mode !== 'duel';
  };
  const showArena = (): void => {
    const a = info();
    preview.show(backdrop());
    infoEl.innerHTML = `
      <div class="arena-name">${a.name}</div>
      <p>${a.blurb}</p>`;
    infoEl.classList.remove('enter');
    void infoEl.offsetWidth;
    infoEl.classList.add('enter');
    describe();
  };
  const play = (): void => {
    const ids = pool().map((x) => x.level.id);
    if (mode === 'royale') {
      goTo('royale', bot, undefined, 'royale');
      return;
    }
    const id = random ? (ids[Math.floor(Math.random() * ids.length)] ?? arena) : info().level.id;
    goTo(id, bot, undefined, mode === 'brawl' || mode === 'tdm' ? mode : undefined);
  };
  showArena();
  // Meanwhile every arena gets ready in the background: a later switch is instant. First
  // this mode's maps, then the first map of each other mode (a mode switch shows it).
  const firstOfModes = (): LevelDef[] =>
    MODE_CARDS.flatMap((m) =>
      m.mode && m.mode !== 'royale' ? [arenasFor(fightOf(m.mode))[0]?.level] : [],
    ).filter((l): l is LevelDef => l !== undefined);
  const order = [...pool().map((a) => a.level), ...firstOfModes(), ...ARENAS.map((a) => a.level)];
  preview.warm([...new Set(order)]);
  preview.warmBake(() => ROYALE_INFO.level);

  const settingsMenu = new SettingsMenu(root, loadSettings(), saveSettings, () => {
    settingsMenu.setVisible(false);
    menu.hidden = false;
  });
  const guide = new Guide(root, () => {
    guide.setVisible(false);
    menu.hidden = false;
  });
  const makeStage = (canvas: HTMLCanvasElement): MenuStage =>
    new MenuStage(canvas, preview.renderer, () => preview.environment);
  const locker = new Locker(
    root,
    () => {
      locker.setVisible(false);
      menu.hidden = false;
    },
    makeStage,
  );
  const profileMenu = new ProfileMenu(
    root,
    () => {
      profileMenu.setVisible(false);
      // Name or card may have changed: the chip in the top bar follows.
      const chip = menu.querySelector('.mm-profile');
      if (chip) chip.innerHTML = profileChipHtml() + xpBadgeHtml();
      menu.hidden = false;
    },
    makeStage,
  );
  const clipsMenu = new ClipsMenu(
    root,
    () => {
      clipsMenu.setVisible(false);
      menu.hidden = false;
    },
    (clip, download) =>
      leaveTo(`?${clip.query}&clip=${encodeURIComponent(clip.id)}${download ? '&export=1' : ''}`),
  );
  /** The map a duel with someone starts on: the chosen one, a random one is rolled here. */
  const duelLevelId = (): string | undefined =>
    random
      ? arenasFor('duel')[Math.floor(Math.random() * arenasFor('duel').length)]?.level.id
      : info().level.id;
  const onlineMenu = new OnlineMenu(
    root,
    () => {
      onlineMenu.setVisible(false);
      menu.hidden = false;
    },
    () => goOnline('create', duelLevelId()),
    (code) => goOnline(code),
  );
  const friends = startFriends('menu');
  const friendsMenu = friends
    ? new FriendsMenu(
        root,
        friends,
        () => {
          friendsMenu?.setVisible(false);
          menu.hidden = false;
        },
        () => ({
          id: duelLevelId() ?? info().level.id,
          name: random ? 'a random arena' : info().name,
        }),
      )
    : null;
  if (friends) {
    const card = new InviteCard(root, friends);
    const badge = menu.querySelector<HTMLElement>('.friends-count');
    friends.onChange = () => {
      friendsMenu?.render();
      card.render();
      if (!badge) return;
      badge.hidden = friends.incoming.length === 0;
      badge.textContent = String(friends.incoming.length);
    };
    friends.onOpenRoom = (inviteId, levelId) => goOnline('create', levelId, inviteId);
    friends.onJoinRoom = (code) => goOnline(code);
  }
  // Back from watching a clip: the clips screen again.
  if (new URLSearchParams(window.location.search).get('menu') === 'clips') {
    menu.hidden = true;
    clipsMenu.setVisible(true);
  }
  // Hovering a map in the picker shows it behind (the choice only changes on a click).
  menu.addEventListener('pointerover', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-picker="map"] [data-arena]');
    const level = ARENAS.find((a) => a.level.id === el?.dataset.arena)?.level;
    if (picker === 'map' && level) preview.show(level);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && picker) openPicker(null);
  });
  menu.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    // A click on the dim around a picker closes it.
    if (target.classList.contains('mm-picker')) {
      openPicker(null);
      return;
    }
    const el = target.closest<HTMLButtonElement>('button');
    if (!el || el.disabled) return;
    if (el.dataset.click === 'pick-mode') {
      // About to switch modes: their maps get ready now.
      preview.prioritize(firstOfModes());
      openPicker('mode');
    } else if (el.dataset.click === 'pick-map') openPicker('map');
    else if (el.dataset.click === 'close-picker') openPicker(null);
    else if (el.dataset.mode) {
      mode = el.dataset.mode as MenuMode;
      store(MODE_KEY, mode);
      openPicker(null);
      // A map the new mode does not play on gives way to its first map.
      if (info().level.id !== arena) {
        arena = info().level.id;
        showArena();
      } else describe();
    } else if (el.dataset.arena === RANDOM) {
      random = true;
      store(RANDOM_KEY, '1');
      openPicker(null);
      describe();
    } else if (el.dataset.arena) {
      random = false;
      store(RANDOM_KEY, '');
      arena = el.dataset.arena;
      store(ARENA_KEY, arena);
      openPicker(null);
      showArena();
    } else if (el.dataset.bot) {
      bot = el.dataset.bot;
      store(BOT_KEY, bot);
      describe();
    } else if (el.dataset.click === 'play') play();
    else if (el.dataset.level) goTo(el.dataset.level, undefined, el.dataset.aim);
    else if (el.dataset.click === 'online') {
      menu.hidden = true;
      onlineMenu.setVisible(true, random ? 'Random arena' : info().name);
    } else if (el.dataset.click === 'settings') {
      menu.hidden = true;
      settingsMenu.setVisible(true);
    } else if (el.dataset.click === 'guide') {
      menu.hidden = true;
      guide.setVisible(true);
      el.querySelector('.new-badge')?.remove();
      store(GUIDE_SEEN_KEY, '1');
    } else if (el.dataset.click === 'profile') {
      menu.hidden = true;
      profileMenu.setVisible(true);
    } else if (el.dataset.click === 'clips') {
      menu.hidden = true;
      clipsMenu.setVisible(true);
    } else if (el.dataset.click === 'friends') {
      menu.hidden = true;
      friendsMenu?.setVisible(true);
    } else if (el.dataset.click === 'locker') {
      menu.hidden = true;
      locker.setVisible(true);
    }
  });

  let booted = false;
  let previewsWarmed = false;
  const frame = (now: number): void => {
    // Behind the guide, the locker or the settings the backdrop rests (they have their own).
    preview.active = !menu.hidden;
    if (!menu.hidden) preview.render(now);
    if (!booted && (preview.ready || menu.hidden)) {
      booted = true;
      bootDone();
    }
    if (!previewsWarmed && preview.ready) {
      previewsWarmed = true;
      locker.warm();
      window.setTimeout(() => profileMenu.warm(), 1500);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
