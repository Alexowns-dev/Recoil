import { BoxGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FigureKind } from './style';

/** [width, height, depth, x, y (center), z] of one block; -Z is the front. */
type Part = [number, number, number, number, number, number];

export interface FigureGeometry {
  /** Lit, flashes on hits. Origin at the feet. */
  body: BufferGeometry;
  /** Unlit accent parts (visor, core, mask), or null. */
  accent: BufferGeometry | null;
}

function merge(parts: readonly Part[]): BufferGeometry {
  const boxes = parts.map(([w, h, d, x, y, z]) => new BoxGeometry(w, h, d).translate(x, y, z));
  const merged = mergeGeometries(boxes);
  for (const b of boxes) b.dispose();
  if (!merged) throw new Error('figure parts do not merge');
  return merged;
}

/**
 * Procedural figures for the styles in docs/DESIGN.md, built for a body of `height` x
 * `width` (the hit box; the figure only looks different, it never changes collisions).
 * Each figure is two merged meshes, so it costs two draw calls at most.
 */
export function createFigure(kind: FigureKind, width: number, height: number): FigureGeometry {
  // Parts are designed for a 1.8 m tall, 0.8 m wide body and scaled to the real one.
  const sx = width / 0.8;
  const sy = height / 1.8;
  const scale = (parts: Part[]): Part[] =>
    parts.map(([w, h, d, x, y, z]) => [w * sx, h * sy, d * sx, x * sx, y * sy, z * sx]);
  const p = FIGURES[kind];
  return {
    body: merge(scale(p.body)),
    accent: p.accent.length > 0 ? merge(scale(p.accent)) : null,
  };
}

const FIGURES: Record<FigureKind, { body: Part[]; accent: Part[] }> = {
  // Pre-M10 look: one block with a visor.
  block: {
    body: [[0.8, 1.8, 0.8, 0, 0.9, 0]],
    accent: [[0.68, 0.18, 0.1, 0, 1.5, -0.43]],
  },
  // Constructs: separate blocks with a gap at the neck, glowing chest core and eye line.
  android: {
    body: [
      [0.2, 0.8, 0.24, -0.13, 0.4, 0],
      [0.2, 0.8, 0.24, 0.13, 0.4, 0],
      [0.56, 0.6, 0.32, 0, 1.12, 0],
      [0.14, 0.6, 0.18, -0.36, 1.1, 0],
      [0.14, 0.6, 0.18, 0.36, 1.1, 0],
      [0.3, 0.28, 0.3, 0, 1.62, 0],
    ],
    accent: [
      [0.16, 0.16, 0.04, 0, 1.2, -0.17],
      [0.26, 0.05, 0.03, 0, 1.65, -0.16],
    ],
  },
  // Kinetic League: athlete with shoulder pads and a big helmet with a dark visor.
  athlete: {
    body: [
      [0.22, 0.82, 0.26, -0.12, 0.41, 0],
      [0.22, 0.82, 0.26, 0.12, 0.41, 0],
      [0.5, 0.58, 0.3, 0, 1.11, 0],
      [0.66, 0.12, 0.36, 0, 1.38, 0],
      [0.13, 0.55, 0.16, -0.34, 1.07, 0],
      [0.13, 0.55, 0.16, 0.34, 1.07, 0],
      [0.36, 0.36, 0.38, 0, 1.62, 0],
    ],
    accent: [[0.32, 0.12, 0.04, 0, 1.65, -0.19]],
  },
  // Sky Isles: stepped robe, cowl and hood with a pale mask.
  robed: {
    body: [
      [0.62, 0.5, 0.5, 0, 0.25, 0],
      [0.54, 0.45, 0.44, 0, 0.72, 0],
      [0.46, 0.4, 0.36, 0, 1.15, 0],
      [0.52, 0.14, 0.4, 0, 1.42, 0],
      [0.3, 0.32, 0.32, 0, 1.64, 0],
    ],
    accent: [[0.22, 0.24, 0.03, 0, 1.63, -0.17]],
  },
};
