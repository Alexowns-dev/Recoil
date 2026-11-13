/**
 * `npm run botfight`: how a bot fights a player who stands, strafes or moves like a good
 * player (v4 bot milestone: "hard kills too fast, yet sometimes misses unrealistically").
 * A flat strip, the bot locked to one gun, the target kept at a fixed distance (it never
 * dies: its health is topped up and the damage counted). Per difficulty, target behavior,
 * gun and distance: hit %, first shot after first sight, time to 100 damage (a full-health
 * player) and to 200 (health plus a full Battle Royale shield). Grey guns, duel damage
 * (the Battle Royale sniper does 0.8 of it).
 *
 *   BF_LEVELS='hard,insane'   difficulties (default easy,medium,hard,insane)
 *   BF_SEEDS=8                runs per cell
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
import { Prng } from '../src/sim/prng';
import {
  Buttons,
  SimEventKind,
  type EntityState,
  type LevelDef,
  type Waypoint,
} from '../src/sim/types';

const points: [number, number][] = [];
for (let z = -60; z <= 60; z += 6) points.push([0, z]);
const waypoints: Waypoint[] = points.map(([x, z], i) => ({
  pos: { x, y: 0, z },
  links: [i - 1, i + 1].filter((j) => j >= 0 && j < points.length),
}));
const strip: LevelDef = {
  id: 'botfight',
  version: 1,
  boxes: [{ min: { x: -14, y: -1, z: -70 }, max: { x: 14, y: 0, z: 70 }, material: 'floor' }],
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

type Target = 'stand' | 'strafe' | 'move';
const TARGETS: Target[] = ['stand', 'strafe', 'move'];
const GUNS: [string, number][] = [
  ['pistol', WeaponId.pistol],
  ['smg', WeaponId.smg],
  ['sniper', WeaponId.sniper],
];
const DISTANCES = [10, 25, 45];
const SEEDS = Number(process.env.BF_SEEDS ?? 8);
const TICKS = 10 * 60;
const LEVELS = (process.env.BF_LEVELS ?? 'easy,medium,hard,insane').split(',') as BotLevel[];

interface Cell {
  shots: number;
  hits: number;
  first: number[];
  ttk100: number[];
  ttk200: number[];
  /** Shortest stretch in which 100 damage landed (a burst: "dead before I could react"). */
  burst: number[];
  runs: number;
  /** Shots right after a hit, and how many of them hit too (a streak: "it lasers me"). */
  afterHit: number;
  hitAfterHit: number;
}

/** The target's keys this tick: still, ADAD at walking pace, or sprint-strafe with hops and slides. */
function steer(kind: Target, rng: Prng, p: EntityState, state: { dir: number; left: number }) {
  const cmd = createInputCmd();
  if (kind === 'stand') return cmd;
  if (--state.left <= 0) {
    state.left = Math.round(rng.range(0.25, 0.7) * 60);
    state.dir = rng.next() < 0.5 ? -1 : 1;
  }
  if (p.pos.x > 9) state.dir = -1;
  if (p.pos.x < -9) state.dir = 1;
  cmd.moveX = state.dir;
  if (kind === 'move') {
    cmd.buttons |= Buttons.sprint;
    if (p.onGround && rng.next() < 0.04) cmd.buttons |= Buttons.jump;
    else if (p.onGround && rng.next() < 0.02) cmd.buttons |= Buttons.crouch;
  }
  return cmd;
}

function run(level: BotLevel, target: Target, gun: number, d: number): Cell {
  const skill = botDifficulties[level];
  const cell: Cell = {
    shots: 0,
    hits: 0,
    first: [],
    ttk100: [],
    ttk200: [],
    burst: [],
    runs: 0,
    afterHit: 0,
    hitAfterHit: 0,
  };
  for (let seed = 1; seed <= SEEDS; seed++) {
    const m = new DuelMatch(strip, cloneConfig(defaultConfig), { ...skill, weapons: [gun] }, seed);
    m.restart();
    const bot = m.session.world.entities[m.botEntity] as EntityState;
    bot.loadout = gun;
    bot.weapon = gun;
    const p = m.session.player;
    const rng = new Prng(seed * 977 + d);
    const state = { dir: 1, left: 0 };
    let damage = 0;
    let first = -1;
    let lastHit = false;
    let t100 = -1;
    let t200 = -1;
    const hitT: number[] = [];
    const hitV: number[] = [];
    for (let t = 0; t < TICKS; t++) {
      // Kept `d` m in front of the bot; free to move across. It never dies.
      p.pos.z = bot.pos.z + d;
      p.vel.z = 0;
      p.hp = 1000;
      p.alive = true;
      p.invulnerable = false;
      m.tick(steer(target, rng, p, state));
      const w = m.session.world;
      for (let i = 0; i < w.shotCount; i++) {
        const s = w.shots[i];
        if (!s || s.pierced || s.shooter !== m.botEntity) continue;
        cell.shots++;
        if (first < 0) first = t / 60;
        const hit = s.hitEntity === 0;
        if (hit) cell.hits++;
        if (lastHit) {
          cell.afterHit++;
          if (hit) cell.hitAfterHit++;
        }
        lastHit = hit;
      }
      for (let i = 0; i < w.eventCount; i++) {
        const ev = w.events[i];
        if (ev?.kind === SimEventKind.damage && ev.entity === 0 && ev.other === m.botEntity) {
          damage += ev.value;
          hitT.push(t / 60);
          hitV.push(ev.value);
          if (damage >= 100 && t100 < 0) t100 = t / 60;
          if (damage >= 200 && t200 < 0) t200 = t / 60;
        }
      }
    }
    cell.runs++;
    let best = Infinity;
    for (let a = 0; a < hitT.length; a++) {
      let sum = 0;
      for (let b = a; b < hitT.length; b++) {
        sum += hitV[b] as number;
        if (sum >= 100) {
          best = Math.min(best, (hitT[b] as number) - (hitT[a] as number));
          break;
        }
      }
    }
    if (best < Infinity) cell.burst.push(best);
    if (first >= 0) cell.first.push(first);
    if (t100 >= 0) cell.ttk100.push(t100);
    if (t200 >= 0) cell.ttk200.push(t200);
  }
  return cell;
}

const mean = (a: number[]): string =>
  a.length === 0 ? '-' : (a.reduce((s, v) => s + v, 0) / a.length).toFixed(1);
/** Mean seconds, and how many runs never got there in 10 s. */
const ttk = (a: number[], runs: number): string =>
  `${mean(a)}${a.length < runs ? `(${runs - a.length}x)` : ''}`;

for (const level of LEVELS) {
  const rows: Record<string, string>[] = [];
  for (const target of TARGETS) {
    for (const [name, gun] of GUNS) {
      const row: Record<string, string> = { target, gun: name };
      for (const d of DISTANCES) {
        const c = run(level, target, gun, d);
        const pct = c.shots > 0 ? Math.round((100 * c.hits) / c.shots) : 0;
        const streak = c.afterHit > 0 ? Math.round((100 * c.hitAfterHit) / c.afterHit) : 0;
        row[`${d} m`] =
          `${pct}%(${streak}) ${mean(c.first)}s ${ttk(c.ttk100, c.runs)}/${ttk(c.ttk200, c.runs)} b${mean(c.burst)}`;
      }
      rows.push(row);
    }
  }
  console.log(
    `\n${level}: hit % (after a hit %), first shot (s), time to 100 / 200 damage (s; (Nx) = N of ${SEEDS} runs never got there in 10 s), b = fastest 100 damage (s)`,
  );
  console.table(rows);
}
