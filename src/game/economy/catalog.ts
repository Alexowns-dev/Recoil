import { WeaponId } from '../../sim/config';
import type { GunColors } from '../../render/gunModels';
import type { PatternId } from '../../render/skinPatterns';
import type { Rarity } from './config';

/** Where a skin comes from: always yours, the daily shop, or the last step of a contract. */
export type SkinSource = 'free' | 'shop' | 'contract';

/** A gun skin (locker milestone 2026-11-15): owned and equipped per gun. */
export interface GunSkin {
  id: string;
  name: string;
  /** Null for the free ones. */
  rarity: Rarity | null;
  source: SkinSource;
  /** Null: the active style's own weapon colors. */
  colors: GunColors | null;
  pattern: PatternId;
  /** Contract skins belong to one gun. */
  only?: WeaponId;
  blurb: string;
}

/** A robot finish: body paint, glow and how metallic it is. */
export interface RobotFinish {
  id: string;
  name: string;
  rarity: Rarity | null;
  source: SkinSource;
  /** Null: the style's own figure color and the robot's own glow. */
  body: number | null;
  glow: number | null;
  metal: number;
  rough: number;
  /** Glow that moves: through the spectrum, a molten pulse or a slow nebula drift. */
  animated?: 'spectrum' | 'molten' | 'nebula';
}

const c = (light: number, dark: number, metal: number, core: number): GunColors => ({
  light,
  dark,
  metal,
  core,
});

const shop = (
  id: string,
  name: string,
  rarity: Rarity,
  colors: GunColors,
  pattern: PatternId,
  blurb: string,
): GunSkin => ({ id, name, rarity, source: 'shop', colors, pattern, blurb });

/**
 * Every gun skin. Ids of the twelve skins from before stay (`sandstone` is the default),
 * so stored choices and unlocks carry over.
 */
