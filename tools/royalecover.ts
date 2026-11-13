/**
 * `npm run royalecover`: how open Halcyon Isle is. Samples the walkable ground every 4 m and
 * measures, per place and per stretch of open land: how far it is to cover (a box at least
 * 1 m high and 0.9 m wide, which hides a crouching body), how many spots 20-60 m and
 * 60-150 m away see a fighter standing there (eye to chest), and how many of 16 level sight
 * lines run past 100 m. Draws `artifacts/royale-cover.png` (red: seen from far and no cover
 * near) and lists the most open 32 m squares.
 */
import { findGround, fitsAt } from '../src/sim/collision';
import { royale } from '../src/levels/royale';
import { indexBoxes } from '../src/sim/grid';
import { Prng } from '../src/sim/prng';
import { raycastLevel } from '../src/sim/raycast';
import type { Box } from '../src/sim/types';
import { writePng } from './png';

const STEP = 4;
const TARGETS = 40;
const COVER_H = 1.0;
const COVER_W = 0.9;
const GROUND_NAMES = [
  'water',
  'meadow',
  'meadow',
  'beach',
  'snow',
  'autumn',
  'road',
  'paving',
  'concrete',
  'field',
  'rock',
  'dunes',
  'planks',
  'court',
  'ice',
];

const t0 = performance.now();
const level = royale();
const boxes = level.boxes;
indexBoxes(boxes);
const ground = level.ground;
if (!ground) throw new Error('the island has no ground grid');
const body = { halfWidth: 0.4, height: 1.8 };

// Cover boxes by 8 m bucket.
const BUCKET = 8;
const coverBuckets = new Map<number, Box[]>();
for (const b of boxes) {
  if (b.material === 'floor' || b.min.y > 0.6 || b.max.y < COVER_H) continue;
  if (Math.max(b.max.x - b.min.x, b.max.z - b.min.z) < COVER_W) continue;
  for (let z = Math.floor(b.min.z / BUCKET); z <= Math.floor(b.max.z / BUCKET); z++) {
    for (let x = Math.floor(b.min.x / BUCKET); x <= Math.floor(b.max.x / BUCKET); x++) {
      const k = z * 4096 + x;
      const list = coverBuckets.get(k);
      if (list) list.push(b);
      else coverBuckets.set(k, [b]);
    }
  }
}
function coverDist(x: number, z: number, cap: number): number {
  let best = cap;
  const r = Math.ceil(cap / BUCKET);
  const bx = Math.floor(x / BUCKET);
  const bz = Math.floor(z / BUCKET);
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      for (const b of coverBuckets.get((bz + dz) * 4096 + bx + dx) ?? []) {
        const ex = Math.max(b.min.x - x, 0, x - b.max.x);
        const ez = Math.max(b.min.z - z, 0, z - b.max.z);
        best = Math.min(best, Math.hypot(ex, ez));
      }
    }
  }
  return best;
}

// Walkable ground spots.
interface Spot {
  x: number;
  z: number;
  outdoor: boolean;
  region: string;
  cover: number;
  near: number;
  far: number;
  long: number;
}
const spots: Spot[] = [];
const at = new Map<number, number>();
const key = (x: number, z: number): number => Math.round(z / STEP) * 100000 + Math.round(x / STEP);
const p = { x: 0, y: 0, z: 0 };
const up = { x: 0, y: 1, z: 0 };
for (let z = -ground.half + STEP / 2; z < ground.half; z += STEP) {
  for (let x = -ground.half + STEP / 2; x < ground.half; x += STEP) {
    const cx = Math.floor((x + ground.half) / ground.cell);
    const cz = Math.floor((z + ground.half) / ground.cell);
    const surface = ground.cells[cz * ground.count + cx] ?? 0;
    if (surface === 0) continue;
    p.x = x;
    p.y = 0;
    p.z = z;
    if (!fitsAt(p, boxes, body) || !findGround(p, boxes, body)) continue;
    p.y = 1.7;
    const outdoor = !raycastLevel(p, up, boxes, 40);
    let region = `open ${GROUND_NAMES[surface] ?? '?'}`;
    let best = Infinity;
    for (const pl of level.places ?? []) {
      const d = Math.hypot(pl.pos.x - x, pl.pos.z - z);
      if (d < pl.radius && d < best) {
        best = d;
        region = pl.name;
      }
    }
    at.set(key(x, z), spots.length);
    spots.push({ x, z, outdoor, region, cover: coverDist(x, z, 12), near: 0, far: 0, long: 0 });
  }
}

