import type { Box, BoxLook, Material, Waypoint } from '../sim/types';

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

  /** A stack of `levels` containers on both sides (each its own box: the seams show). */
  containers(x0: number, z0: number, x1: number, z1: number, levels: number, color: number): void {
    for (let k = 0; k < levels; k++) {
      this.both(x0, k * CONTAINER_H, z0, x1, (k + 1) * CONTAINER_H, z1, 'platform', color);
    }
  }
}

/**
 * A bot graph for a map mirrored in z: points north of the middle (mirrored south), points
 * on the middle line once; links among the north points (mirrored), from north points to
 * middle points (and from their mirror images), and among the middle points.
 */
export function mirroredGraph(
  north: readonly [number, number][],
  middle: readonly [number, number][],
  northLinks: readonly [number, number][],
  toMiddle: readonly [number, number][],
  middleLinks: readonly [number, number][],
): Waypoint[] {
  const n = north.length;
  // Index: north 0..n-1, south n..2n-1, middle 2n...
  const points: [number, number][] = [
    ...north,
    ...north.map(([x, z]): [number, number] => [x, -z]),
    ...middle,
  ];
  const links: number[][] = points.map(() => []);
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
  return points.map(([x, z], i) => ({ pos: { x, y: 0, z }, links: links[i] as number[] }));
}