export const GUN_SKINS: readonly GunSkin[] = [
  {
    id: 'sandstone',
    name: 'Standard',
    rarity: null,
    source: 'free',
    colors: null,
    pattern: 'none',
    blurb: 'The factory finish.',
  },
  {
    id: 'carbon',
    name: 'Carbon',
    rarity: null,
    source: 'free',
    colors: c(0x2b2e33, 0x16181b, 0x8e959e, 0x3fe0ff),
    pattern: 'none',
    blurb: 'Matte graphite, a cyan core.',
  },
  shop(
    'arctic',
    'Arctic',
    'common',
    c(0xe9eef2, 0x8d98a2, 0xcfd6dc, 0x6fd0ff),
    'none',
    'Cold white with a pale blue core.',
  ),
  shop(
    'toxic',
    'Toxic',
    'common',
    c(0x2a2d2b, 0x141615, 0x9dff3a, 0x6dff5a),
    'none',
    'Charcoal and acid green.',
  ),
  shop(
    'camo',
    'Digital Camo',
    'common',
    c(0x5d6b4a, 0x2a2f24, 0x8a8f80, 0xc8ff6a),
    'camo',
    'Square-pixel woodland camo.',
  ),
  shop(
    'blueprint',
    'Blueprint',
    'common',
    c(0x1f4f8f, 0x0f2a4f, 0xdfe9f5, 0x9fd8ff),
    'blueprint',
    'Drafting blue with a white grid.',
  ),
  shop(
    'walnut',
    'Walnut',
    'common',
    c(0x6b4429, 0x2a1a10, 0xc9a46a, 0xffc070),
    'walnut',
    'Oiled wood grain and brass.',
  ),
  shop(
    'racing',
    'Racing Stripe',
    'common',
    c(0xe8e4dc, 0x1b1b1f, 0xd8332a, 0xff5a3a),
    'stripes',
    'Two red stripes nose to tail.',
  ),
  shop(
    'oni',
    'Bloodmoon',
    'rare',
    c(0xb3262c, 0x1a1214, 0xf0ece4, 0xff3b3b),
    'none',
    'Deep red lacquer, bone trim.',
  ),
  shop(
    'circuit',
    'Circuit',
    'rare',
    c(0x10232b, 0x081419, 0x26d3c4, 0x40fff0),
    'circuit',
    'Traces with pulses running through them.',
  ),
  shop(
    'neon',
    'Neon Pulse',
    'rare',
    c(0x1b1840, 0x0d0b22, 0xff3fb4, 0x40e0ff),
    'none',
    'Night violet, pink trim.',
  ),
  shop(
    'phantom',
    'Nightshade',
    'rare',
    c(0x1a1420, 0x0c090f, 0xc8ccd8, 0xa45cff),
    'none',
    'Almost black with a violet core.',
  ),
  shop(
    'solar',
    'Solar',
    'rare',
    c(0xf6f1e7, 0x3a2a20, 0xff8a2a, 0xffb347),
    'none',
    'Cream and sunset orange.',
  ),
  shop(
    'ocean',
    'Ocean',
    'rare',
    c(0x0c4f73, 0x062438, 0x7fe8ff, 0x40f0ff),
    'ocean',
    'Light dancing on deep water.',
  ),
  shop(
    'marble',
    'Marble',
    'rare',
    c(0xeeeae2, 0x2b2824, 0xd8b25a, 0xffe7a0),
    'marble',
    'White stone with gold veins.',
  ),
  shop(
    'weave',
    'Carbon Weave',
    'rare',
    c(0x26292e, 0x111316, 0xb8c0c8, 0x6fd0ff),
    'weave',
    'Real twill weave under clear coat.',
  ),
  shop(
    'frost',
    'Frost',
    'rare',
    c(0xcfe8f5, 0x5a7c92, 0xeaf6ff, 0x9fe6ff),
    'frost',
    'Ice with fine cracks.',
  ),
  shop(
    'tiger',
    'Tiger',
    'rare',
    c(0xe08a1e, 0x161210, 0x2a2420, 0xffb347),
    'tiger',
    'Orange with black stripes.',
  ),
  shop(
    'splatter',
    'Splatter',
    'rare',
    c(0xf2efe9, 0x26262b, 0x2bd1c0, 0xff4fa0),
    'splatter',
    'Paint thrown on white.',
  ),
  shop(
    'retro',
    'Retro Bit',
    'rare',
    c(0x3a2f8f, 0x14102e, 0xff4fd8, 0x40ffb0),
    'retro',
    'Chunky pixels from an old console.',
  ),
  shop(
    'relic',
    'Relic',
    'rare',
    c(0x6a4a32, 0x2a1d14, 0x5fa88a, 0x7fffd0),
    'relic',
    'Rust and verdigris on old brass.',
  ),
  shop(
    'prime',
    'Regal',
    'epic',
    c(0xf2efe8, 0x2a2620, 0xe2b448, 0xffd36b),
    'none',
    'Ivory and polished gold.',
  ),
  shop(
    'dragonfire',
    'Dragonfire',
    'epic',
    c(0x3a0f0c, 0x150605, 0xe8a33a, 0xff4a1a),
    'none',
    'Scorched red, a fire core.',
  ),
  shop(
    'lava',
    'Lava Flow',
    'epic',
    c(0x1a1210, 0x0b0706, 0x3a2a24, 0xff5a1a),
    'lava',
    'Cracked crust with lava flowing below.',
  ),
  shop(
    'holo',
    'Holo',
    'epic',
    c(0xd8dce8, 0x3a3f52, 0xf0f4ff, 0x9ff0ff),
    'holo',
    'Shifts color with the angle, scan lines.',
  ),
  shop(
    'glyph',
    'Neon Glyph',
    'epic',
    c(0x101018, 0x07070c, 0x2a2a38, 0x40ffe0),
    'glyph',
    'Glowing tribal lines that breathe.',
  ),
  shop(
    'engrave',
    'Gold Engraving',
    'epic',
    c(0xd9a93a, 0x2a1f10, 0xf2d48a, 0xfff0b0),
    'engrave',
    'Solid gold with filigree.',
  ),
  shop(
    'crystal',
    'Crystal',
    'epic',
    c(0xbfe4ff, 0x4a6a9a, 0xf0f8ff, 0xb0f0ff),
    'crystal',
    'Facets that sparkle as it turns.',
  ),
  shop(
    'comic',
    'Comic',
    'epic',
    c(0xffd23a, 0x1a1a1a, 0x3a7bff, 0xff3a3a),
    'comic',
    'Flat inks, bold edges, halftone dots.',
  ),
  shop(
    'hex',
    'Hexfield',
    'epic',
    c(0x14202a, 0x0a1016, 0x3a5060, 0x3affb0),
    'hex',
    'Hex cells with waves rolling over.',
  ),
  shop(
    'damascus',
    'Damascus',
    'epic',
    c(0x8a9098, 0x2a2d32, 0xc8ccd2, 0x9fd8ff),
    'damascus',
    'Folded steel in flowing layers.',
  ),
  shop(
    'kinetik',
    'Kinetik Racing',
    'epic',
    c(0x111418, 0x08090b, 0xd6ff3a, 0xd6ff3a),
    'sponsor',
    'Livery of a made-up race team.',
  ),
  shop(
    'ascendant',
    'Aurora',
    'legendary',
    c(0x1c1330, 0x0b0716, 0xff4fd8, 0x40f0ff),
    'aurora',
    'Runs through the spectrum.',
  ),
  shop(
    'glitch',
    'Glitch',
    'legendary',
    c(0x14141c, 0x08080c, 0x40ffe0, 0xff3fb4),
    'glitch',
    'Corrupted blocks that jump.',
  ),
  shop(
    'cosmos',
    'Cosmos',
    'legendary',
    c(0x0a0b1e, 0x05050e, 0x8a7cff, 0xb0a0ff),
    'cosmos',
    'A galaxy with twinkling stars.',
  ),
  shop(
    'plasma',
    'Plasma',
    'legendary',
    c(0x2a0b3a, 0x12051c, 0xff4fd8, 0xff7ae0),
    'plasma',
    'Waves of plasma rolling over it.',
  ),
  shop(
    'prism',
    'Prism',
    'legendary',
    c(0xeef2ff, 0x30344a, 0xffffff, 0xffffff),
    'prism',
    'Rainbow bands sweep across.',
  ),
  shop(
    'void',
    'Void',
    'legendary',
    c(0x050508, 0x020203, 0x1a1424, 0xb05cff),
    'void',
    'Black with a violet swirl at the rim.',
  ),
  {
    id: 'kickback',
    name: 'Kickback',
    rarity: 'legendary',
    source: 'contract',
    colors: c(0x16181c, 0x0b0c0e, 0xff7a1a, 0xffa040),
    pattern: 'chevron',
    only: WeaponId.pistol,
    blurb: 'Chevrons racing back like recoil.',
  },
  {
    id: 'deadeye',
    name: 'Deadeye Glass',
    rarity: 'legendary',
    source: 'contract',
    colors: c(0xdfeff5, 0x7a8a92, 0xf2f6f8, 0xff3030),
    pattern: 'glass',
    only: WeaponId.sniper,
    blurb: 'Clear glass with a red glint.',
  },
  {
    id: 'overdrive',
    name: 'Overdrive',
    rarity: 'legendary',
    source: 'contract',
    colors: c(0x1c1c20, 0x0c0c0e, 0x6a6e78, 0xffb020),
    pattern: 'overdrive',
    only: WeaponId.smg,
    blurb: 'Glows hotter with every shot.',
  },
  {
    id: 'phantomedge',
    name: 'Phantom Edge',
    rarity: 'legendary',
    source: 'contract',
    colors: c(0x20242c, 0x0c0e12, 0x9fb4d8, 0x8ff0ff),
    pattern: 'phantom',
    only: WeaponId.knife,
    blurb: 'Flickers like active camouflage.',
  },
];

