import type { LevelDef, LevelTheme, Material } from '../sim/types';

/**
 * Visual styles (docs/DESIGN.md). Sky Isles with robots is the game's look since M11;
 * `classic` is the pre-M10 look, kept for comparison (`?style=classic`).
 */
export const STYLE_IDS = ['isles', 'classic'] as const;
export type StyleId = (typeof STYLE_IDS)[number];

export type FigureKind = 'block' | 'robot';

/** Sky Isles surroundings: sky dome with sun, cloud sea, rock bases, far islands. */
export interface IslesWorld {
  /** Sky color straight up (the horizon is `sky`). */
  skyTop: number;
  /** Direction toward the sun (normalized in use); also lights the level. */
  sunDir: [number, number, number];
  sunColor: number;
  cloudLight: number;
  cloudShadow: number;
  /** Rock under floors, light (top steps) to dark (deep steps). */
  rockLight: number;
  rockDark: number;
  /** Tops of the far islands. */
  islandTop: number;
}

export interface StyleDef {
  id: StyleId;
  /** Horizon, background and fog. */
  sky: number;
  /** Side faces per material. */
  materials: Record<Material, number>;
  /** Upward faces, if they differ (moss on platforms, sand on floors). */
  topColors?: Partial<Record<Material, number>>;
  /** Light on faces turned away from the sun (per channel; 0.62 gray is the classic look). */
  shade: [number, number, number];
  /** Strength of the procedural stone variation on surfaces (0 = flat colors). */
  noise: number;
  /** Grid lines blend toward this color (dark lines on light, light lines on dark). */
  gridColor: number;
  /** Strength of the 1 m and 4 m grid lines. */
  grid: [number, number];
  /** Face edges blend toward this color by `edgeAmount` (dark outlines or light bevels). */
  edgeColor: number;
  edgeAmount: number;
  world: IslesWorld | null;
  figure: FigureKind;
  /** Opponents (duel bots, online opponent). */
  opponent: number;
  dummy: number;
  /** Figure parts in a second color (robot frame, classic visor). */
  figureFrame: number;
  /** Glowing parts of figures (eyes, core). */
  figureGlow: number;
  /** First-person weapon: body, cap/grip, rings, core glow. */
  weapon: { dark: number; light: number; metal: number; core: number };
  /** HUD and menu accent (CSS color). */
  accent: string;
  /** Opponent name and score in the HUD (CSS color, lighter than `opponent` for text). */
  opponentText: string;
}

export const STYLES: Record<StyleId, StyleDef> = {
  isles: {
    id: 'isles',
    sky: 0xf2dcb8,
    materials: { floor: 0xa98d6c, wall: 0xdcc7a4, platform: 0xc9ae86 },
    topColors: { floor: 0xc9ab80, platform: 0x86a65a },
    shade: [0.52, 0.56, 0.7],
    noise: 0.1,
    gridColor: 0x3b2a1a,
    grid: [0.07, 0.14],
    edgeColor: 0xfff4dc,
    edgeAmount: 0.3,
    world: {
      skyTop: 0x5f97d6,
      // v2 M23: a little lower (was y 0.55) so walls cast readable baked shadows.
      sunDir: [0.45, 0.42, 0.3],
      sunColor: 0xffe2a8,
      cloudLight: 0xfff8ee,
      cloudShadow: 0xd8c3a6,
      rockLight: 0x8c7257,
      rockDark: 0x5b4a3b,
      islandTop: 0x8fae68,
    },
    figure: 'robot',
    opponent: 0xd8423f,
    dummy: 0x9aa1ab,
    figureFrame: 0x3a3532,
    figureGlow: 0xffd36b,
    weapon: { dark: 0x2c2724, light: 0x5e5248, metal: 0xb48a4e, core: 0xffc94a },
    accent: '#ffc94a',
    opponentText: '#ff7b6b',
  },
  classic: {
    id: 'classic',
    sky: 0xa9b7c6,
    materials: { floor: 0x8f98a3, wall: 0xd6d9de, platform: 0xe6d6bb },
    shade: [0.62, 0.62, 0.62],
    noise: 0,
    gridColor: 0x000000,
    grid: [0.1, 0.16],
    edgeColor: 0x000000,
    edgeAmount: 0.35,
    world: null,
    figure: 'block',
    opponent: 0x7c5cff,
    dummy: 0xff6a1a,
    figureFrame: 0x1a1d24,
    figureGlow: 0x1a1d24,
    weapon: { dark: 0x2b3038, light: 0xc9ced6, metal: 0x8d949e, core: 0x4de8ff },
    accent: '#4de8ff',
    opponentText: '#a38cff',
  },
};

const STORAGE_KEY = 'kickflip.style';
let active: StyleDef | null = null;

/**
 * The style for this page: `?style=<id>` (remembered in this browser), else the remembered
 * one, else Sky Isles. Read once per page load.
 */
export function activeStyle(): StyleDef {
  if (active) return active;
  let id: string | null = null;
  try {
    id = new URLSearchParams(window.location.search).get('style');
    if (id && id in STYLES) localStorage.setItem(STORAGE_KEY, id);
    else id = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage blocked or no window (tests): the default.
  }
  active = STYLES[(id && id in STYLES ? id : 'isles') as StyleId];
  return active;
}

/** Changes to the Sky Isles look per level theme (M21): each arena has its own mood. */
const THEMES: Record<LevelTheme, Partial<StyleDef> & { world?: Partial<IslesWorld> }> = {
  noon: {},
  sunset: {
    sky: 0xf7b98c,
    materials: { floor: 0xb08466, wall: 0xe3c2a2, platform: 0xc99c78 },
    topColors: { floor: 0xcfa27a, platform: 0xa48d4c },
    shade: [0.56, 0.48, 0.62],
    world: {
      skyTop: 0x5d4f9e,
      sunDir: [0.75, 0.2, 0.25],
      sunColor: 0xffa060,
      cloudLight: 0xffd8b4,
      cloudShadow: 0xa8727a,
      rockLight: 0x8a5c48,
      rockDark: 0x4c3030,
      islandTop: 0xa88d4e,
    },
  },
  dusk: {
    sky: 0x9fb0d6,
    materials: { floor: 0x8c90a0, wall: 0xc9cdd9, platform: 0x9ea6b8 },
    topColors: { floor: 0xa8adbb, platform: 0x5e9a8c },
    shade: [0.46, 0.5, 0.72],
    gridColor: 0x1b2036,
    edgeColor: 0xe6eeff,
    world: {
      skyTop: 0x1f2a5c,
      sunDir: [-0.45, 0.5, -0.35],
      sunColor: 0xc4d4ff,
      cloudLight: 0xd6def5,
      cloudShadow: 0x707aa0,
      rockLight: 0x60667e,
      rockDark: 0x343852,
      islandTop: 0x5e8c82,
    },
  },
};

/** The active style with a level's theme applied (the look of everything built after it). */
export function useLevelTheme(level: LevelDef): StyleDef {
  const base = STYLES[activeStyle().id];
  const t = THEMES[level.theme ?? 'noon'];
  active =
    base.world === null
      ? base
      : {
          ...base,
          ...t,
          materials: { ...base.materials, ...t.materials },
          topColors: { ...base.topColors, ...t.topColors },
          world: { ...base.world, ...t.world },
        };
  return active;
}
