import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Box } from '../sim/types';
import { bakeLight } from './lightmap';

const floor: Box = {
  min: { x: -10, y: -1, z: -10 },
  max: { x: 10, y: 0, z: 10 },
  material: 'floor',
};
const roof: Box = {
  min: { x: -2, y: 3, z: -2 },
  max: { x: 2, y: 3.5, z: 2 },
  material: 'platform',
};

/** Baked sun and occlusion (0..1) on the floor's top face at (x, z). */
function sample(boxes: Box[], x: number, z: number): { sun: number; ao: number } {
  const bake = bakeLight(boxes, boxes, new Vector3(0, 1, 0), 0.5);
  const f = 2; // box 0, face +Y
  const [x0, y0] = [bake.rects[f * 4] as number, bake.rects[f * 4 + 1] as number];
  const i = Math.floor((x + 10) / 0.5);
  const j = Math.floor((z + 10) / 0.5);
  const o = ((y0 + j) * bake.width + x0 + i) * 4;
  const data = bake.texture.image.data as Uint8Array;
  return { sun: (data[o] as number) / 255, ao: (data[o + 1] as number) / 255 };
}

describe('baked light (v2 M23)', () => {
  it('shadows the floor under a platform and leaves the open floor lit', () => {
    expect(sample([floor, roof], 0, 0).sun).toBe(0);
    expect(sample([floor, roof], 7, 7).sun).toBe(1);
  });

  it('darkens the floor at the foot of a wall (ambient occlusion)', () => {
    const wall: Box = { min: { x: 0, y: 0, z: -10 }, max: { x: 1, y: 3, z: 10 }, material: 'wall' };
    const near = sample([floor, wall], -0.25, 0).ao;
    const open = sample([floor, wall], -7, 0).ao;
    expect(open).toBeGreaterThan(0.95);
    expect(near).toBeLessThan(open - 0.15);
  });
});
