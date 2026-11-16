/**
 * `npm run royales`: whole Battle Royale matches on Halcyon Isle without a player (v4 M35):
 * 40 bots (ROYALE_BOTS) plus a bot in the player's seat, until one is left. Per match: how long it ran, how
 * the fighters went out (kills, zone, falls), guns picked up and supply drops taken, zone
 * phase at the end, the sim + bot cost per tick and where the zone closed. `npm run royales -- 6 hard` plays 6
 * matches with hard bots (default 4, hard). Each bot gets its match talent (src/bot/talent.ts);
 * `ROYALE_SPREAD=0` plays every bot at the bare level (the talents are still ranked);
 * `ROYALE_SEED=125` starts at seed 125 instead of 101.
 */
import { performance } from 'node:perf_hooks';
import { BrawlMatch } from '../src/game/brawlMatch';
import { RoyaleMode } from '../src/game/modes/royale';
import { royaleSkillOf, talentOf } from '../src/bot/talent';
import { royale } from '../src/levels/royale';
import { botDifficulties, cloneConfig, defaultConfig, type BotLevel } from '../src/sim/config';
import { createInputCmd } from '../src/sim/input';
import { FightStats } from './fightStats';
import { SurvivalStats } from './survivalStats';
import { ZoneStats } from './zoneStats';

/** Bots per match, as ROYALE_BOTS in src/game/royaleSetup.ts (that module needs a browser). */
const BOTS = 44;
const matches = Number(process.argv[2] ?? 4);
const level = (process.argv[3] ?? 'hard') as BotLevel;
const skill = botDifficulties[level];
const island = royale();
const idle = createInputCmd();
const rows: string[] = [];
/** The nearest named place to the end spot of the zone. */
function endPlace(x: number, z: number): string {
  let best = '';
  let bestD = Infinity;
  for (const p of island.places ?? []) {
    const d = Math.hypot(p.pos.x - x, p.pos.z - z);
    if (d < bestD) {
      bestD = d;
      best = p.name;
    }
  }
  return best;
}
let totalSeconds = 0;
let totalZone = 0;
const fights = new FightStats();
const survival = new SurvivalStats();
const zoneStats = new ZoneStats();
const spread = Number(process.env.ROYALE_SPREAD ?? 1);
for (let m = 0; m < matches; m++) {
  const config = cloneConfig(defaultConfig);
  let mode: RoyaleMode | null = null;
  const seed = Number(process.env.ROYALE_SEED ?? 101) + m;
  const talents = Array.from({ length: BOTS + 1 }, (_, e) => talentOf(seed, e));
  const skillOf = royaleSkillOf(level, seed, spread);
  const match = new BrawlMatch(
    island,
    config,
    skill,
    BOTS,
    seed,
    skillOf(0),
    (arena, s) => {
      mode = new RoyaleMode(arena, s, config.rules);
      mode.endOnPlayerDeath = false;
      mode.humanSeat = false;
      mode.skillFor = skillOf;
      return mode;
    },
    skillOf,
  );
  survival.start(BOTS + 1);
  zoneStats.start(BOTS + 1);
  const r = mode as unknown as RoyaleMode;
  const bots = Array.from({ length: BOTS + 1 }, (_, e) => match.botFor(e));
  r.onSupplyStart = () => {
    fights.supplies++;
  };
  r.onSupplyDone = () => {
    survival.done++;
  };
  const outs: Record<string, number> = {};
  let picked = 0;
  let drops = 0;
  r.onLoot = (_e, item) => {
    picked++;
    if (item.drop) drops++;
  };
  r.onScore = (_k, _v, reason) => {
    outs[reason] = (outs[reason] ?? 0) + 1;
    zoneStats.out(r.alive + 1, reason, _v, match.session.world, r.zone.now, r.zone.phase);
  };
  let ticks = 0;
  let worst = 0;
  let ms = 0;
  while (!r.finished && ticks < 60 * 60 * 15) {
    const t = performance.now();
    match.tick(idle);
    const took = performance.now() - t;
    ms += took;
    worst = Math.max(worst, took);
    // The statistics are not part of the time per tick.
    fights.observe(match.session.world);
    fights.observePlans(bots);
    survival.observe(match.session.world, r.alive);
    zoneStats.observe(match.session.world, (x, z) => r.zone.outside(x, z));
    ticks++;
  }
  survival.finish(talents);
  const seconds = ticks / 60;
  totalSeconds += seconds;
  totalZone += outs.zone ?? 0;
  rows.push(
    [
      `match ${m + 1}`.padEnd(9),
      `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`.padStart(
        6,
      ),
      String(outs.kill ?? 0).padStart(6),
      String(outs.zone ?? 0).padStart(5),
      String((outs.fall ?? 0) + (outs.ringOut ?? 0)).padStart(5),
      String(picked).padStart(7),
      String(drops).padStart(6),
      String(r.zone.phase).padStart(6),
      (ms / ticks).toFixed(3).padStart(8),
      worst.toFixed(0).padStart(6),
      `  ${endPlace(r.zone.end.x, r.zone.end.z)} ${Math.round(Math.hypot(r.zone.end.x, r.zone.end.z - 20))} m`,
    ].join(' '),
  );
}
console.log(`${matches} matches, ${BOTS + 1} ${level} bots on Halcyon Isle`);
console.log(
  'match       time  kills  zone falls  pickups drops phase  ms/tick worst  end (from the middle)',
);
for (const row of rows) console.log(row);
console.log(
  `mean length ${(totalSeconds / matches / 60).toFixed(1)} min, zone deaths per match ${(totalZone / matches).toFixed(1)}`,
);
console.log(fights.report());
console.log(fights.plans());
console.log(survival.report());
console.log(zoneStats.report(matches));
