import { describe, expect, it } from 'vitest';
import { botDifficulties, cloneConfig, defaultConfig, WeaponId } from '../sim/config';
import { createInputCmd } from '../sim/input';
import { Prng } from '../sim/prng';
import type { EntityState, LevelDef, Waypoint } from '../sim/types';
import { DuelMatch } from './duelMatch';

/** A flat strip: the bot fights a target kept 25 m in front of it (as `npm run botfight`). */
const points: [number, number][] = [];
for (let z = -60; z <= 60; z += 6) points.push([0, z]);
const waypoints: Waypoint[] = points.map(([x, z], i) => ({
  pos: { x, y: 0, z },
  links: [i - 1, i + 1].filter((j) => j >= 0 && j < points.length),
}));
const strip: LevelDef = {
  id: 'aimstrip',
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

/** Hit share, and hit share of the shots right after a hit, against a standing or strafing target. */
function fight(strafe: boolean): { hit: number; afterHit: number } {
  let shots = 0;
  let hits = 0;
  let after = 0;
  let afterHits = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const skill = { ...botDifficulties.hard, weapons: [WeaponId.pistol] };
    const m = new DuelMatch(strip, cloneConfig(defaultConfig), skill, seed);
    m.restart();
    const bot = m.session.world.entities[m.botEntity] as EntityState;
    const p = m.session.player;
    const rng = new Prng(seed * 977 + 25);
    const cmd = createInputCmd();
    let left = 0;
    let last = false;
    for (let t = 0; t < 8 * 60; t++) {
      p.pos.z = bot.pos.z + 25;
      p.vel.z = 0;
      p.hp = 1000;
      p.alive = true;
      p.invulnerable = false;
      if (strafe && --left <= 0) {
        left = Math.round(rng.range(0.25, 0.7) * 60);
        cmd.moveX = rng.next() < 0.5 ? -1 : 1;
      }
      if (p.pos.x > 9) cmd.moveX = -1;
      if (p.pos.x < -9) cmd.moveX = strafe ? 1 : 0;
      m.tick(cmd);
      const w = m.session.world;
      for (let i = 0; i < w.shotCount; i++) {
        const s = w.shots[i];
        if (!s || s.pierced || s.shooter !== m.botEntity) continue;
        const hit = s.hitEntity === 0;
        shots++;
        if (hit) hits++;
        if (last) {
          after++;
          if (hit) afterHits++;
        }
        last = hit;
      }
    }
  }
  return { hit: hits / shots, afterHit: afterHits / Math.max(1, after) };
}

describe('bot aim (bot milestone)', () => {
  const still = fight(false);
  const moving = fight(true);

  it('hits a strafing target clearly less often than a standing one', () => {
    expect(still.hit).toBeGreaterThan(0.3);
    expect(moving.hit).toBeLessThan(still.hit * 0.85);
    // ...but never hopelessly.
    expect(moving.hit).toBeGreaterThan(0.15);
  });

  it('hits shot by shot, not in streaks', () => {
    expect(still.afterHit - still.hit).toBeLessThan(0.12);
  });
});
