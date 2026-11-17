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
import { loadSettings } from '../game/settings';
import { onlineEnabled } from '../net/client/serverUrl';
import { findCardPart, cardParts } from '../game/cards';
import { loadProfile } from '../game/profile';
import { levelFor } from '../game/xp';
import { legalLinksHtml } from './legalLinks';
import { VERSION } from './version';
import {
  arenaCards,
  MODE_CARDS,
  MODES,
  modeSwitch,
  ONLINE_ROW,
  practicePane,
  RANDOM,
  title,
  type MenuMode,
} from './menuParts';
import { MenuPreview } from './menuPreview';
import { lobbyLook, watchLockerGun } from './lobbyLook';
import { previewWork } from './previewWork';
import { prepareCrewDetail } from '../render/crewSurfaces';
import { MenuIsland } from './menuIsland';
import type { IslandView, LoopShape } from './menuCapture';
import { MenuScreens, type MenuPage } from './menuScreens';
import { goTo } from './menuNav';
import { xpBadgeHtml } from './xpLine';
import { BOLT_ICON } from './icons';
import { loadWallet } from '../game/economy/wallet';
import { welcome } from '../game/economy/rewards';
import { t } from '../i18n/i18n';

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

/** The top bar's Bolts (locker milestone): the balance; a click opens the locker. */
function boltsChipHtml(): string {
  welcome(levelFor(loadProfile().xp).level);
  return `${BOLT_ICON}<b>${loadWallet().balance.toLocaleString('en-US')}</b>`;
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

const ARENA_KEY = 'kickflip.arena';
const BOT_KEY = 'kickflip.botLevel';
const MODE_KEY = 'kickflip.menuMode';
const RANDOM_KEY = 'kickflip.randomMap';
const BOT_LEVELS = ['easy', 'medium', 'hard', 'insane'] as const;
/** Set once the guide was opened: until then it carries a "new" badge. */
const GUIDE_SEEN_KEY = 'kickflip.guideSeen';
/** Top-bar and lobby buttons that open a page. */
const PAGES: readonly string[] = ['settings', 'guide', 'profile', 'clips', 'friends', 'locker'];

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

/** Enter belongs to this element (typing, or a control reached with the keyboard). */
function ownsEnter(el: Element | null): boolean {
  if (!el || el === document.body) return false;
  if (el.matches('input, textarea, select, a[href], [contenteditable="true"]')) return true;
  return el.matches('button:focus-visible') && !el.classList.contains('play-button');
}

/**
 * Main menu (SPEC M6; v2 M27 rebuilt like the lobbies of Valorant, CoD and Apex; 2026-11-14
 * glow-up): the selected arena turns slowly behind everything, in Battle Royale a picture of
 * the island drifts instead. A slim top bar (brand, Play / Locker / Clips / Friends / How to
 * play / Settings, the player's level). Below it one slim column: a row with the five modes
 * (user, 2026-11-14: big tiles were too much), the map card, the difficulty and one big Play
 * button (Enter plays). The map card
 * opens a picker over the scene (hovering a map shows it behind). Practice lists its entries
 * instead of map and difficulty.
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
  // Without a fitting choice: the first map, for Team Deathmatch the newest (Freighter).
  const info = (): ArenaInfo => {
    const maps = pool();
    const fallback = mode === 'tdm' ? maps[maps.length - 1] : maps[0];
    return maps.find((a) => a.level.id === arena) ?? (fallback as ArenaInfo);
  };
  // The live backdrop never builds the island (menuIsland.ts): in Battle Royale the last
  // arena stays behind the island's picture.
  let behind = (ARENAS.find((a) => a.level.id === arena) ?? (ARENAS[0] as ArenaInfo)).level;
  const backdrop = (): LevelDef => {
    if (mode !== 'royale') behind = info().level;
    return behind;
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
      <div class="mm-brand"><b>RECOIL</b><small>${t('Every shot moves you.')}</small></div>
      <nav class="mm-nav">
        <button class="mm-tab active" data-click="play-tab" aria-current="page">${t('Play')}</button>
        <button class="mm-tab" data-click="locker">${t('Locker')}</button>
        <button class="mm-tab" data-click="clips">${t('Clips')}</button>
        ${onlineEnabled() ? `<button class="mm-tab" data-click="friends">${t('Friends')}<span class="friends-count" hidden></span></button>` : ''}
        <button class="mm-tab" data-click="guide">${t('How to play')}${guideSeen() ? '' : ` <span class="new-badge">${t('new')}</span>`}</button>
        <button class="mm-tab" data-click="settings">${t('Settings')}</button>
      </nav>
      <div class="mm-player"><button class="mm-bolts" data-click="bolts" title="${t("Bolts: earned in matches and contracts, spent in the locker's daily shop")}">${boltsChipHtml()}</button><button class="mm-profile" data-click="profile" title="${t('Profile')}">${profileChipHtml()}${xpBadgeHtml()}</button><span class="mm-version">${VERSION}</span></div>
    </header>
    <aside class="mm-lobby">
      <section class="lobby-card mode-bar" aria-label="${t('Game mode')}">
        <small>${t('Game mode')}</small>
        <div class="mode-switch" role="group" aria-label="${t('Game mode')}">${modeSwitch()}</div>
        <span class="lobby-mode-text"></span>
      </section>
        <div class="lobby-fight" data-view="fight">
          <button class="lobby-card map-pick" data-click="pick-map">
            <img class="lobby-map-img" alt="">
            <small>${t('Map')}</small><b class="lobby-map"></b><span class="lobby-map-text"></span><i>${t('Change')}</i>
          </button>
          <h3>${t('Bot difficulty')}</h3>
          <div class="segmented bot-levels">${BOT_LEVELS.map(
            (l) =>
              `<button class="seg-button${l === 'insane' ? ' insane' : ''}" data-bot="${l}">${title(l)}</button>`,
          ).join('')}</div>
          <button class="menu-button primary play-button" data-click="play">
            <span class="play-main">${t('Play')}</span><small class="play-sub"></small>
            <kbd class="play-key" aria-hidden="true">Enter</kbd>
          </button>
          ${onlineEnabled() ? ONLINE_ROW : ''}
        </div>
        <div class="lobby-practice" data-view="practice">${practicePane(records)}</div>
    </aside>
    <aside class="arena-info" data-view="fight"></aside>
    ${legalLinksHtml('mm-legal')}
    <div class="mm-picker" data-picker="map" hidden>
      <div class="picker-panel wide">
        <header><h2>${t('Choose a map')}</h2><button class="picker-close" data-click="close-picker" aria-label="${t('Close')}">×</button></header>
        <div class="picker-grid maps arena-cards">${arenaCards(thumbs)}</div>
      </div>
    </div>`;
  root.appendChild(menu);
  // The lobby slides in one card after another (again on every return to the menu).
  for (const sel of ['.mode-bar', '.lobby-fight > *', '.lobby-practice > *']) {
    menu
      .querySelectorAll<HTMLElement>(sel)
      .forEach((el, i) => el.style.setProperty('--i', String(i)));
  }
  menu.classList.add('mm-in');
  const infoEl = menu.querySelector('.arena-info') as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T => menu.querySelector(sel) as T;
  const playMain = q('.play-main');
  const playSub = q('.play-sub');

  const quality = QUALITY[pickQuality(loadSettings().quality, false)];
  const preview = new MenuPreview(canvas, q('.mm-fade'), quality);
  watchLockerGun();
  const island = new MenuIsland((covered) => {
    preview.paused = covered;
  });
  menu.insertBefore(island.el, menu.firstChild);
  // `npm run thumbs` asks the backdrop for the map pictures and the island loop (dev only).
  if (import.meta.env.DEV) {
    const hook = window as unknown as {
      __menuThumb?: (id: string) => Promise<string>;
      __menuIsland?: (view: IslandView, w: number, h: number) => Promise<string>;
      __menuIslandLoop?: (view: IslandView, shape: LoopShape) => Promise<string>;
    };
    hook.__menuThumb = (id) =>
      preview.capture((ARENAS.find((a) => a.level.id === id) as ArenaInfo).level);
    hook.__menuIsland = async (view, w, h) =>
      (await import('./menuCapture')).islandPicture(preview, ROYALE_INFO.level, view, w, h);
    hook.__menuIslandLoop = async (view, shape) =>
      (await import('./menuCapture')).islandLoop(preview, ROYALE_INFO.level, view, shape);
  }

  let pickerOpen = false;
  const openPicker = (open: boolean): void => {
    pickerOpen = open;
    q('[data-picker="map"]').hidden = !open;
    // Back from hovering maps: the chosen one shows again.
    if (!open) preview.show(backdrop());
  };

  /** Everything that depends on the mode, the arena and the difficulty. */
  const describe = (): void => {
    const a = info();
    // One island in Battle Royale: no random pick there.
    const pickRandom = random && mode !== 'royale';
    const brawl = mode === 'brawl';
    const tdm = mode === 'tdm';
    const royaleMode = mode === 'royale';
    const where = pickRandom ? t('Random arena') : a.name;
    const times = ARENA_ROUND_SECONDS[a.level.id];
    const duration = royaleMode
      ? t('about 5 min')
      : pickRandom
        ? t('time by arena')
        : `${(times?.[fightOf(mode)] ?? 60) / 60} min`;
    const card = MODE_CARDS.find((m) => m.mode === mode);
    swapText(
      q('.lobby-mode-text'),
      // Battle Royale: one short line (v4 M37 playtest: a word broke onto a second line).
      royaleMode
        ? `${t('Last one of {n} standing', { n: a.brawlBots + 1 })} · ${duration}`
        : `${card?.text ?? ''}${mode === 'practice' ? '' : ` · ${duration}`}`,
    );
    swapText(q('.lobby-map'), where);
    const [w, d] = royaleMode ? [650, 650] : footprint(a.level);
    swapText(
      q('.lobby-map-text'),
      pickRandom ? t('A different arena each time') : `${t(a.size)} · ${w}×${d} m · ${t(a.mood)}`,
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
      royaleMode ? t('Drop in') : brawl ? t('Play Brawl') : tdm ? t('Play TDM') : t('Play Duel'),
    );
    swapText(
      playSub,
      royaleMode
        ? `${where} · ${t('{n} players', { n: a.brawlBots + 1 })} · ${t('{level} bots', { level: title(bot) })}`
        : brawl
          ? `${where} · ${pickRandom ? t('bots by arena') : t('you + {n} bots', { n: a.brawlBots })} · ${t('first to {n}', { n: kills })}`
          : tdm
            ? `${where} · ${pickRandom ? t('teams by arena') : `${a.tdmTeamSize ?? 4} vs ${a.tdmTeamSize ?? 4}`} · ${t('{level} bots', { level: title(bot) })} · ${t('first to {n}', { n: defaultConfig.rules.tdmKills })}`
            : `${where} · 1 vs 1 · ${t('{level} bot', { level: title(bot) })}`,
    );
    const color = card?.color ?? '#ffc94a';
    menu.style.setProperty('--mode', color);
    menu.dataset.menuMode = mode;
    menu.querySelectorAll<HTMLElement>('[data-mode]').forEach((el) => {
      const on = el.dataset.mode === mode;
      el.classList.toggle('active', on);
      el.setAttribute('aria-pressed', String(on));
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
    island.set(mode === 'royale');
    infoEl.innerHTML = `
      <div class="arena-name">${a.name}</div>
      <p>${t(a.blurb)}</p>`;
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
  const selectMode = (next: MenuMode): void => {
    if (next === mode) return;
    mode = next;
    store(MODE_KEY, mode);
    // A map the new mode does not play on gives way to its first map.
    if (info().level.id !== arena) arena = info().level.id;
    showArena();
  };
  showArena();
  // Meanwhile every arena gets ready in the background: a later switch is instant. First
  // this mode's maps, then the first map of each other mode (a mode switch shows it). The
  // island is never built here (only its light is baked, for a faster first game).
  const firstOfModes = (): LevelDef[] =>
    MODE_CARDS.flatMap((m) =>
      m.mode !== 'royale' ? [arenasFor(fightOf(m.mode))[0]?.level] : [],
    ).filter((l): l is LevelDef => l !== undefined);
  const order = [backdrop(), ...pool().map((a) => a.level), ...firstOfModes()];
  preview.warm([...new Set([...order, ...ARENAS.map((a) => a.level)])].filter((l) => !l.chunk));
  preview.warmBake(() => ROYALE_INFO.level);

  const screens = new MenuScreens({
    root,
    menu,
    preview,
    duelMap: () => {
      const maps = arenasFor('duel');
      const id = random
        ? (maps[Math.floor(Math.random() * maps.length)]?.level.id ?? info().level.id)
        : info().level.id;
      return { id, name: info().name, random };
    },
    onProfile: () => {
      const chip = menu.querySelector('.mm-profile');
      if (chip) chip.innerHTML = profileChipHtml() + xpBadgeHtml();
      const bolts = menu.querySelector('.mm-bolts');
      if (bolts) bolts.innerHTML = boltsChipHtml();
    },
  });
  // Back from watching a clip: the clips screen again.
  if (new URLSearchParams(window.location.search).get('menu') === 'clips') screens.open('clips');
  // Hovering a map in the picker shows it behind (the choice only changes on a click).
  menu.addEventListener('pointerover', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-picker="map"] [data-arena]');
    const level = ARENAS.find((a) => a.level.id === el?.dataset.arena)?.level;
    if (pickerOpen && level) preview.show(level);
  });
  // About to switch modes: their maps get ready now (once).
  q('.mode-bar').addEventListener('pointerenter', () => preview.prioritize(firstOfModes()), {
    once: true,
  });
  window.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    if (e.code === 'Escape' && pickerOpen) {
      openPicker(false);
      return;
    }
    const focus = document.activeElement;
    // Left and right walk through the modes and pick the one reached.
    const tab = focus?.closest<HTMLButtonElement>('.mode-tab');
    if (tab && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) {
      e.preventDefault();
      const tabs = [...menu.querySelectorAll<HTMLButtonElement>('.mode-tab')];
      const step = e.code === 'ArrowRight' ? 1 : -1;
      const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
      next?.focus();
      if (next?.dataset.mode) selectMode(next.dataset.mode as MenuMode);
      return;
    }
    // Enter plays (Practice: the Playground), unless a focused control takes it; on the
    // chosen mode's button it plays too.
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat && !pickerOpen) {
      if (ownsEnter(focus) && !focus?.matches('.mode-tab.active')) return;
      e.preventDefault();
      if (mode === 'practice') q<HTMLButtonElement>('.lobby-practice [data-level]').click();
      else play();
    }
  });
  menu.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    // A click on the dim around a picker closes it.
    if (target.classList.contains('mm-picker')) {
      openPicker(false);
      return;
    }
    const el = target.closest<HTMLButtonElement>('button');
    if (!el || el.disabled) return;
    const click = el.dataset.click ?? '';
    if (click === 'pick-map') openPicker(true);
    else if (click === 'close-picker') openPicker(false);
    else if (el.dataset.mode) selectMode(el.dataset.mode as MenuMode);
    else if (el.dataset.arena === RANDOM) {
      random = true;
      store(RANDOM_KEY, '1');
      openPicker(false);
      describe();
    } else if (el.dataset.arena) {
      random = false;
      store(RANDOM_KEY, '');
      arena = el.dataset.arena;
      store(ARENA_KEY, arena);
      openPicker(false);
      showArena();
    } else if (el.dataset.bot) {
      bot = el.dataset.bot;
      store(BOT_KEY, bot);
      describe();
    } else if (click === 'play') play();
    else if (el.dataset.level) goTo(el.dataset.level, undefined, el.dataset.aim);
    else if (click === 'online') screens.open('online');
    else if (click === 'bolts') screens.open('locker');
    else if (PAGES.includes(click)) {
      if (click === 'guide') {
        el.querySelector('.new-badge')?.remove();
        store(GUIDE_SEEN_KEY, '1');
      }
      screens.open(click as MenuPage);
    }
  });

  let booted = false;
  let previewsWarmed = false;
  // Without background shader compiling (Firefox) the robot's programs stall the frames they
  // build in: there it is dressed behind the loading screen (load freeze, 2026-11-17), at most
  // 3 s, elsewhere after the first frames.
  let robotIn = preview.parallel;
  const robotDone = (): void => {
    robotIn = true;
  };
  let wasHidden = menu.hidden;
  const frame = (now: number): void => {
    // Back from the locker or the profile: the robot wears what was just chosen.
    if (wasHidden && !menu.hidden && previewsWarmed) void preview.setLobbyLook(lobbyLook());
    wasHidden = menu.hidden;
    // Behind the guide, the locker or the settings the backdrop rests (they have their own).
    preview.active = !menu.hidden;
    island.rest(menu.hidden !== false);
    if (!menu.hidden) preview.render(now);
    if (!booted && ((preview.ready && island.ready && robotIn) || menu.hidden)) {
      booted = true;
      bootDone();
    }
    if (!previewsWarmed && preview.ready) {
      previewsWarmed = true;
      // The player's robot (the locker's last gun in its hands) is dressed and compiled after
      // the first frames, in an idle moment, so the start is not held up; it grows in on its spot.
      // Its detail texture is made a slice per idle moment first; the locker's previews get
      // ready only after the robot shows (load freeze, 2026-11-16: all of it in the first
      // frames held a slow PC's menu 0.3 s, Firefox's 4.4 s).
      if (!robotIn) window.setTimeout(robotDone, 3000);
      // Behind the loading screen (Firefox) no waiting for idle moments: one go is quicker.
      const slice = preview.parallel ? previewWork : (): Promise<void> => Promise.resolve();
      void prepareCrewDetail(slice)
        .then(() => preview.setLobbyLook(lobbyLook()))
        .catch(() => undefined)
        .then(robotDone)
        .then(previewWork)
        // Firefox: the locker's gun compiles when the locker first opens (one short stall
        // there instead of one in the turning menu).
        .then(() => (preview.parallel ? screens.warm() : undefined));
      // The island's picture comes along in an idle moment: a later switch shows it at once.
      window.setTimeout(() => island.preload(), 2500);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
