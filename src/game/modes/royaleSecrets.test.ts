import { describe, expect, it } from 'vitest';
import { royale } from '../../levels/royale';
import { ISLAND_SECRETS } from '../../levels/royale/secrets';
import { findGround, fitsAt, groundHit } from '../../sim/collision';
import { raycastLevel } from '../../sim/raycast';
import { cloneConfig, defaultConfig } from '../../sim/config';
import type { EntityState, ShotEvent, Vec3 } from '../../sim/types';
import { createEntity, type World } from '../../sim/world';
import { FoxStage } from './royaleFox';
import { RoyaleLoot } from './royaleLoot';
import {
  DUCK_HITS,
  RoyaleSecrets,
  SAUCER_CHARGE,
  SAUCER_FIRST,
  type SecretKind,
  type SecretsHost,
} from './royaleSecrets';

const level = royale();
const waypoints = level.duel?.waypoints ?? [];
const config = cloneConfig(defaultConfig);
const body = { halfWidth: config.body.width / 2, height: config.body.height };

function shotEvent(): ShotEvent {
  return {
    shooter: 0,
    origin: { x: 0, y: 0, z: 0 },
    end: { x: 0, y: 0, z: 0 },
    normal: { x: 0, y: 0, z: 0 },
    hitEntity: -1,
    hitSomething: true,
    headshot: false,
    recoil: false,
    weapon: 0,
    pierced: false,
  };
}

/** A tiny match around the secrets: two fighters, shots set by hand. */
function setup(human = true) {
  const entities = [
    createEntity(0, { x: 0, y: 0, z: 0 }, 0, 0, 100),
    createEntity(1, { x: 50, y: 0, z: 50 }, 0, 0, 100),
  ];
  const world = { tick: 0, entities, shots: [shotEvent()], shotCount: 0 } as unknown as World;
  const loot = new RoyaleLoot();
  const noises: Vec3[] = [];
  const glided: number[] = [];
  const host: SecretsHost = {
    human,
    loot,
    waypoints,
    boxes: level.boxes,
    fighters: [0, 1],
    noise: (x, z) => noises.push({ x, y: 0, z }),
    grounded: (e) => (entities[e] as EntityState).alive && !glided.includes(e),
    glide: (e) => glided.push(e),
  };
  const secrets = new RoyaleSecrets();
  secrets.reset(true, 1234, 0);
  const said: SecretKind[] = [];
  secrets.onSecret = (kind) => said.push(kind);
  /** One tick with a shot by `shooter` from 20 m south straight at `at`. */
  const fire = (at: Vec3, shooter = 0): void => {
    const s = world.shots[0] as ShotEvent;
    s.shooter = shooter;
    s.origin = { x: at.x, y: at.y, z: at.z + 20 };
    s.end = { x: at.x, y: at.y, z: at.z - 0.2 };
    world.shotCount = 1;
    world.tick += 90;
    secrets.afterTick(world, host);
    world.shotCount = 0;
  };
  return { world, loot, host, secrets, noises, glided, said, fire, entities };
}

/** True if a body can stand at `p` (on something, not inside anything). */
function standable(p: Vec3): boolean {
  return (
    findGround(p, level.boxes, body) &&
    Math.abs(groundHit.top - p.y) < 0.05 &&
    fitsAt(p, level.boxes, body)
  );
}

