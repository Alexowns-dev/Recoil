/**
 * `npm run accuracy`: how often a bot hits a player standing in the open, per gun and
 * distance (v2 M22 playtest: "hard never hits anything on the big maps"). A flat strip,
 * the bot locked to one gun, 12 s per run, several seeds. Reports hit % and time to the
 * first hit.
 *
 *   ACC_LEVEL='hard'   bot difficulty (default hard)
 */
import { DuelMatch } from '../src/game/duelMatch';
import {
  botDifficulties,
  cloneConfig,
  defaultConfig,
  WeaponId,
  type BotLevel,
} from '../src/sim/config';
import { createInputCmd } from '../src/sim/input';
import type { EntityState, LevelDef, Waypoint } from '../src/sim/types';

const points: [number, number][] = [];
for (let z = -60; z <= 60; z += 6) points.push([0, z]);
const waypoints: Waypoint[] = points.map(([x, z], i) => ({
  pos: { x, y: 0, z },
  links: [i - 1, i + 1].filter((j) => j >= 0 && j < points.length),
}));
const strip: LevelDef = {
  id: 'accuracy',
  version: 1,
  boxes: [{ min: { x: -12, y: -1, z: -64 }, max: { x: 12, y: 0, z: 64 }, material: 'floor' }],
  spawn: { x: 0, y: 0, z: 0 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [
      { pos: { x: 0, y: 0, z: 0 }, yaw: 0 },
      { pos: { x: 0, y: 0, z: -60 }, yaw: Math.PI },
    ],
    waypoints,
  },
};

const level = (process.env.ACC_LEVEL ?? 'hard') as BotLevel;
const skill = botDifficulties[level];
const GUNS: [string, number][] = [
  ['pistol', WeaponId.pistol],
  ['sniper', WeaponId.sniper],
  ['smg', WeaponId.smg],
];
const DISTANCES = [10, 20, 30, 45];
const SEEDS = 8;
const TICKS = 12 * 60;

const rows: Record<string, string>[] = [];
for (const [name, gun] of GUNS) {
  const row: Record<string, string> = { gun: name };
  for (const d of DISTANCES) {
    let shots = 0;
    let hits = 0;
    let firstHit = 0;
    let firstHits = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const m = new DuelMatch(
        strip,
        cloneConfig(defaultConfig),
        { ...skill, weapons: [gun] },
        seed,
      );
      m.restart();
      const bot = m.session.world.entities[m.botEntity] as EntityState;
      bot.loadout = gun;
      bot.weapon = gun;
      const p = m.session.player;
      const idle = createInputCmd();
      let hitAt = -1;
      for (let t = 0; t < TICKS; t++) {
        // The player stands still `d` m in front of the bot (kept there: no knockback drift).
        p.pos.x = 0;
        p.pos.z = bot.pos.z + d;
        p.vel.x = 0;
        p.vel.z = 0;
        p.hp = 100;
        p.alive = true;
        m.tick(idle);
        const w = m.session.world;
        for (let i = 0; i < w.shotCount; i++) {
          const s = w.shots[i];
          if (!s || s.pierced || s.shooter !== m.botEntity || s.weapon !== gun) continue;
          shots++;
          if (s.hitEntity === 0) {
            hits++;
            if (hitAt < 0) hitAt = t;
          }
        }
      }
      if (hitAt >= 0) {
        firstHit += hitAt / 60;
        firstHits++;
      }
    }
    const pct = shots > 0 ? Math.round((100 * hits) / shots) : 0;
    const first = firstHits > 0 ? (firstHit / firstHits).toFixed(1) : '-';
    row[`${d} m`] = `${pct} % (${shots}) ${first}s`;
  }
  rows.push(row);
}
console.log(`${level} bot vs a standing player: hit % (shots) mean time to first hit\n`);
console.table(rows);
