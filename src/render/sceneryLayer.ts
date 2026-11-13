import { Color } from 'three';
import type { SceneryDef } from '../sim/types';
import { PLAIN_LAYER, SHOWPIECE_LAYER } from './sceneryShader';
import { SurfaceLayer } from './textures';

/**
 * Which surface texture layer a piece of scenery takes with the new graphics (render only):
 * by its kind and, for pieces that come in many materials, by its color: wood browns get
 * planks, greens grass, tile reds the brick rows, the rest smooth plaster or concrete.
 */
type Family = 'wood' | 'green' | 'red' | 'other';

const hsl = { h: 0, s: 0, l: 0 };
const c = new Color();

export function colorFamily(hex: number): Family {
  c.setHex(hex).getHSL(hsl);
  const deg = hsl.h * 360;
  if (hsl.s > 0.2 && deg >= 70 && deg <= 170) return 'green';
  if (hsl.s > 0.4 && (deg < 14 || deg > 340)) return 'red';
  if (hsl.s > 0.2 && deg >= 14 && deg <= 50 && hsl.l < 0.62) return 'wood';
  return 'other';
}

/** The island's RECOIL letters: 1 m high, 1 m deep slabs in their color (placesB.ts). */
const LETTER_COLOR = 0xf4efe2;

export function sceneryLayer(s: SceneryDef): number {
  switch (s.kind) {
    case 'lump':
    case 'hills':
      return SurfaceLayer.moss;
    case 'cylinder':
      // Posts and trunks: the earth layer reads as bark or grain without the boards' horizontal
      // seams (they ran across the posts).
      return colorFamily(s.color) === 'wood' ? SurfaceLayer.dirt : SurfaceLayer.concrete;
    case 'gable':
      return colorFamily(s.color) === 'wood' ? SurfaceLayer.planks : SurfaceLayer.brick;
    case 'slab': {
      if (
        s.color === LETTER_COLOR &&
        s.glow === undefined &&
        s.max.y - s.min.y === 1 &&
        s.max.z - s.min.z === 1
      )
        return SHOWPIECE_LAYER;
      // Glowing details (lamps, signs) keep their plain color.
      if (s.glow !== undefined) return PLAIN_LAYER;
      const family = colorFamily(s.color);
      if (family === 'wood') return SurfaceLayer.planks;
      if (family === 'green') return SurfaceLayer.moss;
      return SurfaceLayer.plaster;
    }
    default:
      return PLAIN_LAYER;
  }
}

/** The letters' metal (brushed gold) instead of their chalk white. */
export const SHOWPIECE_COLOR = 0xf2c25a;
