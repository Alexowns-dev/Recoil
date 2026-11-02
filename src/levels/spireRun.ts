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

/**
 * Spire Run (v2 M25): a vertical course along -Z, from 0 m up to 24 m. A recoil climb, a
 * jump pad onto the first spire, a lift, a platform gliding over a gap, a gate that opens
 * when its target is shot, a recoil long jump and a last pad onto the summit.
 * Sizes from the reach limits: running jump 4.7 m, recoil climb 6.9 m, long jump 10.4 m;
 * a pad at 18 m/s rises 7.4 m.
 */
export const spireRun: LevelDef = {
  id: 'spire-run',
  version: 2, // v2 (v3 M29 playtest): a beam to slide under before the last pad
  name: 'Spire Run',
  theme: 'dusk',
  boxes: [
    // Start.
    box(-4, -1, -4, 4, 0, 6, 'floor'),
    // A: a step, then a recoil climb onto a 5 m block.
    box(-3, -1, -10, 3, 1, -7, 'platform'),
    box(-3, -2, -16, 3, 5, -12, 'platform'),
    // B: the pad at the block's end throws onto the first spire (10.5 m).
    box(-3, -2, -24, 3, 10.5, -19, 'wall'),
    // C: the lift (a mover) up to the second spire (18.5 m).
    box(-3, 4, -34, 3, 18.5, -30, 'wall'),
    // D: a platform glides over the gap to the long ledge with the gate.
    box(-3, 12, -60, 3, 18.5, -47, 'floor'),
    // E: recoil long jump to the last ledge, then a pad onto the summit.
    box(-4, 12, -80, 4, 18, -69, 'floor'),
    // A beam to slide under (1.2 m clearance) on the way to the pad, or climb over.
    box(-4, 19.2, -75, 4, 21, -73, 'wall'),
    box(-3, 10, -90, 3, 24, -84, 'wall'),
  ],
  movers: [
    // The lift: from the first spire's height to 0.5 m above the second's (step off
    // during the top second), 3 s each way.
    {
      min: { x: -2, y: 9.5, z: -29 },
      max: { x: 2, y: 10.5, z: -25 },
      travel: { x: 0, y: 8.5, z: 0 },
      period: 6,
    },
    // Over the gap: 8 m out and back in 5 s.
    {
      min: { x: -2, y: 17.5, z: -38 },
      max: { x: 2, y: 18.5, z: -35 },
      travel: { x: 0, y: 0, z: -8 },
      period: 5,
    },
  ],
  pads: [
    {
      min: { x: -1.5, y: 5, z: -15.5 },
      max: { x: 1.5, y: 5.3, z: -14 },
      launch: { x: 0, y: 18, z: -5 },
    },
    {
      min: { x: -1.5, y: 18, z: -79 },
      max: { x: 1.5, y: 18.3, z: -77 },
      launch: { x: 0, y: 18, z: -8 },
    },
  ],
  gates: [
    // 8 m tall (higher than a two-charge climb); the target floats to the right.
    {
      min: { x: -3, y: 18.5, z: -52 },
      max: { x: 3, y: 26.5, z: -51.4 },
      target: { min: { x: 3.5, y: 21, z: -50 }, max: { x: 4.3, y: 21.8, z: -49.4 } },
    },
  ],
  spawn: { x: 0, y: 0, z: 3 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  course: {
    checkpoints: [
      gate(-3, 0, 4, 2), // start gate
      gate(-14, 5, 3, -13), // on the recoil block
      gate(-21.5, 10.5, 3, -21), // first spire
      gate(-32, 18.5, 3, -31), // second spire, after the lift
      gate(-48.5, 18.5, 3, -48), // across the gap
      gate(-56, 18.5, 3, -55), // through the gate
      gate(-72, 18, 4, -71), // after the long jump
      gate(-87, 24, 3, -87), // summit
    ],
    medals: { gold: 26, silver: 34, bronze: 45 },
    medalsProvisional: true,
    hints: [
      ...arrows(0, 0, -1.5),
      ...arrows(0, 1, -8.5),
      sign('climb', 0, 3, -12),
      ...arrows(0, 5, -13),
      ...arrows(0, 10.5, -22.5),
      ...arrows(0, 18.5, -33),
      ...arrows(0, 18.5, -49.5),
      sign('shoot', 3.9, 20, -49.4), // under the target
      ...arrows(0, 18.5, -55, -58.5),
      ...arrows(0, 18, -71),
      sign('slide', 0, 20.1, -73),
      ...arrows(0, 18, -74),
    ],
  },
};