describe('island secrets (island life)', () => {
  it('rings the bell when the player shoots it, and bots come to listen', () => {
    const t = setup();
    t.fire(ISLAND_SECRETS.bell, 1);
    expect(t.secrets.bellRings).toBe(0);
    t.fire(ISLAND_SECRETS.bell);
    expect(t.secrets.bellRings).toBe(1);
    expect(t.noises).toHaveLength(1);
    expect(t.said).toEqual(['bell']);
  });

  it('lights the beacon and its gold chest once all three bowls burn', () => {
    const t = setup();
    for (const b of ISLAND_SECRETS.bowls.slice(0, 2)) t.fire(b);
    expect(t.secrets.beaconAt).toBe(-1);
    t.fire(ISLAND_SECRETS.bowls[0] as Vec3);
    expect(t.said).toEqual(['bowl', 'bowl']);
    t.fire(ISLAND_SECRETS.bowls[2] as Vec3);
    expect(t.secrets.beaconAt).toBeGreaterThan(0);
    const chest = t.loot.items.at(-1);
    expect(chest?.kind).toBe('chest');
    expect(chest?.tier).toBe(2);
    expect(t.said).toEqual(['bowl', 'bowl', 'bowl', 'beacon']);
  });

  it('lays a golden egg after enough hits on the duck, only from the player', () => {
    const t = setup();
    for (let i = 0; i < DUCK_HITS + 3; i++) t.fire(ISLAND_SECRETS.duck.body, 1);
    expect(t.secrets.duckHits).toBe(0);
    for (let i = 0; i < DUCK_HITS - 1; i++) t.fire(ISLAND_SECRETS.duck.head);
    expect(t.secrets.eggAt).toBe(-1);
    t.fire(ISLAND_SECRETS.duck.body);
    expect(t.secrets.eggAt).toBeGreaterThan(0);
    expect(t.loot.items.filter((i) => i.look === 'egg')).toHaveLength(1);
    t.fire(ISLAND_SECRETS.duck.body);
    expect(t.loot.items.filter((i) => i.look === 'egg')).toHaveLength(1);
  });

  it('puts the rewards where a body can stand', () => {
    expect(standable(ISLAND_SECRETS.beaconChest)).toBe(true);
    expect(standable(ISLAND_SECRETS.duck.egg)).toBe(true);
    const u = ISLAND_SECRETS.saucer;
    expect(standable({ x: u.x, y: u.y, z: u.z })).toBe(true);
  });

  it('opens nothing without a person in seat 0', () => {
    const t = setup(false);
    t.fire(ISLAND_SECRETS.bell);
    for (const b of ISLAND_SECRETS.bowls) t.fire(b);
    for (let i = 0; i < DUCK_HITS; i++) t.fire(ISLAND_SECRETS.duck.body);
    expect(t.said).toEqual([]);
    expect(t.loot.items).toHaveLength(0);
  });

  it('lets the saucer lift whoever stands on its dome and throw them into a glide', () => {
    const t = setup();
    const u = ISLAND_SECRETS.saucer;
    const me = t.entities[0] as EntityState;
    Object.assign(me.pos, { x: u.x + 0.5, y: u.y, z: u.z });
    t.world.tick = (SAUCER_FIRST + SAUCER_CHARGE) * 60 + 5;
    for (let i = 0; i < 400 && t.glided.length === 0; i++) {
      t.secrets.afterTick(t.world, t.host);
      if (me.vel.y > 0) me.pos.y += me.vel.y / 60;
      me.pos.x += me.vel.x / 60;
      me.pos.z += me.vel.z / 60;
      t.world.tick++;
    }
    expect(t.glided).toEqual([0]);
    expect(me.pos.y).toBeGreaterThan(u.y + 25);
    expect(Math.hypot(me.vel.x, me.vel.z)).toBeGreaterThan(10);
  });

  it('has a fox lead the player along a ground trail to a buried gold chest', () => {
    const t = setup();
    const me = t.entities[0] as EntityState;
    const start = waypoints.find(
      (w) => w.pos.y === 0 && Math.hypot(w.pos.x - 40, w.pos.z - 60) < 12,
    );
    expect(start).toBeDefined();
    Object.assign(me.pos, start?.pos);
    const fox = t.secrets.fox;
    let ticks = 0;
    while (fox.stage !== FoxStage.gone && ticks < 60 * 300) {
      t.world.tick++;
      ticks++;
      // The player walks after the fox, 10 m behind it, once it is there.
      if (fox.stage === FoxStage.sitting || fox.stage === FoxStage.running) {
        const d = Math.hypot(fox.pos.x - me.pos.x, fox.pos.z - me.pos.z);
        if (d > 10) {
          me.pos.x += ((fox.pos.x - me.pos.x) / d) * (7 / 60);
          me.pos.z += ((fox.pos.z - me.pos.z) / d) * (7 / 60);
        }
      }
      t.secrets.afterTick(t.world, t.host);
    }
    expect(t.said).toEqual(['fox', 'foxChest']);
    const chest = t.loot.items.find((i) => i.look === 'buried');
    expect(chest?.tier).toBe(2);
    let length = 0;
    for (let i = 1; i < fox.trail.length; i++) {
      const a = fox.trail[i - 1] as Vec3;
      const b = fox.trail[i] as Vec3;
      length += Math.hypot(b.x - a.x, b.z - a.z);
    }
    expect(length).toBeGreaterThan(130);
    // All of it under the open sky (no roofs, no tree crowns over it).
    for (const p of fox.trail) {
      expect(
        raycastLevel({ x: p.x, y: p.y + 0.5, z: p.z }, { x: 0, y: 1, z: 0 }, level.boxes, 25),
      ).toBe(false);
    }
    expect(standable(chest?.pos as Vec3)).toBe(true);
  });
});
