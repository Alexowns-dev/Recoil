import { findGround, fitsAt } from '../../sim/collision';
import { indexBoxes } from '../../sim/grid';
import type { DuelDef, LevelDef, SpawnPoint } from '../../sim/types';
import { CELL, CELLS, GROUND_LOOK, HALF, Kit } from './kit';
import { buildWaypoints } from './nav';
import { depot, port, stadium, town } from './placesA';
import { castle, farm, henge, mesa, northwatch } from './placesB';
import {
  airfield,
  bazaar,
  chapel,
  ironworks,
  lake,
  lighthouse,
  oddities,
  resort,
  scrapyard,
  treehouses,
} from './placesC';
import { CHUNK, groundBoxes, paintBase, road, scatter } from './terrain';

/** Roads between the places (map coordinates), one ground cell wide. */
const ROADS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [80, 20],
    [120, -6],
    [184, -6],
    [238, 20],
  ],
  [
    [0, 100],
    [6, 150],
    [12, 180],
  ],
  [
    [12, 250],
    [0, 262],
  ],
  [
    [0, -60],
    [-4, -128],
    [-8, -172],
    [14, -222],
  ],
  [
    [-80, 20],
    [-116, 44],
    [-184, 30],
    [-200, -10],
  ],
  [
    [-76, -56],
    [-92, -62],
  ],
  [
    [-48, -112],
    [-26, -140],
  ],
  [
    [-196, -134],
    [-196, -118],
    [-150, -92],
    [-146, -66],
    [-92, -62],
  ],
  [
    [80, 20],
    [96, -36],
  ],
  [
    [96, -106],
    [134, -116],
    [134, -150],
  ],
  [
    [238, -150],
    [262, -112],
  ],
  [
    [262, -46],
    [270, -44],
  ],
  [
    [-34, 178],
    [-120, 172],
    [-126, 168],
  ],
  [
    [-190, 205],
    [-200, 216],
  ],
  [
    [150, 104],
    [170, 122],
  ],
  [
    [56, 250],
    [124, 250],
  ],
  [
    [-80, 84],
    [-78, 50],
    [-80, 22],
  ],
  [
    [178, 200],
    [176, 236],
  ],
];

/** The sky island (v4 M34): a floating plaza high over the town, the start of every match. */
export const SKY = { x: 0, y: 220, z: 20, half: 16 };

function skyIsland(kit: Kit): void {
  const { x, y, z, half: h } = SKY;
  const f = kit.frame(x, z);
  const top = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    y0: number,
    y1: number,
    color: number,
  ): void => {
    // Casts no shadow: the town 220 m below stays in the sun, and its bake stays small.
    kit.boxes.push({
      min: { x: x + x0, y: y0, z: z + z0 },
      max: { x: x + x1, y: y1, z: z + z1 },
      material: 'platform',
      color,
      topColor: color,
      look: 'stone',
      noShadow: true,
    });
  };
  top(-h, -h, h, h, y - 1.2, y, 0xdcc7a4);
  // Rock underneath, and four glowing posts at the corners to aim the jump.
  f.lump(-h + 1, y - 22, -h + 1, h - 1, y - 2, h - 1, 0x8a8f72);
  for (const [px, pz] of [
    [-h + 1, -h + 1],
    [h - 1, -h + 1],
    [-h + 1, h - 1],
    [h - 1, h - 1],
  ] as const) {
    f.slab(px - 0.3, y, pz - 0.3, px + 0.3, y + 2.4, pz + 0.3, 0xffd88a, 0xffc85a);
  }
}

let made: LevelDef | null = null;

/**
 * Halcyon Isle (v4 M33): the Battle Royale island, about 650 m across. Built on first use:
 * a town, a port, a castle in the snow, a mesa with temple ruins, a desert bazaar with a
 * pyramid, an ironworks, a resort, an airfield and more, with woods, roads and a lake
 * between them. Everything is boxes like the arenas; trees and roofs are scenery around
 * hidden colliders. Lift pads lead up, a recoil jump always works too.
 */
export function royale(): LevelDef {
  if (made) return made;
  const kit = new Kit();
  paintBase(kit);
  for (const build of [
    town,
    port,
    depot,
    stadium,
    farm,
    mesa,
    castle,
    northwatch,
    henge,
    resort,
    bazaar,
    ironworks,
    scrapyard,
    airfield,
    treehouses,
    chapel,
    lighthouse,
    lake,
  ]) {
    build(kit);
  }
  for (const r of ROADS) road(kit, r);
  oddities(kit);
  scatter(kit);
  groundBoxes(kit);
  skyIsland(kit);

  // Loot only where a body can stand: a crate or a tree may have taken a room's spot.
  indexBoxes(kit.boxes);
  const body = { halfWidth: 0.4, height: 1.8 };
  const keep = kit.loot.map((p) => fitsAt(p, kit.boxes, body) && findGround(p, kit.boxes, body));
  const loot = kit.loot.filter((_, i) => keep[i]);
  const lootRank = kit.lootRank.filter((_, i) => keep[i]);

  const spawn = { x: 9, y: 0, z: 31 };
  let duel: DuelDef | null = null;
  const makeDuel = (): DuelDef => {
    const waypoints = buildWaypoints(kit.boxes, kit.nodes, spawn);
    // Spawns for bot matches on the island: open ground, spread over all of it.
    const open = waypoints.filter((w) => w.pos.y === 0 && w.links.length >= 4);
    const every = Math.max(1, Math.floor(open.length / 64));
    const spawns: SpawnPoint[] = open
      .filter((_, i) => i % every === 0)
      .map((w, i) => ({ pos: { ...w.pos }, yaw: (i * 2.4) % (Math.PI * 2) }));
    return { spawns, waypoints };
  };
  made = {
    id: 'royale',
    version: 1,
    name: 'Halcyon Isle',
    theme: 'meadow',
    water: -1.3,
    chunk: CHUNK,
    boxes: kit.boxes,
    scenery: kit.scenery,
    pads: kit.pads,
    places: kit.places,
    loot,
    lootRank,
    // Walking the island alone starts on the sky island too: jump off and glide down.
    spawn: { x: SKY.x, y: SKY.y, z: SKY.z + 6 },
    spawnYaw: 0,
    sky: SKY,
    ground: { half: HALF, cell: CELL, count: CELLS, cells: kit.ground, looks: GROUND_LOOK },
    killY: -8,
    dummies: [],
    get duel(): DuelDef {
      return (duel ??= makeDuel());
    },
  };
  return made;
}
