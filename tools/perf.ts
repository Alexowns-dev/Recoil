/**
 * `npm run perf`: what the sim and the bots cost per tick on every arena, with a fingerprint
 * of the match (world hash, kills) that must not change when only speed changes. Same seeds
 * every run. `npm run perf -- 6000` runs more ticks per arena.
 */
import { performance } from 'node:perf_hooks';
import { BrawlMatch } from '../src/game/brawlMatch';
import { TdmMatch } from '../src/game/tdmMatch';
import { arenasFor } from '../src/levels/arenas';
import { royale } from '../src/levels/royale';
import { botDifficulties, cloneConfig, defaultConfig } from '../src/sim/config';
import { hashWorld } from '../src/sim/hash';
import { createInputCmd } from '../src/sim/input';

const TICKS = Number(process.argv[2] ?? 3600);
const skill = botDifficulties.hard;
const idle = createInputCmd();

interface Row {
  name: string;
  fighters: number;
  boxes: number;
  mean: number;
  p99: number;
  worst: number;
  print: string;
}

function run(
  name: string,
  boxes: number,
  fighters: number,
  tick: () => void,
  print: () => string,
): Row {
  const samples = new Float64Array(TICKS);
  for (let t = 0; t < TICKS; t++) {
    const start = performance.now();
    tick();
    samples[t] = performance.now() - start;
  }
  const fingerprint = print();
  samples.sort();
  let sum = 0;
  for (const s of samples) sum += s;
  return {
    name,
    fighters,
    boxes,
    mean: sum / TICKS,
    p99: samples[Math.floor(TICKS * 0.99)] as number,
    worst: samples[TICKS - 1] as number,
    print: fingerprint,
  };
}

const rows: Row[] = [];
for (const a of arenasFor('brawl')) {
  const m = new BrawlMatch(a.level, cloneConfig(defaultConfig), skill, a.brawlBots, 7, skill);
  rows.push(
    run(
      `brawl ${a.level.id}`,
      a.level.boxes.length,
      a.brawlBots + 1,
      () => m.tick(idle),
      () => {
        const kills = m.mode.scores.reduce((n, s) => n + s.kills, 0);
        return `${hashWorld(m.session.world).toString(16)} k${kills}`;
      },
    ),
  );
}
for (const a of arenasFor('tdm')) {
  const m = new TdmMatch(a.level, cloneConfig(defaultConfig), skill, 7, skill);
  const world = m.session.world;
  rows.push(
    run(
      `tdm ${a.level.id}`,
      a.level.boxes.length,
      world.entities.length,
      () => m.tick(idle),
      () => {
        const kills = (m.mode.teamKills[0] ?? 0) + (m.mode.teamKills[1] ?? 0);
        return `${hashWorld(world).toString(16)} k${kills}`;
      },
    ),
  );
}

// The Battle Royale island (v4 M33) with a full lobby of bots, as a Brawl until its own mode
// exists: what 30 bots cost on 7000 boxes and 2000 waypoints. Not part of the sum.
const isle = royale();
const before = performance.now();
const waypoints = isle.duel?.waypoints.length ?? 0;
const graphMs = performance.now() - before;
const big = new BrawlMatch(isle, cloneConfig(defaultConfig), skill, 30, 7, skill);
const island = run(
  'brawl royale (30 bots)',
  isle.boxes.length,
  31,
  () => big.tick(idle),
  () => {
    const kills = big.mode.scores.reduce((n, s) => n + s.kills, 0);
    return `${hashWorld(big.session.world).toString(16)} k${kills}`;
  },
);

console.log(`${TICKS} ticks per arena, hard bots, seed 7 (ms per tick)`);
console.log('scenario                 boxes fighters    mean     p99   worst  fingerprint');
for (const r of rows) {
  console.log(
    [
      r.name.padEnd(24),
      String(r.boxes).padStart(5),
      String(r.fighters).padStart(8),
      r.mean.toFixed(4).padStart(7),
      r.p99.toFixed(3).padStart(7),
      r.worst.toFixed(2).padStart(7),
      ` ${r.print}`,
    ].join(' '),
  );
}
const total = rows.reduce((n, r) => n + r.mean, 0);
console.log(`sum of means ${total.toFixed(4)} ms`);
console.log(
  `island: ${island.boxes} boxes, ${waypoints} waypoints (graph built in ${graphMs.toFixed(0)} ms), ` +
    `31 fighters: mean ${island.mean.toFixed(4)} p99 ${island.p99.toFixed(3)} worst ${island.worst.toFixed(2)} ms  ${island.print}`,
);
