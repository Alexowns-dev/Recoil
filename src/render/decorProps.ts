import { Color } from 'three';
import { Prng } from '../sim/prng';
import type { Box, LevelDef } from '../sim/types';
import type { ColoredBox } from './levelMesh';
import type { StyleDef } from './style';
import { SurfaceLayer } from './textures';

/**
 * The arenas that get props (v3 M29 playtest: "the first maps look empty and boring").
 * Only things that lie flat on a face, so nothing looks solid that is not (railings and
 * crates stay out, see PROGRESS.md): vines down walls, grass hanging over the island's
 * edge, banners on tall walls and a mosaic in the floor.
 */
const DECORATED = new Set(['duel-1', 'duel-2', 'duel-3']);
/** m out of a face: thin enough to never catch the eye as a ledge. */
const FLAT = 0.03;
const EPS = 0.02;

type Side = 0 | 1 | 2 | 3; // +x, -x, +z, -z

/** A slab on `side` of `b`: `a0..a1` along the face, `y0..y1`, `out` m out of it. */
function slab(b: Box, side: Side, a0: number, a1: number, y0: number, y1: number, out: number) {
  const { min, max } = b;
  if (side === 0) return { min: { x: max.x, y: y0, z: a0 }, max: { x: max.x + out, y: y1, z: a1 } };
  if (side === 1) return { min: { x: min.x - out, y: y0, z: a0 }, max: { x: min.x, y: y1, z: a1 } };
  if (side === 2) return { min: { x: a0, y: y0, z: max.z }, max: { x: a1, y: y1, z: max.z + out } };
  return { min: { x: a0, y: y0, z: min.z - out }, max: { x: a1, y: y1, z: min.z } };
}

/** The face's extent along it (x for the z sides, z for the x sides). */
function span(b: Box, side: Side): [number, number] {
  return side < 2 ? [b.min.z, b.max.z] : [b.min.x, b.max.x];
}

/** Is there something right against this face at height `y` and position `a` along it? */
function blocked(boxes: readonly Box[], b: Box, side: Side, a: number, y: number): boolean {
  const px = side === 0 ? b.max.x + 0.1 : side === 1 ? b.min.x - 0.1 : a;
  const pz = side === 2 ? b.max.z + 0.1 : side === 3 ? b.min.z - 0.1 : a;
  return boxes.some(
    (o) =>
      o !== b &&
      px > o.min.x - EPS &&
      px < o.max.x + EPS &&
      pz > o.min.z - EPS &&
      pz < o.max.z + EPS &&
      y > o.min.y - EPS &&
      y < o.max.y + EPS,
  );
}

/** Is (x, z) on top of `floor` and under nothing else? */
function openFloor(boxes: readonly Box[], floor: Box, x: number, z: number, r: number): boolean {
  if (x - r < floor.min.x || x + r > floor.max.x || z - r < floor.min.z || z + r > floor.max.z) {
    return false;
  }
  return !boxes.some(
    (o) =>
      o !== floor &&
      o.max.y > floor.max.y &&
      x + r > o.min.x &&
      x - r < o.max.x &&
      z + r > o.min.z &&
      z - r < o.max.z,
  );
}

