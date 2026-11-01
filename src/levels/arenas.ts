import type { LevelDef } from '../sim/types';
import { duel1 } from './duel1';
import { duel2 } from './duel2';
import { duel3 } from './duel3';
import { foundry } from './foundry';

/** Menu facts about a duel arena (M21). */
export interface ArenaInfo {
  level: LevelDef;
  name: string;
  size: 'Small' | 'Medium' | 'Large' | 'Huge';
  mood: string;
  blurb: string;
}

export const ARENAS: readonly ArenaInfo[] = [
  {
    level: duel1,
    name: 'Plaza',
    size: 'Small',
    mood: 'Noon',
    blurb: 'Tight and fast. Open edges everywhere: every hit can be a ring-out.',
  },
  {
    level: duel2,
    name: 'Twin Spires',
    size: 'Medium',
    mood: 'Sunset',
    blurb: 'Terraces, a bridge between two spires and sniper nests in the corners.',
  },
  {
    level: duel3,
    name: 'Sky Crown',
    size: 'Large',
    mood: 'Dusk',
    blurb: 'Five islands, a floating crown in the middle. Recoil-jump the gaps.',
  },
  {
    level: foundry,
    name: 'Foundry',
    size: 'Huge',
    mood: 'Noon',
    blurb: 'Two factory halls, a container yard and a bridge between the roofs. Made for Brawl.',
  },
];

/** Width x depth of a level's floors in meters (for the menu). */
export function footprint(level: LevelDef): [number, number] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const b of level.boxes) {
    if (b.material !== 'floor') continue;
    minX = Math.min(minX, b.min.x);
    maxX = Math.max(maxX, b.max.x);
    minZ = Math.min(minZ, b.min.z);
    maxZ = Math.max(maxZ, b.max.z);
  }
  return [Math.round(maxX - minX), Math.round(maxZ - minZ)];
}
