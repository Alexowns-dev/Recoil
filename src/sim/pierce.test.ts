import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, secondsToTicks, WeaponId } from './config';
import { quantizeYaw } from './input';
import { createScenario, flatLevel, run, type Scenario } from './scenario';
import { stepWorld } from './step';
import { Buttons, type EntityState, type ShotEvent } from './types';
import { addEntity } from './world';
import { healKiller } from './weapon';

const SELECT = (gun: number): number => (gun + 1) << 6;

/** A gun in hand and bodies in a line along -Z at the eye's height (their head, or `lift` lower). */
function line(gun: number, at: number[], lift = 0): { s: Scenario; bodies: EntityState[] } {
  const config = cloneConfig(defaultConfig);
  for (const g of config.guns) {
    g.hipSpread = 0;
    g.adsSpread = 0;
  }
  const s = createScenario(flatLevel(), config);
  const bodies = at.map((z) => addEntity(s.world, { x: 0, y: 0, z }));
  s.cmd.yaw = quantizeYaw(0);
  s.cmd.pitch = 0;
  s.cmd.buttons = SELECT(gun);
  run(s, secondsToTicks(config.guns[gun]?.switchTime ?? 0) + 2);
  for (const b of bodies) b.pos.y = lift;
  return { s, bodies };
}

function fire(s: Scenario, lift: number, bodies: EntityState[]): ShotEvent[] {
  const shots: ShotEvent[] = [];
  s.cmd.buttons = s.cmd.buttons | Buttons.fire;
  for (const b of bodies) b.pos.y = lift;
  stepWorld(s.world, [s.cmd]);
  for (let i = 0; i < s.world.shotCount; i++) shots.push({ ...(s.world.shots[i] as ShotEvent) });
  s.cmd.buttons = s.cmd.buttons & ~Buttons.fire;
  for (const b of bodies) b.pos.y = lift;
  stepWorld(s.world, [s.cmd]);
  return shots;
}

describe('sniper pierce (v3 M31 playtest)', () => {
  it('a head shot kills the first and goes on into the head behind it', () => {
    const { s, bodies } = line(WeaponId.sniper, [-8, -11]);
    const shots = fire(s, 0, bodies);
    expect(bodies[0]?.alive).toBe(false);
    expect(bodies[1]?.alive).toBe(false); // 150 x 0.8 = 120 is still a kill
    expect(shots.map((x) => [x.hitEntity, x.headshot, x.pierced])).toEqual([
      [1, true, false],
      [2, true, true],
      [-1, false, true], // and on along its line
    ]);
    // The next piece of the line starts where the bullet left the last body.
    expect(shots[1]?.origin.z).toBeCloseTo(shots[0]?.end.z as number, 6);
    expect(shots[2]?.origin.z).toBeCloseTo(shots[1]?.end.z as number, 6);
    // Only the first is a shot of its own.
    expect(shots.filter((x) => !x.pierced)).toHaveLength(1);
  });

  it('loses damage per body and stops after its limit', () => {
    const { s, bodies } = line(WeaponId.sniper, [-6, -8, -10, -12], 0.6);
    const shots = fire(s, 0.6, bodies);
    expect(bodies.map((b) => b.hp)).toEqual([20, 36, 49, 100]); // 80, 64, 51, then none
    expect(shots.map((x) => x.hitEntity)).toEqual([1, 2, 3]);
  });

  it('a wall stops it', () => {
    const { s, bodies } = line(WeaponId.sniper, [-6, -12]);
    (s.world.dynamic.solids as unknown[]).push({
      min: { x: -5, y: 0, z: -9.2 },
      max: { x: 5, y: 5, z: -9 },
      material: 'wall',
    });
    const shots = fire(s, 0, bodies);
    expect(bodies[1]?.hp).toBe(100);
    expect(shots[shots.length - 1]?.end.z).toBeCloseTo(-9, 5);
  });

  it('other guns stop in the first body', () => {
    const { s, bodies } = line(WeaponId.pistol, [-6, -9]);
    const shots = fire(s, 0, bodies);
    expect(bodies[1]?.hp).toBe(100);
    expect(shots).toHaveLength(1);
  });
});

describe('heal on a kill (v3 M31 playtest)', () => {
  it('adds 50 up to the maximum, nothing for a dead killer', () => {
    const s = createScenario();
    const e = s.player;
    e.hp = 30;
    healKiller(s.world, 0);
    expect(e.hp).toBe(80);
    healKiller(s.world, 0);
    expect(e.hp).toBe(100);
    e.hp = 10;
    e.alive = false;
    healKiller(s.world, 0);
    expect(e.hp).toBe(10);
  });
});