const robot = (
  id: string,
  name: string,
  rarity: Rarity,
  body: number,
  glow: number,
  metal = 0.3,
  rough = 0.4,
  source: SkinSource = 'shop',
  animated?: RobotFinish['animated'],
): RobotFinish => ({
  id,
  name,
  rarity,
  source,
  body,
  glow,
  metal,
  rough,
  ...(animated ? { animated } : {}),
});

export const ROBOT_FINISHES: readonly RobotFinish[] = [
  {
    id: 'factory',
    name: 'Factory',
    rarity: null,
    source: 'free',
    body: null,
    glow: null,
    metal: 0.3,
    rough: 0.36,
  },
  robot('graphite', 'Graphite', 'common', 0x3a3d42, 0x7ff5ff, 0.5, 0.35),
  robot('ivory', 'Ivory', 'common', 0xe9e4d8, 0xffc36b, 0.15, 0.45),
  robot('sunset', 'Sunset', 'rare', 0xe0662a, 0xfff1b0, 0.25, 0.4),
  robot('cobalt', 'Cobalt', 'rare', 0x2a5bd8, 0x9fe6ff, 0.35, 0.35),
  robot('jade', 'Jade', 'rare', 0x2fa37a, 0xd6ff9a, 0.25, 0.4),
  robot('midnight', 'Midnight Gold', 'epic', 0x15161c, 0xffd36b, 0.7, 0.25),
  robot('toxicglow', 'Toxic Glow', 'epic', 0x1e2a1a, 0x7aff3a, 0.3, 0.4),
  robot('rose', 'Rose Quartz', 'epic', 0xf2b8c8, 0xff6fae, 0.2, 0.3),
  robot('molten', 'Molten', 'legendary', 0x1a1210, 0xff5a1a, 0.4, 0.5, 'shop', 'molten'),
  robot('nebula', 'Nebula', 'legendary', 0x14122a, 0x8a7cff, 0.5, 0.3, 'shop', 'nebula'),
  robot('victor', 'Victor Gold', 'legendary', 0xd9a93a, 0xfff0b0, 0.9, 0.2, 'contract'),
  robot('chrome', 'Chrome', 'epic', 0xc8ccd2, 0x9fe6ff, 1, 0.12, 'contract'),
  robot('spectrum', 'Spectrum', 'legendary', 0x1c1330, 0xff4fd8, 0.5, 0.3, 'contract', 'spectrum'),
];

export const DEFAULT_GUN_SKIN = 'sandstone';
export const DEFAULT_ROBOT_FINISH = 'factory';

export function gunSkin(id: string): GunSkin | undefined {
  return GUN_SKINS.find((s) => s.id === id);
}

export function robotFinish(id: string): RobotFinish | undefined {
  return ROBOT_FINISHES.find((s) => s.id === id);
}

/** Can this skin go on this gun? (contract skins are made for one) */
export function fitsGun(skin: GunSkin, gun: WeaponId): boolean {
  return skin.only === undefined || skin.only === gun;
}

/** Ownership keys: `<skin>@<gun>` for gun skins, `robot:<id>` for finishes. */
export const gunKey = (skin: string, gun: WeaponId): string => `${skin}@${gun}`;
export const robotKey = (finish: string): string => `robot:${finish}`;
