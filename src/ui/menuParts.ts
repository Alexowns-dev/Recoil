import type { LevelDef } from '../sim/types';
import { TICK_RATE } from '../sim/config';
import { levels } from '../levels';
import { ARENAS, footprint } from '../levels/arenas';
import { playground } from '../levels/playground';
import { medalFor, type RecordStore } from '../game/records';
import { formatTicks } from './raceHud';

/**
 * Pieces of the main menu's markup (v2 M27): the map tiles, the mode cards, the practice
 * list and the online row. The menu itself (state, pickers, preview) is in mainMenu.ts.
 */

export const RANDOM = 'random';
export const MODES = ['duel', 'brawl', 'tdm', 'royale', 'practice'] as const;
export type MenuMode = (typeof MODES)[number];

/** Map card accent per arena mood. */
export const MOOD_COLORS: Record<string, string> = {
  Noon: '#ffc94a',
  Sunset: '#ff8a4a',
  Dusk: '#8aa4ff',
  Haze: '#9fc0d0',
  Morning: '#5fd0c4',
};

export const ONLINE_ROW = `
  <button class="menu-row online-row online-entry" data-click="online">
    <span class="menu-row-text"><b>Play with a friend</b><small>Private online duel · create or join</small></span>
    <span class="menu-chevron" aria-hidden="true">↗</span>
  </button>`;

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

export function title(level: string): string {
  return `${level.charAt(0).toUpperCase()}${level.slice(1)}`;
}

export function arenaCards(thumbs: ReadonlyMap<string, string>): string {
  const bySize = ARENAS.map((a) => {
    const [w, d] = footprint(a.level);
    return { a, w, d, area: w * d };
  }).sort((left, right) => left.area - right.area);
  const cards = bySize.map(({ a, w, d }) => {
    const mood = MOOD_COLORS[a.mood] ?? '#ffc94a';
    return `<button class="arena-card" data-arena="${a.level.id}" data-modes="${a.modes.join(' ')}" style="--mood:${mood}">
        <img alt="" class="loading" src="${thumbs.get(a.level.id) ?? ''}">
        <b>${a.name}</b><small>${a.size} · ${w}×${d} m · ${a.mood}</small>
      </button>`;
  });
  // The Battle Royale island (v4 M36): its own card, only in that mode.
  cards.push(`<button class="arena-card" data-arena="royale" data-modes="royale" style="--mood:#c58cff">
        <img alt="" class="loading" src="${thumbs.get('royale') ?? ''}">
        <b>Halcyon Isle</b><small>Island · 650×650 m · 21 places</small>
      </button>`);
  cards.push(`<button class="arena-card random" data-arena="${RANDOM}" data-modes="duel brawl tdm" style="--mood:#c9c2b2">
      <span class="random-mark">?</span>
      <b>Random</b><small>A different arena each time</small>
    </button>`);
  return cards.join('');
}

interface ModeCard {
  mode: MenuMode;
  name: string;
  text: string;
  color: string;
  /** Short badge in the tile's corner. */
  tag: string;
  /** The map picture behind the tile (mapThumbs id); Practice draws its own. */
  pic: string | null;
  /** 24×24 SVG path of the tile's small mark. */
  glyph: string;
}

/** The game modes, shown as tiles on the Play page (until 2026-11-14 in a picker). */
export const MODE_CARDS: readonly ModeCard[] = [
  {
    mode: 'duel',
    name: 'Duel',
    text: '1 vs 1 against a bot',
    color: '#ffc94a',
    tag: '1v1',
    pic: 'duel-1',
    glyph: 'M2 12h7M6 8l4 4-4 4M22 12h-7M18 8l-4 4 4 4',
  },
  {
    mode: 'brawl',
    name: 'Brawl',
    text: 'Free for all · first to 20',
    color: '#ff6a3d',
    tag: 'FFA',
    pic: 'foundry',
    glyph: 'M12 2l2.4 6.2L21 7l-4.2 5L21 17l-6.6-1.2L12 22l-2.4-6.2L3 17l4.2-5L3 7l6.6 1.2z',
  },
  {
    mode: 'tdm',
    name: 'Team Deathmatch',
    text: '4 vs 4 · first to 50',
    color: '#5fb4ff',
    tag: '4v4',
    pic: 'freighter',
    glyph: 'M3 4h7v7c0 4-3.5 6-3.5 6S3 15 3 11zM14 4h7v7c0 4-3.5 6-3.5 6S14 15 14 11z',
  },
  {
    mode: 'royale',
    name: 'Battle Royale',
    text: 'You + 44 bots · last one standing',
    color: '#c58cff',
    tag: '45',
    pic: 'royale',
    glyph: 'M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8z',
  },
  {
    mode: 'practice',
    name: 'Practice',
    text: 'Playground · time trials · aim',
    color: '#8fe07a',
    tag: 'Solo',
    pic: null,
    glyph: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  },
];

/** The mode tiles of the Play page: picture, mark, name, one line, badge. */
export function modeTiles(thumbs: ReadonlyMap<string, string>): string {
  return MODE_CARDS.map((m) => {
    const pic = m.pic
      ? `<img class="mode-pic" alt="" src="${thumbs.get(m.pic) ?? ''}">`
      : '<span class="mode-pic drawn" aria-hidden="true"></span>';
    return `<button class="mode-tile" data-mode="${m.mode}" style="--mode:${m.color}" aria-pressed="false">
        ${pic}
        <span class="mode-glyph" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${m.glyph}"/></svg></span>
        <span class="mode-copy"><b>${m.name}</b><small>${m.text}</small></span>
        <i class="mode-tag">${m.tag}</i>
      </button>`;
  }).join('');
}

export function practicePane(records: RecordStore): string {
  const courses = Object.values(levels).filter((l) => l.course);
  return `
    <button class="menu-row link" data-level="${playground.id}">
      <span class="menu-row-text"><b>Playground</b><small>Free movement, recoil jumps, targets</small></span>
      <span class="menu-chevron">›</span>
    </button>
    ${courses
      .map(
        (l) => `<button class="menu-row link" data-level="${l.id}">
          <span class="menu-row-text"><b>${levelLabel(l)}</b><small>${courseMeta(l, records)}</small></span>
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

/** Course names for the practice list. */
function levelLabel(level: LevelDef): string {
  return level.id === 'course-1' ? 'Course 1' : (level.name ?? level.id);
}
