import { tdmTeamSizeFor } from '../src/levels/arenas';
import { TdmMatch } from '../src/game/tdmMatch';
import { foundry } from '../src/levels/foundry';
import { levels } from '../src/levels';
import { botDifficulties, cloneConfig, defaultConfig, secondsToTicks } from '../src/sim/config';
import { createInputCmd } from '../src/sim/input';
import { SimEventKind, type EntityState, type LevelDef } from '../src/sim/types';
import { GUN_NAMES } from '../src/ui/weaponHud';
import { ClimbPhase } from '../src/bot/climb';
import { Mode } from '../src/bot/tactics';

/**
 * Headless Team Deathmatch (v3 M28): bot-only matches at each map's team size. Prints team
 * wins, score, how many deaths came within 3 s of a respawn (spawn kills), lane use, spawn
 * flips and the tick cost; how the bots play (v3 M29): kills per gun, slides, recoil
 * boosts and lane changes per bot and minute; climbs to the high ground and the share of
 * time up there (v3 M29 playtest); time standing still outside a fight, the mean speed
 * and hit / head shot rates per gun (v3 M30 playtest: "they camp, and sometimes aim like
 * gods"). `npm run tdms -- 6 hard` plays at another difficulty. Where the bots are (v3 M31
 * playtest: "they stay in their own half"): the share of time in the enemy half and deep in
 * it; `CAMP=1` leaves the player's seat empty in its base and counts the enemies that come
 * within 25 m of it per minute.
 */
const CAMP = !!process.env.CAMP;
const NEAR = 25;
const TDM_MAPS = new Set(['freighter', 'hollow-farm', 'skyline-hotel']);
const maps: LevelDef[] = [foundry, ...Object.values(levels).filter((l) => TDM_MAPS.has(l.id))];
const MATCHES = Number(process.argv[2] ?? 6);
const LEVEL = (process.argv[3] ?? 'medium') as keyof typeof botDifficulties;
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
  const byGun = new Map<string, number>();
  let slides = 0;
  let boosts = 0;
  let laneChanges = 0;
  let climbs = 0;
  let onTop = 0;
  let botTicks = 0;
  let still = 0;
  let calmTicks = 0;
  let speedSum = 0;
  const shots = new Map<string, [number, number, number]>();
  let enemyHalf = 0;
  let deep = 0;
  let aliveTicks = 0;
  let visits = 0;
  for (let seed = 1; seed <= MATCHES; seed++) {
    const skill = botDifficulties[LEVEL];
    const m = new TdmMatch(
      level,
      cloneConfig(defaultConfig),
      skill,
      seed,
      CAMP ? undefined : skill,
      tdmTeamSizeFor(level.id),
    );
    const near: boolean[] = [];
    const world = m.session.world;
    const born: number[] = [];
    let done = false;
    let first = -1;
    m.onRespawn = (e) => (born[e] = world.tick);
    for (const s of m.mode.scores) born[s.entity] = 0;
    const lastLane: number[] = [];
    const lastClimb: number[] = [];
    m.session.onEvent = (e) => {
      if (e.kind === SimEventKind.slideStart) slides++;
    };
    m.session.onShot = (shot) => {
      if (shot.pierced) return;
      const e = world.entities[shot.shooter] as EntityState;
      const dx = shot.end.x - shot.origin.x;
      const dz = shot.end.z - shot.origin.z;
      const dy = shot.end.y - shot.origin.y;
      // Straight down from the air: a recoil boost (not a shot at someone below).
      if (shot.recoil && !e.onGround && dy < -2 * Math.hypot(dx, dz)) {
        boosts++;
        return;
      }
      const gun = GUN_NAMES[shot.weapon] ?? '?';
      const t = shots.get(gun) ?? [0, 0, 0];
      t[0]++;
      if (shot.hitEntity >= 0) t[1]++;
      if (shot.headshot) t[2]++;
      shots.set(gun, t);
    };
    m.mode.onScore = (k, v, reason) => {
      if (k >= 0 && reason === 'kill') {
        const gun = GUN_NAMES[(world.entities[k] as EntityState).weapon] ?? '?';
        byGun.set(gun, (byGun.get(gun) ?? 0) + 1);
      }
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
      for (const [i, bot] of m.bots.entries()) {
        const top = bot.climbPhase === ClimbPhase.top;
        if (top) onTop++;
        if (top && lastClimb[i] !== ClimbPhase.top) climbs++;
        lastClimb[i] = bot.climbPhase;
        botTicks++;
        const body = world.entities[m.entityOf(i)] as EntityState;
        if (body.alive) {
          // Depth toward the enemy base: 0 the middle, 1 the enemy base.
          const team = m.mode.teamOf(m.entityOf(i));
          const mid = m.mode.front(team, 0);
          const depth = (body.pos[m.mode.axis] - mid) / (m.mode.front(team, 1) - mid);
          aliveTicks++;
          if (depth > 0) enemyHalf++;
          if (depth > 0.5) deep++;
          if (CAMP && team === 1) {
            const me = world.entities[0] as EntityState;
            const close = Math.hypot(body.pos.x - me.pos.x, body.pos.z - me.pos.z) < NEAR;
            if (close && !near[i]) visits++;
            near[i] = close;
          }
        }
        if (body.alive && bot.mode !== Mode.fight) {
          calmTicks++;
          const v = Math.hypot(body.vel.x, body.vel.z);
          speedSum += v;
          if (v < 1) still++;
        }
      }
      if (ticks % 60 === 0) {
        for (let i = 0; i < m.botCount; i++) {
          const e = m.entityOf(i);
          if ((world.entities[e] as EntityState).alive)
            lanes[m.laneOf[e] ?? 4] = (lanes[m.laneOf[e] ?? 4] ?? 0) + 1;
          if (lastLane[e] !== undefined && lastLane[e] !== m.laneOf[e]) laneChanges++;
          lastLane[e] = m.laneOf[e] ?? 0;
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
  const perBotMinute = (n: number): string => ((n / (seconds / 60) / 7) * 1).toFixed(2);
  const total = [...byGun.values()].reduce((a, b) => a + b, 0);
  console.log(
    `         kills by gun ${[...byGun].map(([g, n]) => `${g} ${Math.round((100 * n) / total)} %`).join(', ')} | ` +
      `per bot and minute: slides ${perBotMinute(slides)}, boosts ${perBotMinute(boosts)}, lane changes ${perBotMinute(laneChanges)}, ` +
      `climbs ${perBotMinute(climbs)} | on high ground ${((100 * onTop) / Math.max(1, botTicks)).toFixed(1)} % of the time`,
  );
  console.log(
    `         out of fights: still ${((100 * still) / Math.max(1, calmTicks)).toFixed(1)} % of the time, ` +
      `mean speed ${(speedSum / Math.max(1, calmTicks)).toFixed(2)} m/s | hits / head shots per shot: ` +
      [...shots]
        .map(
          ([g, [n, h, hs]]) =>
            `${g} ${Math.round((100 * h) / n)} / ${Math.round((100 * hs) / n)} %`,
        )
        .join(', '),
  );
  console.log(
    `         in the enemy half ${((100 * enemyHalf) / Math.max(1, aliveTicks)).toFixed(1)} % of the time, ` +
      `deep in it (> 0.5) ${((100 * deep) / Math.max(1, aliveTicks)).toFixed(1)} %` +
      (CAMP
        ? ` | enemies within ${NEAR} m of a player in its base: ${(visits / (seconds / 60)).toFixed(2)} per minute`
        : ''),
  );
}
