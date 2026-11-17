import type { LevelDef, SceneryDef, Vec3 } from '../../sim/types';
import { Kit } from './kit';
import { SKY, skyIsland } from './skyIsland';

/** Id of the menu's Battle Royale backdrop (never played: no spawns for a match). */
export const SKY_LOBBY_ID = 'royale-lobby';

let made: LevelDef | null = null;

const at = (p: Vec3): Vec3 => ({ x: p.x - SKY.x, y: p.y - SKY.y, z: p.z - SKY.z });

function moved(s: SceneryDef): SceneryDef {
  switch (s.kind) {
    case 'hills':
      return s;
    case 'cylinder':
      return { ...s, x: s.x - SKY.x, z: s.z - SKY.z, y0: s.y0 - SKY.y, y1: s.y1 - SKY.y };
    default:
      return { ...s, min: at(s.min), max: at(s.max) };
  }
}

/**
 * Skyhaven alone, for the main menu's Battle Royale backdrop (lobby, 2026-11-17): the floating
 * island every match starts on, with its plaza, beacon, diving boards and waterfalls, moved so
 * its plaza is at the origin, above the clouds like the arenas. A few hundred boxes instead of
 * the whole island's ten thousand: it builds and lights like an arena, without the island's
 * start freeze (`menuIsland.ts` history).
 */
export function skyLobby(): LevelDef {
  if (made) return made;
  const kit = new Kit();
  skyIsland(kit);
  made = {
    id: SKY_LOBBY_ID,
    version: 1,
    // Noon, not the island's meadow: meadow rings a map with hills at ground height, which hung
    // as dark blocks in the air round a sky island; noon puts floating islands round it.
    theme: 'noon',
    boxes: kit.boxes.map((b) => ({ ...b, min: at(b.min), max: at(b.max) })),
    scenery: kit.scenery.map(moved),
    spawn: { x: 0, y: 0, z: 6 },
    spawnYaw: 0,
    killY: -90,
    dummies: [],
  };
  return made;
}
