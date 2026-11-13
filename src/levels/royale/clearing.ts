import { Ground, type Kit } from './kit';
import { inland } from './terrain';

/** Drops the items marked in `drop`, keeping the order. */
function compact<T>(list: T[], drop: Uint8Array): void {
  let w = 0;
  for (let i = 0; i < list.length; i++) if (!drop[i]) list[w++] = list[i] as T;
  list.length = w;
}

/** Takes the scattered trees and boulders standing in the rectangle out again. */
export function unscatter(kit: Kit, x0: number, z0: number, x1: number, z1: number): void {
  const dropBox = new Uint8Array(kit.boxes.length);
  const dropScenery = new Uint8Array(kit.scenery.length);
  const keep: typeof kit.scattered = [];
  for (const s of kit.scattered) {
    if (s.x > x0 - 4 && s.x < x1 + 4 && s.z > z0 - 4 && s.z < z1 + 4) {
      dropBox.fill(1, s.boxes[0], s.boxes[1]);
      dropScenery.fill(1, s.scenery[0], s.scenery[1]);
    } else keep.push(s);
  }
  // Indices shift by what was dropped before them.
  const shift = (drop: Uint8Array): Int32Array => {
    const before = new Int32Array(drop.length + 1);
    for (let i = 0; i < drop.length; i++)
      before[i + 1] = (before[i] as number) + (drop[i] as number);
    return before;
  };
  const sb = shift(dropBox);
  const ss = shift(dropScenery);
  for (const s of keep) {
    s.boxes = [s.boxes[0] - (sb[s.boxes[0]] as number), s.boxes[1] - (sb[s.boxes[1]] as number)];
    s.scenery = [
      s.scenery[0] - (ss[s.scenery[0]] as number),
      s.scenery[1] - (ss[s.scenery[1]] as number),
    ];
  }
  kit.scattered.length = 0;
  kit.scattered.push(...keep);
  compact(kit.boxes, dropBox);
  compact(kit.scenery, dropScenery);
}

export const NATURAL = [Ground.meadow, Ground.meadow2, Ground.autumn, Ground.sand, Ground.dune];

/**
 * Where a landmark of local half size hx by hz fits near (x, z): free ground of the wanted
 * kinds (nothing built, no tree, no road; scattered trees and boulders are taken out), the coast at least 4 m off, its middle on
 * `middle` ground; tried outward ring by ring (4 m steps), each spot in all four turns.
 */
export function findSpot(
  kit: Kit,
  x: number,
  z: number,
  hx: number,
  hz: number,
  grounds: readonly number[],
  middle: readonly number[],
): { x: number; z: number; rot: number } | null {
  for (let ring = 0; ring <= 24; ring++) {
    for (let i = -ring; i <= ring; i++) {
      for (const [dx, dz] of [
        [i, -ring],
        [i, ring],
        [-ring, i],
        [ring, i],
      ] as const) {
        const cx = x + dx * 4;
        const cz = z + dz * 4;
        if (!middle.includes(kit.cellAt(cx, cz))) continue;
        for (let rot = 0; rot < 4; rot++) {
          const ax = rot % 2 ? hz : hx;
          const az = rot % 2 ? hx : hz;
          let ok = true;
          for (let sz = -az; sz <= az + 0.01 && ok; sz += 2) {
            for (let sx = -ax; sx <= ax + 0.01 && ok; sx += 2) {
              const px = cx + sx;
              const pz = cz + sz;
              if (!kit.free(px, pz, 1, true) || inland(px, pz) < 4) ok = false;
              else if (!grounds.includes(kit.cellAt(px, pz))) ok = false;
            }
          }
          if (ok) return { x: cx, z: cz, rot };
        }
      }
    }
  }
  return null;
}
