/**
 * `npm run royalestart`: what the first 50 s of a Battle Royale cost the sim and the bots per
 * tick (start-stutter fix, 2026-11-15): the first tick, the sky island and the glide, where
 * 44 bots plan high above their waypoints. Plays like the game (a person in seat 0 who does
 * nothing, so the sky island throws them off after 30 s). Prints the worst ticks, mean and p99
 * per phase, and a fingerprint (world hash, kills) per seed that only speed changes must leave
 * alone. `npm run royalestart -- 3000 7 8 9` plays 3000 ticks with seeds 7, 8 and 9. Each
 * seed plays `REPEAT` times (default 3), each in a fresh process (the island and the bots'
 * shared tables are built once per process), and each tick counts its fastest run: a busy
 * machine slows single ticks, never all runs of one. Before the first tick the bots' warm-up
 * runs to the end, as during the game's start card and countdown (`WARM=0`: cold start).
 */
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { BrawlMatch } from '../src/game/brawlMatch';
import { RoyaleMode } from '../src/game/modes/royale';
import { royaleSkillOf } from '../src/bot/talent';
import { royale } from '../src/levels/royale';
import { botDifficulties, cloneConfig, defaultConfig } from '../src/sim/config';
import { createInputCmd } from '../src/sim/input';
import { hashWorld } from '../src/sim/hash';
import { BotWarmup } from '../src/game/botWarmup';

/** Bots, as ROYALE_BOTS in src/game/royaleSetup.ts (that module needs a browser). */
const BOTS = 44;
const ticks = Number(process.argv[2] ?? 3000);
const seeds = process.argv.slice(3).map(Number);
const REPEAT = Number(process.env.REPEAT ?? 3);
const WARM = process.env.WARM !== '0';

interface Run {
  times: number[];
  setup: number;
  warm: number;
  print: string;
}

if (process.env.ROYALE_CHILD) {
  process.stdout.write(JSON.stringify(play(seeds[0] ?? 7)));
} else {
  for (const seed of seeds.length > 0 ? seeds : [7, 8]) report(seed);
}

function report(seed: number): void {
  let times: number[] = [];
  let setup = Infinity;
  let warm = Infinity;
  let print = '';
  for (let run = 0; run < REPEAT; run++) {
    const out = execFileSync(
      process.execPath,
      [...process.execArgv, process.argv[1] as string, String(ticks), String(seed)],
      { env: { ...process.env, ROYALE_CHILD: '1' }, maxBuffer: 64 << 20 },
    );
    const r = JSON.parse(out.toString()) as Run;
    times = run === 0 ? r.times : times.map((t, i) => Math.min(t, r.times[i] ?? t));
    setup = Math.min(setup, r.setup);
    warm = Math.min(warm, r.warm);
    if (print && r.print !== print) throw new Error(`seed ${seed}: runs differ`);
    print = r.print;
  }
  const worst = times
    .map((t, i) => [i, t] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([i, t]) => `${i}:${t.toFixed(1)}`);
  console.log(
    `seed ${seed}: setup ${setup.toFixed(0)} ms, warm-up ${warm.toFixed(0)} ms, first tick ${(times[0] ?? 0).toFixed(1)} ms, ` +
      `fingerprint ${print}`,
  );
  console.log(`  ticks 1-599 (sky island) ${stat(times.slice(1, 600))}`);
  console.log(`  ticks 600-2399 (sky, throw, glide) ${stat(times.slice(600, 2400))}`);
  console.log(`  ticks 2400+ ${stat(times.slice(2400))}`);
  console.log(`  worst ticks: ${worst.join(' ')}`);
}

function stat(list: number[]): string {
  const s = [...list].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length);
  const p99 = s[Math.floor(s.length * 0.99)] ?? 0;
  return `mean ${mean.toFixed(2)} p99 ${p99.toFixed(1)} max ${(s.at(-1) ?? 0).toFixed(1)}`;
}

/** One match from the start: ms per tick, ms to set it up, fingerprint. */
function play(seed: number): Run {
  const island = royale();
  const idle = createInputCmd();
  const config = cloneConfig(defaultConfig);
  const skillOf = royaleSkillOf('hard', seed);
  let mode: RoyaleMode | null = null;
  const t0 = performance.now();
  const match = new BrawlMatch(
    island,
    config,
    botDifficulties.hard,
    BOTS,
    seed,
    undefined,
    (arena, s) => {
      mode = new RoyaleMode(arena, s, config.rules);
      mode.skillFor = skillOf;
      return mode;
    },
    skillOf,
  );
  const setup = performance.now() - t0;
  const t1 = performance.now();
  if (WARM) new BotWarmup(match.session.world).step(Infinity);
  const warm = performance.now() - t1;
  const r = mode as unknown as RoyaleMode;
  let kills = 0;
  r.onScore = () => {
    kills++;
  };
  const times: number[] = [];
  for (let i = 0; i < ticks; i++) {
    const t = performance.now();
    match.tick(idle);
    times.push(performance.now() - t);
  }
  return { times, setup, warm, print: `${hashWorld(match.session.world).toString(16)} k${kills}` };
}