export function levelProps(level: LevelDef, style: StyleDef): ColoredBox[] {
  if (!DECORATED.has(level.id) || !style.world) return [];
  const rng = new Prng(level.id.length * 7919 + level.boxes.length);
  const out: ColoredBox[] = [];
  const boxes = level.boxes;
  // The island's grass, pulled toward a plain green (some themes have teal or olive tops).
  const grass = new Color(style.world.islandTop).lerp(new Color(0x5f8f3e), 0.55);
  const leaf = (k: number): Color => grass.clone().multiplyScalar(0.62 + k * 0.3);
  const add = (b: { min: Box['min']; max: Box['max'] }, color: Color, layer: number): void => {
    out.push({ ...b, side: color, top: color, layerTop: layer, layerSide: layer });
  };
  const banner = [new Color(style.accent), new Color(0x9b2f36), new Color(0x2f5d8a)];
  let bannerCount = 0;

  for (const b of boxes) {
    const tall = b.max.y - b.min.y;
    for (const side of [0, 1, 2, 3] as const) {
      const [s0, s1] = span(b, side);
      const length = s1 - s0;
      if (b.material === 'floor') {
        // Grass hanging over the island's edge, in clumps.
        for (let a = s0 + 0.4; a < s1 - 0.8; a += 0.9 + rng.next() * 1.4) {
          if (rng.next() < 0.4 || blocked(boxes, b, side, a, b.max.y - 0.1)) continue;
          // A fringe: a short band along the edge with blades of different lengths under it.
          const w = 0.5 + rng.next() * 1.1;
          const color = leaf(rng.next());
          add(
            slab(b, side, a, a + w, b.max.y - 0.12, b.max.y + 0.02, FLAT + 0.02),
            color,
            SurfaceLayer.moss,
          );
          for (let x = a; x < a + w - 0.05; x += 0.12 + rng.next() * 0.14) {
            const drop = 0.18 + rng.next() * 0.45;
            const bw = Math.min(a + w - x, 0.07 + rng.next() * 0.1);
            add(
              slab(b, side, x, x + bw, b.max.y - drop, b.max.y - 0.1, FLAT + 0.02),
              color,
              SurfaceLayer.moss,
            );
          }
        }
        continue;
      }
      if (tall < 1.4 || length < 1.5) continue;
      // Vines down walls and platforms: strands that wander from the top in short pieces,
      // leaf clumps along them and at the tips.
      if (rng.next() < 0.6) {
        const strands = 1 + Math.floor(rng.next() * 3);
        for (let k = 0; k < strands; k++) {
          let a = s0 + 0.3 + rng.next() * (length - 0.9);
          if (blocked(boxes, b, side, a, b.max.y - 0.3)) continue;
          const len = 0.6 + rng.next() * (tall * 0.75);
          const bottom = Math.max(b.min.y + 0.2, b.max.y - 0.12 - len);
          for (let y1 = b.max.y - 0.12; y1 > bottom + 0.05;) {
            const y0 = Math.max(bottom, y1 - 0.25 - rng.next() * 0.4);
            const w = 0.1 + rng.next() * 0.16;
            a = Math.min(s1 - 0.4, Math.max(s0 + 0.2, a + rng.spread(0.12)));
            add(slab(b, side, a, a + w, y0, y1, FLAT), leaf(rng.next() * 0.6), SurfaceLayer.moss);
            if (rng.next() < 0.45) {
              const c = 0.14 + rng.next() * 0.16;
              const cy = y0 + rng.next() * (y1 - y0);
              add(
                slab(b, side, a - c, a + w + c, cy - c, cy + c, FLAT + 0.015),
                leaf(0.7),
                SurfaceLayer.moss,
              );
            }
            y1 = y0;
          }
          add(
            slab(b, side, a - 0.14, a + 0.36, bottom - 0.14, bottom + 0.22, FLAT + 0.02),
            leaf(0.85),
            SurfaceLayer.moss,
          );
        }
      }
      // Banners on the tall walls: a cloth on a rod, with a light band near the hem.
      if (
        b.material === 'wall' &&
        tall >= 2.6 &&
        length >= 3 &&
        bannerCount < 8 &&
        rng.next() < 0.35
      ) {
        const mid = (s0 + s1) / 2 + rng.spread(0.25) * (length - 1.4);
        const y1 = b.max.y - 0.3;
        if (blocked(boxes, b, side, mid, y1 - 1)) continue;
        const color = banner[bannerCount % banner.length] as Color;
        bannerCount++;
        add(
          slab(b, side, mid - 0.45, mid + 0.45, y1 - 1.9, y1, FLAT),
          color,
          SurfaceLayer.cladding,
        );
        add(
          slab(b, side, mid - 0.45, mid + 0.45, y1 - 1.62, y1 - 1.5, FLAT + 0.01),
          new Color(0xf3e6c8),
          SurfaceLayer.cladding,
        );
        add(
          slab(b, side, mid - 0.58, mid + 0.58, y1 - 0.06, y1 + 0.04, 0.07),
          new Color(0x3a322b),
          SurfaceLayer.plates,
        );
      }
    }
  }

  // A mosaic in the floor around the middle: two rings of inlaid tiles, 1 cm proud.
  const floor = boxes.find(
    (b) => b.material === 'floor' && b.min.x < 0 && b.max.x > 0 && b.min.z < 0 && b.max.z > 0,
  );
  if (floor) {
    const y = floor.max.y;
    const inlay = [
      new Color(style.accent).multiplyScalar(0.85),
      new Color(0xc9b38e),
      new Color(0x8a5a3c),
    ];
    for (const [radius, count, size] of [
      [3.6, 8, 0.6],
      [5.4, 16, 0.38],
    ] as const) {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (radius > 4 ? Math.PI / count : 0);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        if (!openFloor(boxes, floor, x, z, size)) continue;
        add(
          {
            min: { x: x - size / 2, y, z: z - size / 2 },
            max: { x: x + size / 2, y: y + 0.012, z: z + size / 2 },
          },
          inlay[(i + (radius > 4 ? 1 : 0)) % inlay.length] as Color,
          SurfaceLayer.tiles,
        );
      }
    }
  }
  return out;
}