// Who sees a fighter standing there, and how far the level lets one look.
const rng = new Prng(7);
const eye = { x: 0, y: 0, z: 0 };
const dir = { x: 0, y: 0, z: 0 };
function sees(a: Spot, b: Spot): boolean {
  eye.x = b.x;
  eye.y = 1.6;
  eye.z = b.z;
  dir.x = a.x - b.x;
  dir.y = 1.2 - 1.6;
  dir.z = a.z - b.z;
  const len = Math.hypot(dir.x, dir.y, dir.z);
  dir.x /= len;
  dir.y /= len;
  dir.z /= len;
  return !raycastLevel(eye, dir, boxes, len - 0.45);
}
for (const s of spots) {
  if (!s.outdoor) continue;
  for (const [lo, hi, field] of [
    [20, 60, 'near'],
    [60, 150, 'far'],
  ] as const) {
    let seen = 0;
    let tried = 0;
    for (let k = 0; k < TARGETS * 4 && tried < TARGETS; k++) {
      const r = Math.sqrt(lo * lo + rng.next() * (hi * hi - lo * lo));
      const a = rng.next() * Math.PI * 2;
      const j = at.get(key(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r));
      if (j === undefined) continue;
      tried++;
      if (sees(s, spots[j] as Spot)) seen++;
    }
    s[field] = tried > 0 ? seen / tried : 0;
  }
  let long = 0;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    eye.x = s.x;
    eye.y = 1.4;
    eye.z = s.z;
    dir.x = Math.cos(a);
    dir.y = 0;
    dir.z = Math.sin(a);
    if (!raycastLevel(eye, dir, boxes, 100)) long++;
  }
  s.long = long / 16;
}

// Tables.
const pct = (v: number): string => `${Math.round(v * 100)}`.padStart(4);
function row(name: string, list: readonly Spot[]): string {
  const n = list.length;
  if (n === 0) return `${name.padEnd(18)}     -`;
  const sorted = list.map((s) => s.cover).sort((a, b) => a - b);
  const mean = (f: (s: Spot) => number): number => list.reduce((t, s) => t + f(s), 0) / n;
  return [
    name.padEnd(18),
    String(n).padStart(5),
    pct(mean((s) => (s.cover <= 3 ? 1 : 0))),
    pct(mean((s) => (s.cover <= 6 ? 1 : 0))),
    (sorted[Math.floor(n / 2)] as number).toFixed(1).padStart(6),
    pct(mean((s) => s.near)),
    pct(mean((s) => s.far)),
    pct(mean((s) => s.long)),
  ].join(' ');
}
const outdoor = spots.filter((s) => s.outdoor);
const regions = new Map<string, Spot[]>();
for (const s of outdoor) {
  const list = regions.get(s.region);
  if (list) list.push(s);
  else regions.set(s.region, [s]);
}
console.log(
  `${spots.length} walkable ground spots every ${STEP} m, ${outdoor.length} under open sky (built and measured in ${((performance.now() - t0) / 1000).toFixed(1)} s)`,
);
console.log('region              spots  <3m  <6m median  seen20-60 seen60-150 rays>100m');
console.log('                         cover %   m cover    %    %    %');
const byOpen = [...regions].sort((a, b) => b[1].length - a[1].length);
for (const [name, list] of byOpen) console.log(row(name, list));
console.log(row('ALL OUTDOOR', outdoor));
console.log(
  row(
    'BETWEEN PLACES',
    outdoor.filter((s) => s.region.startsWith('open ')),
  ),
);
console.log(
  row(
    'IN PLACES',
    outdoor.filter((s) => !s.region.startsWith('open ')),
  ),
);

