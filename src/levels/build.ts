import type { Box, BoxLook, Material, SceneryDef, Waypoint } from '../sim/types';

/** m: one container's height. */
export const CONTAINER_H = 2.6;

/**
 * Builds the boxes of a map that is mirrored in z (v3 M29): `add` places one
 * box, `both` a box north of the middle and its mirror image south.
 */
export class MirrorBuilder {
  readonly boxes: Box[] = [];

  add(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    material: Material,
    color?: number,
    topColor?: number,
    look?: BoxLook,
  ): void {
    const b: Box = { min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 }, material };
    if (color !== undefined) b.color = color;
    if (topColor !== undefined) b.topColor = topColor;
    if (look !== undefined) b.look = look;
    this.boxes.push(b);
  }

  both(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    material: Material,
    color?: number,
    topColor?: number,
    look?: BoxLook,
  ): void {
    this.add(x0, y0, z0, x1, y1, z1, material, color, topColor, look);
    this.add(x0, y0, -z1, x1, y1, -z0, material, color, topColor, look);
  }

  /** A box that collides and is not drawn (`LevelDef.scenery` shows what is there). */
  hidden(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    castsShadow = true,
  ): void {
    const b: Box = {
      min: { x: x0, y: y0, z: z0 },
      max: { x: x1, y: y1, z: z1 },
      material: 'wall',
      hidden: true,
    };
    if (!castsShadow) b.noShadow = true;
    this.boxes.push(b);
  }

  hiddenBoth(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    castsShadow = true,
  ): void {
    this.hidden(x0, y0, z0, x1, y1, z1, castsShadow);
    this.hidden(x0, y0, -z1, x1, y1, -z0, castsShadow);
  }

  /** A stack of `levels` containers on both sides (each its own box: the seams show). */
  containers(x0: number, z0: number, x1: number, z1: number, levels: number, color: number): void {
    for (let k = 0; k < levels; k++) {
      this.both(x0, k * CONTAINER_H, z0, x1, (k + 1) * CONTAINER_H, z1, 'platform', color);
    }
  }
}

/** `s` and its mirror image across the middle line (z = 0). */
export function mirrored(s: SceneryDef): SceneryDef[] {
  if (s.kind === 'hills') return [s];
  if (s.kind === 'cylinder') return [s, { ...s, z: -s.z }];
  return [
    s,
    { ...s, min: { ...s.min, z: -s.max.z }, max: { ...s.max, z: -s.min.z } } as SceneryDef,
  ];
}

/** m a roof's hidden steps rise, each. Under the eye height over any step, so the view stays out. */
const ROOF_STEP = 0.5;

/**
 * A pitched roof on both sides of the middle line: the shape to see, hidden steps inside it
 * to stand on. A flat slab under it stays the ceiling. `[x0, x1] x [z0, z1]` includes the
 * overhang, the ridge runs along `axis`.
 */
export function pitchedRoof(
  b: MirrorBuilder,
  out: SceneryDef[],
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  eave: number,
  ridge: number,
  axis: 'x' | 'z',
  color: number,
  end: number,
): void {
  out.push(
    ...mirrored({
      kind: 'gable',
      min: { x: x0, y: eave, z: z0 },
      max: { x: x1, y: ridge, z: z1 },
      axis,
      color,
      end,
    }),
  );
  const rise = ridge - eave;
  const steps = Math.floor(rise / ROOF_STEP);
  for (let k = 0; k < steps; k++) {
    // How much of the width is left at the top of this step (inside the slopes).
    const left = 1 - ((k + 1) * ROOF_STEP) / rise;
    const y0 = eave + k * ROOF_STEP;
    const y1 = y0 + ROOF_STEP;
    if (axis === 'x') {
      const mid = (z0 + z1) / 2;
      const half = ((z1 - z0) / 2) * left;
      if (half > 0.2) b.hiddenBoth(x0, y0, mid - half, x1, y1, mid + half);
    } else {
      const mid = (x0 + x1) / 2;
      const half = ((x1 - x0) / 2) * left;
      if (half > 0.2) b.hiddenBoth(mid - half, y0, z0, mid + half, y1, z1);
    }
  }
}

/** A bot graph's point: x, z and (other floors) the floor's height. */
export type GraphPoint = readonly [number, number] | readonly [number, number, number];

/**
 * A bot graph for a map mirrored in z: points north of the middle (mirrored south), points
 * on the middle line once; links among the north points (mirrored), from north points to
 * middle points (and from their mirror images), and among the middle points. `jumps`: one
 * way from a north point to a north point (mirrored), a jump pad's launch or a drop.
 */
export function mirroredGraph(
  north: readonly GraphPoint[],
  middle: readonly GraphPoint[],
  northLinks: readonly [number, number][],
  toMiddle: readonly [number, number][],
  middleLinks: readonly [number, number][],
  jumps: readonly [number, number][] = [],
): Waypoint[] {
  const n = north.length;
  // Index: north 0..n-1, south n..2n-1, middle 2n...
  const points: GraphPoint[] = [
    ...north,
    ...north.map((p): GraphPoint => [p[0], -p[1], p[2] ?? 0]),
    ...middle,
  ];
  const links: number[][] = points.map(() => []);
  const oneWay: number[][] = points.map(() => []);
  const link = (a: number, b: number): void => {
    (links[a] as number[]).push(b);
    (links[b] as number[]).push(a);
  };
  for (const [a, b] of northLinks) {
    link(a, b);
    link(a + n, b + n);
  }
  for (const [a, b] of toMiddle) {
    link(a, 2 * n + b);
    link(a + n, 2 * n + b);
  }
  for (const [a, b] of middleLinks) link(2 * n + a, 2 * n + b);
  for (const [a, b] of jumps) {
    (oneWay[a] as number[]).push(b);
    (oneWay[a + n] as number[]).push(b + n);
  }
  return points.map((p, i) => {
    const wp: Waypoint = {
      pos: { x: p[0], y: p[2] ?? 0, z: p[1] },
      links: links[i] as number[],
    };
    if ((oneWay[i] as number[]).length > 0) wp.jumps = oneWay[i] as number[];
    return wp;
  });
}
