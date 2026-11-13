/**
 * `npm run royalemap`: builds the Battle Royale island, prints what it is made of and draws
 * it from above into `artifacts/royale-map.png` (`-- --nav` adds the bot graph).
 */
import { royale } from '../src/levels/royale';
import { writePng } from './png';

const SIZE = 1536;
const SPAN = 800;
const px = (v: number): number => Math.round(((v + SPAN / 2) / SPAN) * SIZE);

const t0 = performance.now();
const level = royale();
const t1 = performance.now();
const img = new Uint8Array(SIZE * SIZE * 3);
for (let i = 0; i < SIZE * SIZE; i++) img.set([0x3a, 0x6f, 0x8f], i * 3);

function rect(x0: number, z0: number, x1: number, z1: number, c: number, k = 1): void {
  const r = Math.min(255, ((c >> 16) & 255) * k);
  const g = Math.min(255, ((c >> 8) & 255) * k);
  const b = Math.min(255, (c & 255) * k);
  for (let j = Math.max(0, px(z0)); j < Math.min(SIZE, Math.max(px(z1), px(z0) + 1)); j++) {
    for (let i = Math.max(0, px(x0)); i < Math.min(SIZE, Math.max(px(x1), px(x0) + 1)); i++) {
      img.set([r, g, b], (j * SIZE + i) * 3);
    }
  }
}

const sorted = [...level.boxes].filter((b) => !b.hidden).sort((a, b) => a.max.y - b.max.y);
for (const b of sorted) {
  const c = b.topColor ?? b.color ?? 0xb0a890;
  rect(b.min.x, b.min.z, b.max.x, b.max.z, c, 0.8 + Math.min(0.5, Math.max(0, b.max.y) / 30));
}
for (const s of level.scenery ?? []) {
  if (s.kind === 'lump') rect(s.min.x, s.min.z, s.max.x, s.max.z, s.color, 0.9);
  else if (s.kind === 'cylinder') rect(s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r, s.color);
  else if (s.kind === 'gable') rect(s.min.x, s.min.z, s.max.x, s.max.z, s.color);
  else if (s.kind === 'slab' && s.glow !== undefined)
    rect(s.min.x, s.min.z, s.max.x, s.max.z, s.glow);
}
for (const p of level.pads ?? [])
  rect(p.min.x - 0.5, p.min.z - 0.5, p.max.x + 0.5, p.max.z + 0.5, 0x40ffff);

if (process.argv.includes('--nav')) {
  const t2 = performance.now();
  const wps = level.duel?.waypoints ?? [];
  const navMs = performance.now() - t2;
  for (const w of wps) {
    for (const j of w.links) {
      const o = wps[j];
      if (!o) continue;
      const n = Math.ceil(Math.hypot(o.pos.x - w.pos.x, o.pos.z - w.pos.z));
      for (let s = 0; s <= n; s++) {
        const x = w.pos.x + ((o.pos.x - w.pos.x) * s) / n;
        const z = w.pos.z + ((o.pos.z - w.pos.z) * s) / n;
        rect(x, z, x, z, w.pos.y > 0.5 ? 0xff40ff : 0xffffff);
      }
    }
  }
  for (const w of wps)
    rect(w.pos.x - 0.5, w.pos.z - 0.5, w.pos.x + 0.5, w.pos.z + 0.5, w.jumps ? 0xff3030 : 0x202020);
  const links = wps.reduce((n, w) => n + w.links.length, 0) / 2;
  console.log(
    `bot graph: ${wps.length} waypoints, ${links} links, ${level.duel?.spawns.length} spawns, built in ${navMs.toFixed(0)} ms`,
  );
}

writePng('artifacts/royale-map.png', img, SIZE);

const drawn = level.boxes.filter((b) => !b.hidden).length;
const kinds = new Map<string, number>();
for (const s of level.scenery ?? []) kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + 1);
console.log(`built in ${(t1 - t0).toFixed(0)} ms`);
console.log(`boxes: ${level.boxes.length} (${drawn} drawn, ${level.boxes.length - drawn} hidden)`);
console.log(`scenery: ${[...kinds].map(([k, n]) => `${n} ${k}`).join(', ')}`);
console.log(
  `pads: ${level.pads?.length}, loot spots: ${level.loot?.length}, places: ${level.places?.length}`,
);
console.log(`places: ${level.places?.map((p) => p.name).join(', ')}`);
