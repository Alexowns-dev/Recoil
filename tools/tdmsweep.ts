import { TdmMatch } from '../src/game/tdmMatch';
import { foundry } from '../src/levels/foundry';
import { levels } from '../src/levels';
import { botDifficulties, cloneConfig, defaultConfig, secondsToTicks } from '../src/sim/config';
import { createInputCmd } from '../src/sim/input';
import type { EntityState, LevelDef } from '../src/sim/types';

/**
 * Headless Team Deathmatch (v3 M28): bot-only 4 vs 4 matches per TDM map. Prints team
 * wins, score, how many deaths came within 3 s of a respawn (spawn kills), lane use, spawn
 * flips and the tick cost.
 */
const maps: LevelDef[] = [foundry, ...Object.values(levels).filter((l) => l.id === 'harbor')];
const MATCHES = Number(process.argv[2] ?? 6);
for (const level of maps) {
  const wins = [0, 0, 0];
  let kills = 0;
  let deaths = 0;
  let spawnKills = 0;
  let flips = 0;
  let seconds = 0;
  let ms = 0;
  let firstContact = 0;
  const lanes = [0, 0, 0, 0, 0];
  for (let seed = 1; seed <= MATCHES; seed++) {
    const skill = botDifficulties.medium;
    const m = new TdmMatch(level, cloneConfig(defaultConfig), skill, seed, skill);
    const world = m.session.world;
    const born: number[] = [];
    let done = false;
    let first = -1;
    m.onRespawn = (e) => (born[e] = world.tick);
    for (const s of m.mode.scores) born[s.entity] = 0;
    m.mode.onScore = (_k, v) => {
      if (first < 0) first = world.tick;
      deaths++;
      if (world.tick - (born[v] ?? -1e9) < secondsToTicks(3)) spawnKills++;
    };
    m.mode.onFinish = (w) => {
      done = true;
      wins[w < 0 ? 2 : w] = (wins[w < 0 ? 2 : w] as number) + 1;
    };
    const idle = createInputCmd();
    const t0 = performance.now();
    let ticks = 0;
    while (!done && ticks < secondsToTicks(defaultConfig.rules.tdmDuration + 5)) {
      m.tick(idle);
      ticks++;
      if (ticks % 60 === 0) {
        for (let i = 0; i < m.botCount; i++) {
          const e = m.entityOf(i);
          if ((world.entities[e] as EntityState).alive)
            lanes[m.laneOf[e] ?? 4] = (lanes[m.laneOf[e] ?? 4] ?? 0) + 1;
        }
      }
    }
    ms += (performance.now() - t0) / ticks;
    seconds += ticks / 60;
    kills += (m.mode.teamKills[0] ?? 0) + (m.mode.teamKills[1] ?? 0);
    flips += m.mode.flips;
    firstContact += first / 60;
  }
  console.log(
    `${level.id.padEnd(8)} blue ${wins[0]} red ${wins[1]} draw ${wins[2]} | ` +
      `${(seconds / MATCHES).toFixed(0)} s, ${(kills / MATCHES).toFixed(1)} kills per match, ` +
      `first kill ${(firstContact / MATCHES).toFixed(1)} s | spawn deaths <3 s ${spawnKills}/${deaths} ` +
      `(${((100 * spawnKills) / Math.max(1, deaths)).toFixed(1)} %) | flips ${(flips / MATCHES).toFixed(1)} | ` +
      `lane time ${lanes.slice(0, 3).join('/')} | ${(ms / MATCHES).toFixed(3)} ms/tick`,
  );
}
