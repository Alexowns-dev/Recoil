/**
 * `npm run duels`: headless bot-vs-bot duels in duel arena 1 (SPEC M7). Reports how long
 * an exchange lasts (first line of sight after a respawn until a kill or ring-out),
 * kills vs ring-outs and win rates per pairing. Target from the concept: 5-15 s.
 *
 * Variants for tuning experiments (nothing is changed in the game):
 *   DUELS_CONFIG='{"weapon":{"damage":25}}'  overrides tunable config values
 *   DUELS_BOT='{"medium":{"aimError":6}}'     overrides bot difficulties
 *   DUELS_ONLY='medium'                       runs only the same-level pairing
 *   DUELS_LEVEL='duel-2'                      plays another arena (default duel-1)
 */
import { canSee } from '../src/bot/perception';
import { DuelMatch } from '../src/game/duelMatch';
import type { ScoreReason } from '../src/game/modes/duel';
import { levels } from '../src/levels';
import {
  botDifficulties,
  cloneConfig,
  defaultConfig,
  secondsToTicks,
  TICK_RATE,
  type BotLevel,
} from '../src/sim/config';
import { createInputCmd } from '../src/sim/input';
import { applyTunable, type TunableConfig } from '../src/ui/configIO';
import type { EntityState } from '../src/sim/types';

const picked = levels[process.env.DUELS_LEVEL ?? 'duel-1'];
if (!picked?.duel) throw new Error(`not a duel level: ${process.env.DUELS_LEVEL}`);
const arena = picked;

const config = cloneConfig(defaultConfig);
if (process.env.DUELS_CONFIG) {
  const patch = JSON.parse(process.env.DUELS_CONFIG) as Partial<TunableConfig>;
  const problems = applyTunable(config, { movement: {}, ...patch });
  if (problems.length > 0) throw new Error(problems.join('; '));
}
const skills = structuredClone(botDifficulties);
if (process.env.DUELS_BOT) {
  const patch = JSON.parse(process.env.DUELS_BOT) as Partial<Record<BotLevel, object>>;
  for (const level of Object.keys(patch) as BotLevel[]) Object.assign(skills[level], patch[level]);
}
const only = process.env.DUELS_ONLY as BotLevel | undefined;
const PAIRINGS: [BotLevel, BotLevel, number][] = only
  ? [[only, only, 120]]
  : [
      ['medium', 'medium', 120],
      ['hard', 'medium', 40],
      ['hard', 'easy', 40],
      ['easy', 'easy', 20],
      ['hard', 'hard', 20],
      ['insane', 'hard', 40],
    ];
const DUEL_TICKS = secondsToTicks(defaultConfig.rules.duelDuration);
const BUCKETS = [5, 10, 15, 20];

interface Result {
  exchanges: number[];
  kills: number;
  ringOuts: number;
  wins: [number, number];
  draws: number;
  points: number;
}

function runDuel(a: BotLevel, b: BotLevel, seed: number, out: Result): void {
  // Side 1 (the "bot") plays `a`, side 0 (the "player" seat) plays `b`.
  const match = new DuelMatch(arena, cloneConfig(config), skills[a], seed, {
    skill: skills[b],
    seed: seed + 7919,
  });
  const { session, mode } = match;
  const world = session.world;
  let exchangeStart = -1;
  mode.onScore = (_side, reason: ScoreReason) => {
    if (exchangeStart >= 0) out.exchanges.push((world.tick - exchangeStart) / TICK_RATE);
    exchangeStart = -1;
    if (reason === 'kill') out.kills++;
    else out.ringOuts++;
  };
  const idle = createInputCmd();
  const p = world.entities[0] as EntityState;
  const q = world.entities[match.botEntity] as EntityState;
  for (let t = 0; t < DUEL_TICKS; t++) {
    match.tick(idle);
    const bothAlive = p.alive && q.alive;
    if (!bothAlive) exchangeStart = -1;
    else if (exchangeStart < 0) {
      const sight =
        canSee(p, q, 1.2, world.level.boxes, world.config) ||
        canSee(q, p, 1.2, world.level.boxes, world.config);
      if (sight) exchangeStart = world.tick;
    }
  }
  const [s0, s1] = mode.scores;
  out.points += s0 + s1;
  if (s1 > s0)
    out.wins[0]++; // side 1 = first-named skill
  else if (s0 > s1) out.wins[1]++;
  else out.draws++;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] as number;
}

const rows: Record<string, string | number>[] = [];
const all: number[] = [];
let seed = 1;
let duels = 0;
for (const [a, b, count] of PAIRINGS) {
  const r: Result = { exchanges: [], kills: 0, ringOuts: 0, wins: [0, 0], draws: 0, points: 0 };
  for (let i = 0; i < count; i++) runDuel(a, b, seed++, r);
  duels += count;
  all.push(...r.exchanges);
  const sorted = [...r.exchanges].sort((x, y) => x - y);
  const mean = sorted.reduce((s, v) => s + v, 0) / Math.max(1, sorted.length);
  rows.push({
    'pairing (A vs B)': `${a} vs ${b}`,
    duels: count,
    'points/duel': (r.points / count).toFixed(1),
    'exchange mean s': mean.toFixed(2),
    median: percentile(sorted, 0.5).toFixed(2),
    p10: percentile(sorted, 0.1).toFixed(2),
    p90: percentile(sorted, 0.9).toFixed(2),
    'ring-outs %': ((100 * r.ringOuts) / Math.max(1, r.kills + r.ringOuts)).toFixed(0),
    'A wins': r.wins[0],
    'B wins': r.wins[1],
    draws: r.draws,
  });
}

console.log(`${duels} bot duels, ${all.length} exchanges (first sight -> kill or ring-out)\n`);
console.table(rows);

const sortedAll = [...all].sort((x, y) => x - y);
const hist: Record<string, string> = {};
let lower = 0;
for (const upper of [...BUCKETS, Infinity]) {
  const n = sortedAll.filter((v) => v >= lower && v < upper).length;
  const label = upper === Infinity ? `>= ${lower} s` : `${lower}-${upper} s`;
  hist[label] = `${n} (${((100 * n) / Math.max(1, sortedAll.length)).toFixed(0)} %)`;
  lower = upper;
}
console.log('\nExchange duration, all pairings:');
console.table(hist);
const meanAll = sortedAll.reduce((s, v) => s + v, 0) / Math.max(1, sortedAll.length);
const inTarget = sortedAll.filter((v) => v >= 5 && v <= 15).length / Math.max(1, sortedAll.length);
console.log(
  `mean ${meanAll.toFixed(2)} s, median ${percentile(sortedAll, 0.5).toFixed(2)} s, ` +
    `${(100 * inTarget).toFixed(0)} % within the 5-15 s target`,
);
