import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Shape,
  Vector3,
} from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BlockDetail } from './figureParts';

/**
 * Shapes of the crew robots' parts (2026-11-16), each centered on the origin and as large
 * as its block (width x height x depth): tailored cross-sections, beveled boxes, cut-corner
 * plates and cylinders instead of plain boxes.
 */

/** Height, width, depth, lateral shift, front/back shift; all relative to the part. */
export type GarmentRing = readonly [number, number, number, number?, number?];

/**
 * Radians between faces up to which a garment's shading runs smooth: the octagon's 45 degree
 * corners and the folds between rings blend, the caps (about 90 degrees) stay sharp.
 */
const GARMENT_CREASE = (50 * Math.PI) / 180;

/** The octagon every garment ring follows (x, z on the unit square). */
const OUTLINE: readonly [number, number][] = [
  [0.5, 0.28],
  [0.28, 0.5],
  [-0.28, 0.5],
  [-0.5, 0.28],
  [-0.5, -0.28],
  [-0.28, -0.5],
  [0.28, -0.5],
  [0.5, -0.28],
];

/**
 * A closed tube through authored cross-sections (bottom to top), with flat folds between
 * them: sleeves, trouser legs, the torso, shoes. Faces point outward.
 */
export function garmentGeometry(
  w: number,
  h: number,
  d: number,
  rings: readonly GarmentRing[],
): BufferGeometry {
  const points = rings.map(([y, width, depth, shiftX = 0, shiftZ = 0]) =>
    OUTLINE.map(([x, z]) => [(x * width + shiftX) * w, y * h, (z * depth + shiftZ) * d] as const),
  );
  const out: number[] = [];
  const tri = (a: readonly number[], b: readonly number[], c: readonly number[]): void => {
    out.push(...a, ...b, ...c);
  };
  for (let row = 0; row < points.length - 1; row++) {
    const lower = points[row] as (typeof points)[number];
    const upper = points[row + 1] as (typeof points)[number];
    for (let i = 0; i < OUTLINE.length; i++) {
      const n = (i + 1) % OUTLINE.length;
      const a = lower[i] as readonly number[];
      const b = upper[i] as readonly number[];
      const c = lower[n] as readonly number[];
      const e = upper[n] as readonly number[];
      tri(a, b, c);
      tri(c, b, e);
    }
  }
  // Caps: a fan around the ring's center at each end.
  for (const top of [false, true]) {
    const index = top ? points.length - 1 : 0;
    const ring = points[index] as (typeof points)[number];
    const [y, , , shiftX = 0, shiftZ = 0] = rings[index] as GarmentRing;
    const center = [shiftX * w, y * h, shiftZ * d];
    for (let i = 0; i < OUTLINE.length; i++) {
      const a = ring[i] as readonly number[];
      const b = ring[(i + 1) % OUTLINE.length] as readonly number[];
      if (top) tri(center, b, a);
      else tri(center, a, b);
    }
  }
  const faceted = new BufferGeometry();
  faceted.setAttribute('position', new Float32BufferAttribute(out, 3));
  // Soft shading around the tube and along its folds; the caps keep a crisp edge.
  const geometry = toCreasedNormals(faceted, GARMENT_CREASE);
  faceted.dispose();
  return geometry;
}

/** A box with its edges cut at 10 % of its smallest side (softer light on the edges). */
export function beveledBox(w: number, h: number, d: number): BufferGeometry {
  const edge = Math.min(w, h, d) * 0.1;
  const points: Vector3[] = [];
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) {
        points.push(
          new Vector3((x * w) / 2, y * (h / 2 - edge), z * (d / 2 - edge)),
          new Vector3(x * (w / 2 - edge), (y * h) / 2, z * (d / 2 - edge)),
          new Vector3(x * (w / 2 - edge), y * (h / 2 - edge), (z * d) / 2),
        );
      }
    }
  }
  return new ConvexGeometry(points);
}

/** A cut-corner plate with a small true bevel, inside the given size (eyes, shoe straps). */
export function panelGeometry(
  width: number,
  height: number,
  depth: number,
  edge?: number,
): BufferGeometry {
  const bevel = Math.min(0.0025, depth * 0.15, width * 0.05, height * 0.05);
  const x = width / 2 - bevel;
  const y = height / 2 - bevel;
  const cut = Math.min(edge ?? Math.min(width, height) * 0.15, x * 0.7, y * 0.7);
  const shape = new Shape();
  shape.moveTo(-x + cut, -y);
  shape.lineTo(x - cut, -y);
  shape.lineTo(x, -y + cut);
  shape.lineTo(x, y - cut);
  shape.lineTo(x - cut, y);
  shape.lineTo(-x + cut, y);
  shape.lineTo(-x, y - cut);
  shape.lineTo(-x, -y + cut);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    steps: 1,
    curveSegments: 1,
  }).translate(0, 0, -depth / 2 + bevel);
}

/** The geometry of one block (centered, before its roll and position). */
export function blockShape(
  w: number,
  h: number,
  d: number,
  detail: BlockDetail | undefined,
  /** Beveled edges for a plain box (crew body parts large enough); else a sharp box. */
  bevel: boolean,
): BufferGeometry {
  const shape = detail?.shape;
  if (shape === 'garment' && detail?.rings) return garmentGeometry(w, h, d, detail.rings);
  if (shape === 'panel') return panelGeometry(w, h, d, detail?.edge);
  if (shape === 'cylinderX' || shape === 'cylinderZ') {
    const g = new CylinderGeometry(0.5, 0.5, 1, 12).toNonIndexed();
    if (shape === 'cylinderX') g.rotateZ(Math.PI / 2);
    else g.rotateX(Math.PI / 2);
    return g.scale(w, h, d);
  }
  return bevel ? beveledBox(w, h, d) : new BoxGeometry(w, h, d).toNonIndexed();
}
