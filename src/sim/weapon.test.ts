import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, secondsToTicks, TICK_DT, WeaponId } from './config';
import { createInputCmd, dequantizeAngle, quantizePitch, quantizeYaw } from './input';
import { hashWorld } from './hash';
import { createScenario, flatLevel, placeInAir, run, runUntil, type Scenario } from './scenario';
import { stepWorld } from './step';
import { Buttons, ImpulseKind, type EntityState, type InputCmd } from './types';
import { horizontalSpeed } from './vec';
import { addEntity, createWorld } from './world';

const m = defaultConfig.movement;
const w = defaultConfig.weapon;
const pistol = defaultConfig.guns[0]!;
const DOWN = quantizePitch(-Math.PI / 2); // the pitch limit, -89 deg

function aim(s: Scenario, yaw: number, pitchSteps: number): void {
  s.cmd.yaw = quantizeYaw(yaw);
  s.cmd.pitch = pitchSteps;
}

function fireOnce(s: Scenario, extra = 0): void {
  s.cmd.buttons = Buttons.fire | extra;
  run(s, 1);
  s.cmd.buttons = 0;
}

describe('recoil', () => {
  it.each([
    { hit: 'floor', predict: false, boost: true },
    { hit: 'wall', predict: false, boost: false },
    { hit: 'enemy', predict: false, boost: false },
    { hit: 'enemy', predict: true, boost: true },
  ] as const)('SMG recoil for a $hit hit (prediction: $predict)', ({ hit, predict, boost }) => {
    const level = flatLevel(
      hit === 'wall'
        ? [{ min: { x: -2, y: 0, z: -2 }, max: { x: 2, y: 4, z: -1 }, material: 'wall' }]
        : [],
    );
    const s = createScenario(level);
    s.player.weapon = WeaponId.smg;
    s.world.config.guns[WeaponId.smg]!.hipSpread = 0;
    if (hit === 'enemy') addEntity(s.world, { x: 0, y: 0, z: -1 });
    aim(s, 0, quantizePitch(-Math.PI / 4));
    s.cmd.buttons = Buttons.fire;
    stepWorld(s.world, [s.cmd], predict);
    const impulse = s.player.lastImpulse;
    expect(Math.hypot(impulse.x, impulse.y, impulse.z)).toBeCloseTo(boost ? 1.6 : 1.1, 6);
    expect(s.world.shots[0]!.groundRecoilBlocked).toBe(hit === 'enemy' && !predict);
  });

  it('jump + shot straight down reaches the computed height', () => {
    const s = createScenario();
    aim(s, 0, DOWN);
    const y0 = s.player.pos.y;
    fireOnce(s, Buttons.jump); // jump and shoot in the same tick
    let peak = 0;
    runUntil(s, () => {
      peak = Math.max(peak, s.player.pos.y - y0);
      return s.player.onGround;
    });
    const up = m.jumpVelocity - Math.sin(dequantizeAngle(DOWN)) * pistol.recoilImpulse;
    const expected = (up * up) / (2 * m.gravity);
    expect(Math.abs(peak - expected) / expected).toBeLessThan(0.02);
  });

  it('pushes opposite to the view direction and costs one charge', () => {
    const s = createScenario();
    placeInAir(s, 50);
    aim(s, 0, 0); // looking along -Z
    fireOnce(s);
    expect(s.player.vel.z).toBe(pistol.recoilImpulse);
    expect(s.player.charges).toBe(w.maxCharges - 1);
    expect(s.player.lastImpulseKind).toBe(ImpulseKind.recoil);
  });

  it('fires without recoil when no charge is left', () => {
    const s = createScenario();
    placeInAir(s, 50);
    s.player.charges = 0;
    aim(s, 0, 0);
    fireOnce(s);
    expect(s.world.shotCount).toBe(1);
    expect(s.player.vel.z).toBe(0);
    expect(s.player.charges).toBe(0);
  });

  it('lifts off the ground at once when the push points up', () => {
    const s = createScenario();
    aim(s, 0, DOWN);
    fireOnce(s);
    expect(s.player.onGround).toBe(false);
    expect(s.player.vel.y).toBeGreaterThan(8);
    expect(s.player.charges).toBe(w.maxCharges - 1); // airborne: no refill
  });

  it('refills charges on landing', () => {
    const s = createScenario();
    aim(s, 0, DOWN);
    fireOnce(s);
    run(s, secondsToTicks(pistol.fireInterval));
    fireOnce(s);
    expect(s.player.charges).toBe(0);
    runUntil(s, () => s.player.onGround);
    expect(s.player.charges).toBe(w.maxCharges);
  });

  it('refills at once after a horizontal shot on the ground (SPEC 5.7 taken literally)', () => {
    const s = createScenario();
    aim(s, 0, 0);
    fireOnce(s);
    expect(s.player.onGround).toBe(true);
    expect(s.player.charges).toBe(w.maxCharges);
  });
});

