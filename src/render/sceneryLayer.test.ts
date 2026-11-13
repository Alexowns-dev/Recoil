import { describe, expect, it } from 'vitest';
import { colorFamily, sceneryLayer } from './sceneryLayer';
import { PLAIN_LAYER, SHOWPIECE_LAYER } from './sceneryShader';
import { SurfaceLayer } from './textures';

const v = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x, y, z });

describe('scenery surface layers', () => {
  it('sorts colors into material families', () => {
    expect(colorFamily(0x8a5a34)).toBe('wood');
    expect(colorFamily(0x4f8a3a)).toBe('green');
    expect(colorFamily(0xc0392b)).toBe('red');
    expect(colorFamily(0xe8e4dc)).toBe('other');
  });

  it('gives roofs tile rows or boards, trees grass', () => {
    const roof = { kind: 'gable', min: v(0, 0, 0), max: v(4, 2, 4), axis: 'x', end: 0 } as const;
    expect(sceneryLayer({ ...roof, color: 0xb5452f })).toBe(SurfaceLayer.brick);
    expect(sceneryLayer({ ...roof, color: 0x7a5432 })).toBe(SurfaceLayer.planks);
    expect(sceneryLayer({ kind: 'lump', min: v(0, 0, 0), max: v(2, 2, 2), color: 0x3f7a35 })).toBe(
      SurfaceLayer.moss,
    );
  });

  it('marks the RECOIL letter blocks, keeps glowing details plain', () => {
    const letter = { kind: 'slab', min: v(0, 3, 0), max: v(2, 4, 1), color: 0xf4efe2 } as const;
    expect(sceneryLayer(letter)).toBe(SHOWPIECE_LAYER);
    // The same color as a thin stripe is not a letter.
    expect(sceneryLayer({ ...letter, max: v(2, 3.1, 1) })).toBe(SurfaceLayer.plaster);
    expect(sceneryLayer({ ...letter, glow: 1.6 })).toBe(PLAIN_LAYER);
  });
});
