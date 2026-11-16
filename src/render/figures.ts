import { BufferAttribute, Color, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crewBlocks } from './crew';
import { FIRST_GUN, LAST_GUN, PIVOTS, POSE_SIZE, Part, type Block } from './figureParts';
import { blockShape } from './figureShapes';
import type { FigureKind } from './style';

export {
  ARM_YAW_L,
  ARM_YAW_R,
  FIRST_GUN,
  FRAME,
  PART_COUNT,
  Part,
  TWIST,
  type Block,
} from './figureParts';
export { posable } from './figureShader';

/** One block of the break-apart effect (design units scaled to the body). */
export interface FigurePiece {
  size: [number, number, number];
  center: [number, number, number];
  /** Of the figure's color (figures without paint). */
  shade: number;
  /** Its own color (crew robots), or null. */
  paint: number | null;
  /** Takes the figure's finish / team color. */
  dye: boolean;
}

export interface FigureGeometry {
  /** Lit, flashes on hits; vertex colors paint the parts. */
  body: BufferGeometry;
  /** Unlit glowing parts (eyes, gun strips, classic visor), or null. */
  glow: BufferGeometry | null;
  /** The blocks, for the break-apart effect. */
  pieces: FigurePiece[];
}

export const FIGURES: Record<FigureKind, { body: readonly Block[]; glow: readonly Block[] }> = {
  // Pre-M10 look: one block with a visor.
  block: {
    body: [[Part.fixed, 0.8, 1.8, 0.8, 0, 0.9, 0, 1]],
    glow: [[Part.fixed, 0.68, 0.18, 0.1, 0, 1.5, -0.43, 1]],
  },
  // The crew robot in its first outfit (EntityView picks each figure's own robot).
  robot: crewBlocks({ kind: 'jersey', jacket: 0x25858c, cream: 0xe7cba1 }),
};

const paintColor = new Color();

function build(blocks: readonly Block[], sx: number, sy: number, shaded: boolean): BufferGeometry {
  const parts = blocks.map(([part, w, h, d, x, y, z, shade, paint, detail]) => {
    const g = blockShape(
      w * sx,
      h * sy,
      d * sx,
      detail,
      shaded && paint !== undefined && Math.min(w, h, d) > 0.07,
    );
    const n = g.getAttribute('position').count;
    // Where each vertex sits within its block (-0.5..0.5): seams follow the part.
    const position = g.getAttribute('position');
    const local = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      local[i * 3] = position.getX(i) / (w * sx);
      local[i * 3 + 1] = position.getY(i) / (h * sy);
      local[i * 3 + 2] = position.getZ(i) / (d * sx);
    }
    if (detail?.roll) g.rotateZ(detail.roll);
    g.translate(x * sx, y * sy, z * sx);
    const pivot = PIVOTS[part] as [number, number, number];
    const pivotAttr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pivotAttr.set([pivot[0] * sx, pivot[1] * sy, pivot[2] * sx], i * 3);
    // How far a face is from facing along an axis: beveled edges catch a little light.
    const normal = g.getAttribute('normal');
    const edge = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const axis = Math.max(
        Math.abs(normal.getX(i)),
        Math.abs(normal.getY(i)),
        Math.abs(normal.getZ(i)),
      );
      edge[i] = Math.min(1, (1 - axis) * 3);
    }
    g.setAttribute('aCrewLocal', new BufferAttribute(local, 3));
    g.setAttribute('aEdge', new BufferAttribute(edge, 1));
    g.setAttribute(
      'aSurface',
      new BufferAttribute(new Float32Array(n).fill(detail?.surface ?? 0), 1),
    );
    g.setAttribute('aDye', new BufferAttribute(new Float32Array(n).fill(detail?.dye ?? 0), 1));
    g.setAttribute('aPart', new BufferAttribute(new Float32Array(n).fill(part), 1));
    g.setAttribute('aPivot', new BufferAttribute(pivotAttr, 3));
    if (shaded) {
      const color = new Float32Array(n * 3).fill(shade);
      if (paint !== undefined) {
        paintColor.setHex(paint);
        for (let i = 0; i < n; i++) paintColor.toArray(color, i * 3);
      }
      g.setAttribute('color', new BufferAttribute(color, 3));
    }
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('figure parts do not merge');
  return merged;
}

/**
 * Procedural figures (docs/DESIGN.md), built for a body of `height` x `width` (the hit box;
 * the figure only looks different, it never changes collisions). Each figure is two merged
 * meshes, so it costs two draw calls; the parts move in the vertex shader (see posable).
 */
export function createFigure(
  kind: FigureKind,
  width: number,
  height: number,
  blocks: { body: readonly Block[]; glow: readonly Block[] } = FIGURES[kind],
): FigureGeometry {
  const sx = width / 0.8;
  const sy = height / 1.8;
  return {
    body: build(blocks.body, sx, sy, true),
    glow: blocks.glow.length > 0 ? build(blocks.glow, sx, sy, false) : null,
    // Guns are not part of the break-apart (only the held one is visible).
    pieces: blocks.body
      .filter(([part]) => part < FIRST_GUN || part > LAST_GUN)
      .map(([, w, h, d, x, y, z, shade, paint, detail]) => ({
        size: [w * sx, h * sy, d * sx],
        center: [x * sx, y * sy, z * sx],
        shade,
        paint: paint ?? null,
        dye: (detail?.dye ?? 0) > 0,
      })),
  };
}

/**
 * Per-figure pose: one angle per part (radians about X, + swings forward / looks up), then
 * the upper body's twist (radians about the vertical axis, see TWIST).
 */
export type Pose = Float32Array;

export function createPose(): Pose {
  return new Float32Array(POSE_SIZE);
}
