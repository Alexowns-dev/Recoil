import type { Checkpoint, LevelDef } from '../../sim/types';

function gate(z: number, respawnYaw = 0): Checkpoint {
  return {
    min: { x: -3, y: 0, z: z - 0.5 },
    max: { x: 3, y: 3, z: z + 0.5 },
    respawn: { x: 0, y: 0, z: z - 1 },
    respawnYaw,
  };
}

/** Test fixture: a straight 3-gate strip over the void, run along -Z. */
export const stripCourse: LevelDef = {
  id: 'strip',
  version: 1,
  boxes: [{ min: { x: -3, y: -1, z: -40 }, max: { x: 3, y: 0, z: 5 }, material: 'floor' }],
  spawn: { x: 0, y: 0, z: 0 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  course: {
    checkpoints: [gate(-3), gate(-15, 0.5), gate(-30)],
    medals: { gold: 4, silver: 5, bronze: 6 },
    medalsProvisional: true,
  },
};