describe('fire rate', () => {
  it(`fires exactly every ${secondsToTicks(pistol.fireInterval)} ticks while held`, () => {
    const s = createScenario();
    placeInAir(s, 500);
    s.cmd.buttons = Buttons.fire;
    const shotTicks: number[] = [];
    for (let t = 0; t < 120; t++) {
      run(s, 1);
      if (s.world.shotCount > 0) shotTicks.push(t);
    }
    const gaps = shotTicks.slice(1).map((t, i) => t - (shotTicks[i] as number));
    expect(shotTicks[0]).toBe(0);
    expect(new Set(gaps)).toEqual(new Set([secondsToTicks(pistol.fireInterval)]));
  });
});

describe('impact', () => {
  function shooterAndDummy(): { s: Scenario; dummy: EntityState } {
    const s = createScenario();
    const dummy = addEntity(s.world, { x: 0, y: 0, z: -10 });
    run(s, 1); // settle the dummy
    aim(s, 0, 0);
    return { s, dummy };
  }

  it('applies exactly the configured impulse, one tick later', () => {
    const { s, dummy } = shooterAndDummy();
    fireOnce(s);
    expect(s.world.shots[0]?.hitEntity).toBe(dummy.id);
    expect(dummy.vel).toEqual({ x: 0, y: 0, z: 0 }); // collected, not applied yet
    expect(dummy.pendingImpulse.z).toBe(-pistol.impactImpulse);
    expect(dummy.pendingImpulse.y).toBe(pistol.impactUp);

    run(s, 1);
    expect(dummy.lastImpulseKind).toBe(ImpulseKind.impact);
    expect(dummy.lastImpulse).toEqual({ x: 0, y: pistol.impactUp, z: -pistol.impactImpulse });
    expect(dummy.onGround).toBe(false);
    expect(dummy.vel.z).toBe(-pistol.impactImpulse);
    expect(dummy.vel.y).toBeCloseTo(pistol.impactUp - m.gravity * TICK_DT, 12);
  });

  it('never hits the shooter itself', () => {
    const s = createScenario();
    aim(s, 0, DOWN);
    fireOnce(s);
    expect(s.world.shots[0]?.hitEntity).toBe(-1);
    expect(s.world.shots[0]?.hitSomething).toBe(true); // the floor
  });

  it('is blocked by a wall in front of the target', () => {
    const level = flatLevel([
      { min: { x: -5, y: 0, z: -6 }, max: { x: 5, y: 5, z: -5 }, material: 'wall' },
    ]);
    const s = createScenario(level);
    const dummy = addEntity(s.world, { x: 0, y: 0, z: -10 });
    aim(s, 0, 0);
    fireOnce(s);
    run(s, 1);
    expect(dummy.lastImpulseKind).toBe(ImpulseKind.none);
  });
});

describe('determinism with shots', () => {
  /** Two entities facing each other, both firing in the same tick, created in `order`. */
  function duel(order: 'ab' | 'ba'): { a: EntityState; b: EntityState; hash: number } {
    const world = createWorld(flatLevel(), cloneConfig(defaultConfig));
    const spawnA = { x: 0, y: 0, z: 0 };
    const spawnB = { x: 0, y: 0, z: -8 };
    const first = addEntity(world, order === 'ab' ? spawnA : spawnB);
    const second = addEntity(world, order === 'ab' ? spawnB : spawnA);
    const [a, b] = order === 'ab' ? [first, second] : [second, first];
    const cmdA: InputCmd = { ...createInputCmd(), yaw: quantizeYaw(0) };
    const cmdB: InputCmd = { ...createInputCmd(), yaw: quantizeYaw(Math.PI) };
    const cmds = order === 'ab' ? [cmdA, cmdB] : [cmdB, cmdA];
    for (let t = 0; t < 90; t++) {
      cmdA.buttons = t % 30 === 5 ? Buttons.fire | Buttons.jump : 0;
      cmdB.buttons = t % 30 === 5 ? Buttons.fire : 0;
      stepWorld(world, cmds);
    }
    return { a, b, hash: hashWorld(world) };
  }

  it('gives the same result regardless of entity order', () => {
    const ab = duel('ab');
    const ba = duel('ba');
    for (const key of ['pos', 'vel', 'lastImpulse'] as const) {
      expect(ba.a[key]).toEqual(ab.a[key]);
      expect(ba.b[key]).toEqual(ab.b[key]);
    }
    expect(ba.a.charges).toBe(ab.a.charges);
    expect(horizontalSpeed(ab.b.vel) + Math.abs(ab.b.pos.z + 8)).toBeGreaterThan(0); // B was hit
  });

  it('is bit-identical across two runs', () => {
    expect(duel('ab').hash).toBe(duel('ab').hash);
  });
});
