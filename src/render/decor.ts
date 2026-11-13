import { Color } from 'three';
import type { Box, LevelDef } from '../sim/types';
import type { ColoredBox } from './levelMesh';
import type { StyleDef } from './style';
import { SurfaceLayer } from './textures';
import { levelProps } from './decorProps';

/** m: how far trims stand out of a face, and their height. */
const CORNICE_OUT = 0.06;
const CORNICE_H = 0.14;
const CORNICE_GAP = 0.03;
const PLINTH_OUT = 0.05;
const PLINTH_H = 0.18;
const EPS = 0.02;

type Side = 0 | 1 | 2 | 3; // +x, -x, +z, -z

/** m: cells of the lookup grid for the trims' neighbour checks on big maps. */
const CELL = 8;

/**
 * The boxes whose ground plan comes within 0.1 m of `b`'s (v4 M37 playtest: on the island
 * the checks below went through all 9000 boxes for every box). Small maps: all of them.
 */
type Near = (b: Box) => readonly Box[];

function nearIndex(boxes: readonly Box[]): Near {
  if (boxes.length < 400) return () => boxes;
  const grid = new Map<number, Box[]>();
  const key = (cx: number, cz: number): number => cx * 65536 + cz;
  const span = (b: Box, f: (cx: number, cz: number) => void): void => {
    for (
      let cx = Math.floor((b.min.x - 0.1) / CELL);
      cx <= Math.floor((b.max.x + 0.1) / CELL);
      cx++
    )
      for (
        let cz = Math.floor((b.min.z - 0.1) / CELL);
        cz <= Math.floor((b.max.z + 0.1) / CELL);
        cz++
      )
        f(cx, cz);
  };
  boxes.forEach((b) =>
    span(b, (cx, cz) => {
      const k = key(cx, cz);
      const list = grid.get(k);
      if (list) list.push(b);
      else grid.set(k, [b]);
    }),
  );
  return (b) => {
    const seen = new Set<Box>();
    span(b, (cx, cz) => {
      for (const o of grid.get(key(cx, cz)) ?? []) seen.add(o);
    });
    return [...seen];
  };
}

/** Does another box cover this side of `b` between heights y0 and y1? */
function covered(boxes: readonly Box[], b: Box, side: Side, y0: number, y1: number): boolean {
  for (const o of boxes) {
    if (o === b || o.max.y < y1 - EPS || o.min.y > y0 + EPS) continue;
    const alongX = side < 2;
    const touches =
      side === 0
        ? Math.abs(o.min.x - b.max.x) < EPS
        : side === 1
          ? Math.abs(o.max.x - b.min.x) < EPS
          : side === 2
            ? Math.abs(o.min.z - b.max.z) < EPS
            : Math.abs(o.max.z - b.min.z) < EPS;
    if (!touches) continue;
    const lo = alongX ? Math.max(o.min.z, b.min.z) : Math.max(o.min.x, b.min.x);
    const hi = alongX ? Math.min(o.max.z, b.max.z) : Math.min(o.max.x, b.max.x);
    const len = alongX ? b.max.z - b.min.z : b.max.x - b.min.x;
    if (hi - lo > len * 0.5) return true;
  }
  return false;
}

/** A band along one side of `b` from y0 to y1, standing `out` m out of the face. */
function band(b: Box, side: Side, y0: number, y1: number, out: number): ColoredBox['min'][] {
  const { min, max } = b;
  switch (side) {
    case 0:
      return [
        { x: max.x, y: y0, z: min.z - out },
        { x: max.x + out, y: y1, z: max.z + out },
      ];
    case 1:
      return [
        { x: min.x - out, y: y0, z: min.z - out },
        { x: min.x, y: y1, z: max.z + out },
      ];
    case 2:
      return [
        { x: min.x, y: y0, z: max.z },
        { x: max.x, y: y1, z: max.z + out },
      ];
    default:
      return [
        { x: min.x, y: y0, z: min.z - out },
        { x: max.x, y: y1, z: min.z },
      ];
  }
}

/** Does `b` stand on another box's top (a wall on the floor) rather than float? */
function standsOnSomething(boxes: readonly Box[], b: Box): boolean {
  return boxes.some(
    (o) =>
      o !== b &&
      Math.abs(o.max.y - b.min.y) < EPS &&
      o.min.x < b.max.x &&
      o.max.x > b.min.x &&
      o.min.z < b.max.z &&
      o.max.z > b.min.z,
  );
}

/**
 * Visual trims for a level (v2 M23), merged into the level mesh, never collide: a cornice
 * band just under every top edge facing open air, a darker plinth at the foot of walls
 * and platforms that stand on something. Thin enough (5-6 cm) that shots and feet do not
 * notice the missing collision.
 */
export function levelTrims(
  level: LevelDef,
  style: StyleDef,
  only?: ReadonlySet<Box>,
): ColoredBox[] {
  const out: ColoredBox[] = [];
  const index = nearIndex(level.boxes);
  for (const b of level.boxes) {
    // Earth, leaves and boards have no stone trim (v3 M31), nor what is not drawn.
    if (only && !only.has(b)) continue;
    if (b.hidden || b.look === 'grass' || b.look === 'dirt' || b.look === 'wood') continue;
    const base = new Color(b.color ?? style.materials[b.material]);
    const light = base.clone().lerp(new Color(style.edgeColor), 0.25);
    const dark = base.clone().multiplyScalar(0.72);
    const top = b.max.y;
    const tall = top - b.min.y;
    const boxes = index(b);
    for (const side of [0, 1, 2, 3] as const) {
      if (tall > CORNICE_H + CORNICE_GAP + 0.1) {
        const y1 = top - CORNICE_GAP;
        const y0 = y1 - CORNICE_H;
        if (!covered(boxes, b, side, y0, y1)) {
          const [min, max] = band(b, side, y0, y1, CORNICE_OUT) as [
            ColoredBox['min'],
            ColoredBox['min'],
          ];
          out.push({
            min,
            max,
            side: light,
            top: light,
            layerTop: SurfaceLayer.concrete,
            layerSide: SurfaceLayer.concrete,
          });
        }
      }
      if (b.material !== 'floor' && tall > PLINTH_H * 2 && standsOnSomething(boxes, b)) {
        const y0 = b.min.y;
        const y1 = y0 + PLINTH_H;
        if (!covered(boxes, b, side, y0, y1)) {
          const [min, max] = band(b, side, y0, y1, PLINTH_OUT) as [
            ColoredBox['min'],
            ColoredBox['min'],
          ];
          out.push({
            min,
            max,
            side: dark,
            top: dark,
            layerTop: SurfaceLayer.blocks,
            layerSide: SurfaceLayer.blocks,
          });
        }
      }
    }
  }
  // Props on the first arenas (v3 M29 playtest): baked with the trims, one mesh.
  out.push(...levelProps(level, style));
  return out;
}
