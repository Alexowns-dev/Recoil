/**
 * `npm run royalespread`: how spread out the Battle Royale bots are in a match's first minute
 * (playtest 2026-11-16: "the bots on the start platform all run to the same spot"). Plays
 * the first 60 s of a few matches (hard bots, like `npm run royales`) and, at fixed moments,
 * reports for the fighters still on the sky island (times before the drop) or on the ground
 * (after it): how many cells they stand in, the largest group (fighters within GROUP m of
 * one fighter), and the mean distance between two fighters. `npm run royalespread -- 6`
 * plays 6 matches (default 4).
 */
import { BrawlMatch } from '../src/game/brawlMatch';
import { RoyaleMode, Stage } from '../src/game/modes/royale';
import { royaleSkillOf } from '../src/bot/talent';
import { royale } from '../src/levels/royale';
import { botDifficulties, cloneConfig, defaultConfig } from '../src/sim/config';
import { createInputCmd } from '../src/sim/input';

const BOTS = 44;
const matches = Number(process.argv[2] ?? 4);
const island = royale();
const idle = createInputCmd();
/** s after the start at which positions are taken; sky (m cells, group) or ground. */
const MOMENTS: readonly { s: number; where: 'sky' | 'ground'; cell: number; group: number }[] = [
  { s: 5, where: 'sky', cell: 4, group: 3 },
  { s: 10, where: 'sky', cell: 4, group: 3 },
  { s: 20, where: 'sky', cell: 4, group: 3 },
  { s: 28, where: 'sky', cell: 4, group: 3 },
  { s: 45, where: 'ground', cell: 40, group: 25 },
  { s: 60, where: 'ground', cell: 40, group: 25 },
];
const sums = MOMENTS.map(() => ({ n: 0, cells: 0, group: 0, mean: 0, groupShare: 0 }));

for (let m = 0; m < matches; m++) {
  const config = cloneConfig(defaultConfig);
  const seed = 101 + m;
  const skillOf = royaleSkillOf('hard', seed, 1);
  let mode: RoyaleMode | null = null;
  const match = new BrawlMatch(
    island,
    config,
    botDifficulties.hard,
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
  const r = mode as unknown as RoyaleMode;
  const world = match.session.world;
  const start = world.tick;
  MOMENTS.forEach((at, k) => {
    while (world.tick - start < at.s * 60 && !r.finished) match.tick(idle);
    const pts: { x: number; z: number }[] = [];
    for (let e = 0; e <= BOTS; e++) {
      const ent = world.entities[e];
      if (!ent?.alive) continue;
      const stage = r.stage[e];
      if (at.where === 'sky' ? stage !== Stage.sky : stage !== Stage.ground) continue;
      pts.push({ x: ent.pos.x, z: ent.pos.z });
    }
    const cells = new Set(
      pts.map((p) => `${Math.floor(p.x / at.cell)},${Math.floor(p.z / at.cell)}`),
    );
    let group = 0;
    let total = 0;
    let pairs = 0;
    for (const p of pts) {
      let near = 0;
      for (const q of pts) {
        const d = Math.hypot(p.x - q.x, p.z - q.z);
        if (d <= at.group) near++;
        if (q !== p) {
          total += d;
          pairs++;
        }
      }
      group = Math.max(group, near);
    }
    const sum = sums[k];
    if (!sum) return;
    sum.n += pts.length;
    sum.cells += cells.size;
    sum.group += group;
    sum.groupShare += pts.length > 0 ? group / pts.length : 0;
    sum.mean += pairs > 0 ? total / pairs : 0;
  });
}

console.log(
  `${matches} matches, ${BOTS + 1} hard bots, first minute on Halcyon Isle (means per match)`,
);
console.log('time  where   fighters  cells  largest group  share  mean distance');
MOMENTS.forEach((at, k) => {
  const s = sums[k];
  if (!s) return;
  console.log(
    [
      `${at.s} s`.padEnd(5),
      at.where.padEnd(7),
      (s.n / matches).toFixed(1).padStart(8),
      (s.cells / matches).toFixed(1).padStart(6),
      `${(s.group / matches).toFixed(1)} (${at.group} m)`.padStart(14),
      `${Math.round((s.groupShare / matches) * 100)} %`.padStart(6),
      `${(s.mean / matches).toFixed(1)} m`.padStart(14),
    ].join(' '),
  );
});