// The most open 32 m squares: seen from far, no cover near.
const SQ = 32;
const squares = new Map<number, Spot[]>();
for (const s of outdoor) {
  const k = Math.floor(s.z / SQ) * 1000 + Math.floor(s.x / SQ);
  const list = squares.get(k);
  if (list) list.push(s);
  else squares.set(k, [s]);
}
const open = [...squares.values()]
  .filter((l) => l.length >= 40)
  .map((l) => {
    const n = l.length;
    const bare = l.filter((s) => s.cover > 6).length / n;
    const seen = l.reduce((t, s) => t + s.near + s.far, 0) / (2 * n);
    const x = Math.floor((l[0] as Spot).x / SQ) * SQ + SQ / 2;
    const z = Math.floor((l[0] as Spot).z / SQ) * SQ + SQ / 2;
    return { x, z, bare, seen, score: bare * seen, region: (l[0] as Spot).region };
  })
  .sort((a, b) => b.score - a.score);
console.log(
  `\nmost open 32 m squares (of ${open.length}): middle, share without cover within 6 m, seen %`,
);
for (const o of open.slice(0, 24)) {
  console.log(
    `  (${String(o.x).padStart(4)}, ${String(o.z).padStart(4)})  bare ${pct(o.bare)} %  seen ${pct(o.seen)} %  ${o.region}`,
  );
}
const exposed = outdoor.filter((s) => s.cover > 6 && s.near + s.far > 0.8).length;
console.log(
  `exposed spots (no cover within 6 m, seen by 40 %+ of spots around): ${pct(exposed / outdoor.length)} %`,
);

// Picture.
const SIZE = 1024;
const SPAN = 800;
const img = new Uint8Array(SIZE * SIZE * 3);
for (let i = 0; i < SIZE * SIZE; i++) img.set([0x24, 0x40, 0x54], i * 3);
const px = (v: number): number => Math.round(((v + SPAN / 2) / SPAN) * SIZE);
function fill(x0: number, z0: number, x1: number, z1: number, rgb: readonly number[]): void {
  for (let j = Math.max(0, px(z0)); j < Math.min(SIZE, Math.max(px(z1), px(z0) + 1)); j++)
    for (let i = Math.max(0, px(x0)); i < Math.min(SIZE, Math.max(px(x1), px(x0) + 1)); i++)
      img.set(rgb, (j * SIZE + i) * 3);
}
for (const s of spots) {
  const h = STEP / 2;
  if (!s.outdoor) {
    fill(s.x - h, s.z - h, s.x + h, s.z + h, [70, 70, 90]);
    continue;
  }
  const seen = Math.min(1, (s.near + s.far) / 1.2);
  const bare = s.cover > 6 ? 1 : s.cover > 3 ? 0.5 : 0;
  const red = Math.round(60 + 195 * seen * (0.4 + 0.6 * bare));
  const green = Math.round(200 - 150 * seen * (0.3 + 0.7 * bare));
  fill(s.x - h, s.z - h, s.x + h, s.z + h, [red, green, 60]);
}
for (const b of boxes) {
  if (b.material === 'floor' || b.min.y > 0.6 || b.max.y < COVER_H) continue;
  fill(b.min.x, b.min.z, b.max.x, b.max.z, [20, 20, 20]);
}
for (const pl of level.places ?? [])
  fill(pl.pos.x - 2, pl.pos.z - 2, pl.pos.x + 2, pl.pos.z + 2, [255, 255, 255]);
writePng('artifacts/royale-cover.png', img, SIZE);
console.log('picture: artifacts/royale-cover.png (green covered, red seen from far with no cover)');
