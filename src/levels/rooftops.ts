import type { Box, Checkpoint, LevelDef, Material } from '../sim/types';
import { arrows, sign } from './hints';

function box(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  material: Material,
): Box {
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ }, material };
}

/** A gate across the course at `z`, standing on a surface at height `y`. */
function gate(z: number, y: number, halfWidth: number, respawnZ: number): Checkpoint {
  return {
    min: { x: -halfWidth, y, z: z - 0.5 },
    max: { x: halfWidth, y: y + 3, z: z + 0.5 },
    respawn: { x: 0, y, z: respawnZ },
    respawnYaw: 0,
  };
}

/** A building: walls down to -12 m, the roof at `top`. */
function roof(minX: number, minZ: number, maxX: number, maxZ: number, top: number): Box {
  return box(minX, -12, minZ, maxX, top, maxZ, 'floor');
}

/**
 * Rooftops (v2 M25): a long, flowing run over the roofs along -Z, about 200 m. Gaps
 * within a running jump, two vents to slide under (1.2 m clearance), a platform across
 * the wide street, a pad onto the tall block with the gate, a recoil long jump and a
 * row of chimneys. v2 adds a hard finale (about 300 m in all): a double recoil step, a
 * slide right into a jump, a narrow moving platform and a last long jump that needs the
 * shot backwards. Sizes from the reach limits (climb 6.9 m, jump 4.7 m, long jump 10.4 m).
 */
export const rooftops: LevelDef = {
  id: 'rooftops',
  version: 2, // v2 (v3 M29 playtest: "longer or harder"): a hard finale after vent 2
  name: 'Rooftops',
  theme: 'sunset',
  boxes: [
    roof(-4, -14, 4, 6, 0),
    roof(-4, -35, 4, -17.5, -1),
    roof(-4, -55, 4, -39, -0.5),
    // Vent 1: slide under it (or climb over with a recoil jump).
    box(-4, 0.7, -49, 4, 3.5, -45, 'wall'),
    // The wide street (14 m): the platform carries you across.
    roof(-5, -90, 5, -69, -0.5),
    // The tall block (6 m) with the gate.
    roof(-4, -110, 4, -92, 6),
    // Long jump down to the next roof (9 m gap).
    roof(-4, -140, 4, -119, 4),
    // Chimneys.
    box(-1, -6, -145, 1, 4.5, -143, 'platform'),
    box(-2, -6, -150, 0, 5, -148, 'platform'),
    box(0, -6, -155, 2, 5.5, -153, 'platform'),
    roof(-4, -180, 4, -158, 5),
    // Vent 2.
    box(-4, 6.2, -170, 4, 9, -166, 'wall'),
    // The roof after vent 2.
    roof(-4, -200, 4, -184, 2),
    // Finale (v3 M29 playtest). A double step: two recoil climbs in a row (5.5 m, 6 m).
    roof(-4, -210, 4, -200, 7.5),
    roof(-4, -232, 4, -210, 13.5),
    // A vent to slide under, right before a 4 m gap: slide into the jump.
    box(-4, 14.7, -228, 4, 17.5, -224, 'wall'),
    roof(-4, -250, 4, -236, 13),
    // A narrow platform (1.5 m) carries you over the next street.
    roof(-4, -280, 4, -266, 13),
    // The last long jump (9.5 m) needs the shot backwards; the finish roof.
    roof(-4, -305, 4, -289.5, 12),
  ],
  movers: [
    {
      min: { x: -2.5, y: -1.5, z: -60 },
      max: { x: 2.5, y: -0.5, z: -56 },
      travel: { x: 0, y: 0, z: -8 },
      period: 5,
    },
    {
      min: { x: -0.75, y: 12, z: -254 },
      max: { x: 0.75, y: 13, z: -252 },
      travel: { x: 0, y: 0, z: -10 },
      period: 6,
    },
  ],
  pads: [
    {
      min: { x: -1.5, y: -0.5, z: -88 },
      max: { x: 1.5, y: -0.2, z: -86 },
      launch: { x: 0, y: 18, z: -7 },
    },
  ],
  gates: [
    {
      min: { x: -4, y: 6, z: -104 },
      max: { x: 4, y: 14, z: -103.4 },
      target: { min: { x: -5.5, y: 9, z: -101 }, max: { x: -4.7, y: 9.8, z: -100.4 } },
    },
  ],
  spawn: { x: 0, y: 0, z: 3 },
  spawnYaw: 0,
  killY: -14,
  dummies: [],
  course: {
    checkpoints: [
      gate(-2, 0, 4, 1), // start gate
      gate(-52, -0.5, 4, -51), // after vent 1
      gate(-72, -0.5, 5, -71), // across the street
      gate(-95, 6, 4, -94), // on the tall block
      gate(-107, 6, 4, -106), // through the gate
      gate(-123, 4, 4, -122), // after the long jump
      gate(-161, 5, 4, -160), // after the chimneys
      gate(-190, 2, 4, -189), // after vent 2
      gate(-214, 13.5, 4, -213), // on top of the double step
      gate(-270, 13, 4, -269), // after the narrow platform
      gate(-300, 12, 4, -299), // finish, after the last long jump
    ],
    // v2: about 105 m more and the hardest part last; provisional until real runs.
    medals: { gold: 44, silver: 55, bronze: 72 },
    medalsProvisional: true,
    // Arrows only where the way is not obvious (v3 M29 playtest: "a few are enough").
    hints: [
      ...arrows(0, 0, -6),
      ...arrows(0, -1, -27),
      sign('slide', 0, 2.1, -45),
      ...arrows(0, -0.5, -53),
      ...arrows(0, -0.5, -79),
      sign('climb', 0, 3.2, -92),
      sign('shoot', -5.1, 8, -100.4), // under the target
      ...arrows(0, 6, -108),
      ...arrows(0, 4, -130),
      ...arrows(0, 4.5, -144),
      ...arrows(0, 5, -161),
      sign('slide', 0, 7.6, -166),
      ...arrows(0, 5, -176),
      ...arrows(0, 2, -188),
      sign('climb', 0, 4.8, -200),
      sign('climb', 0, 10.5, -210),
      ...arrows(0, 13.5, -218),
      sign('slide', 0, 16.1, -224),
      ...arrows(0, 13, -246),
      ...arrows(0, 13, -277),
      ...arrows(0, 12, -293),
    ],
  },
};
