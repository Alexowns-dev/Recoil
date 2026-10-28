import type { Material } from '../sim/types';

/** Visual directions from docs/DESIGN.md (M10 prototype); `classic` is the pre-M10 look. */
export const STYLE_IDS = ['classic', 'constructs', 'league', 'isles'] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export type FigureKind = 'block' | 'android' | 'athlete' | 'robed';

export interface StyleDef {
  id: StyleId;
  /** Sky, background and fog. */
  sky: number;
  materials: Record<Material, number>;
  /** Grid lines blend toward this color (dark lines on light, light lines on dark). */
  gridColor: number;
  /** Strength of the 1 m and 4 m grid lines. */
  grid: [number, number];
  /** Face edges blend toward this color by `edgeAmount` (glow lines or dark outlines). */
  edgeColor: number;
  edgeAmount: number;
  figure: FigureKind;
  /** Opponents (duel bots, online opponent). */
  opponent: number;
  dummy: number;
  /** Glowing parts of figures (visor, core). */
  figureAccent: number;
  weapon: { dark: number; light: number; core: number };
  /** HUD and menu accent (CSS color). */
  accent: string;
  /** Opponent name and score in the HUD (CSS color, lighter than `opponent` for text). */
  opponentText: string;
}

export const STYLES: Record<StyleId, StyleDef> = {
  classic: {
    id: 'classic',
    sky: 0xa9b7c6,
    materials: { floor: 0x8f98a3, wall: 0xd6d9de, platform: 0xe6d6bb },
    gridColor: 0x000000,
    grid: [0.1, 0.16],
    edgeColor: 0x000000,
    edgeAmount: 0.35,
    figure: 'block',
    opponent: 0x7c5cff,
    dummy: 0xff6a1a,
    figureAccent: 0x1a1d24,
    weapon: { dark: 0x2b3038, light: 0xc9ced6, core: 0x4de8ff },
    accent: '#4de8ff',
    opponentText: '#a38cff',
  },
  constructs: {
    id: 'constructs',
    sky: 0x0b1020,
    materials: { floor: 0x2a3242, wall: 0x3d4760, platform: 0x46597a },
    gridColor: 0x4de8ff,
    grid: [0.06, 0.14],
    edgeColor: 0x4de8ff,
    edgeAmount: 0.95,
    figure: 'android',
    opponent: 0xff3dac,
    dummy: 0xffb030,
    figureAccent: 0x7ff3ff,
    weapon: { dark: 0x1b2028, light: 0x4a5160, core: 0x4de8ff },
    accent: '#4de8ff',
    opponentText: '#ff6ec7',
  },
  league: {
    id: 'league',
    sky: 0xcfe3f5,
    materials: { floor: 0xc3ccd4, wall: 0xf4f5f7, platform: 0x6fb3e8 },
    gridColor: 0xffffff,
    grid: [0.12, 0.3],
    edgeColor: 0xff7a1a,
    edgeAmount: 0.85,
    figure: 'athlete',
    opponent: 0x14b8a6,
    dummy: 0xff7a1a,
    figureAccent: 0x15181e,
    weapon: { dark: 0x2a2d33, light: 0xf2f2f2, core: 0xff7a1a },
    accent: '#ff8a2a',
    opponentText: '#2dd4bf',
  },
  isles: {
    id: 'isles',
    sky: 0xf0d9b5,
    materials: { floor: 0xb59a78, wall: 0xd8c3a0, platform: 0x7d9a5c },
    gridColor: 0x3b2a1a,
    grid: [0.05, 0.12],
    edgeColor: 0x3b2a1a,
    edgeAmount: 0.45,
    figure: 'robed',
    opponent: 0xc0263b,
    dummy: 0x8a8f99,
    figureAccent: 0xf3ead8,
    weapon: { dark: 0x2c2724, light: 0x6b5d50, core: 0xffc94a },
    accent: '#ffc94a',
    opponentText: '#ff6b7d',
  },
};

const STORAGE_KEY = 'kickflip.style';
let active: StyleDef | null = null;

/**
 * The style for this page: `?style=<id>` (remembered in this browser, `?style=classic`
 * resets), else the remembered one, else classic. Read once per page load.
 */
export function activeStyle(): StyleDef {
  if (active) return active;
  let id: string | null = null;
  try {
    id = new URLSearchParams(window.location.search).get('style');
    if (id && id in STYLES) localStorage.setItem(STORAGE_KEY, id);
    else id = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage blocked or no window (tests): classic.
  }
  active = STYLES[(id && id in STYLES ? id : 'classic') as StyleId];
  return active;
}
