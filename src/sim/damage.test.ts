import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, secondsToTicks } from './config';
import { createInputCmd, quantizePitch, quantizeYaw } from './input';
import { createScenario, flatLevel, placeInAir, run, type Scenario } from './scenario';
import { stepWorld } from './step';
import { Buttons, SimEventKind, type EntityState, type InputCmd, type SimEvent } from './types';
import { addEntity, createWorld } from './world';

const w = defaultConfig.weapon;
const pistol = defaultConfig.guns[0]!;
const body = defaultConfig.body;
const FIRE_GAP = secondsToTicks(pistol.fireInterval);

/** Player at the origin looking along -Z at a target 10 m away; aims at `height` on it. */
function duelSetup(height: number): { s: Scenario; target: EntityState } {
  const s = createScenario();
  const target = addEntity(s.world, { x: 0, y: 0, z: -10 });
  run(s, 1);
  s.cmd.yaw = quantizeYaw(0);
  s.cmd.pitch = quantizePitch(Math.atan2(height - body.eyeHeight, 10 - 0.4));
  return { s, target };
}

function fireAndCollect(s: Scenario): SimEvent[] {
  s.cmd.buttons = Buttons.fire;
  run(s, 1);
  s.cmd.buttons = 0;
  const events: SimEvent[] = [];
  for (let i = 0; i < FIRE_GAP; i++) {
    run(s, 1);
    events.push(...s.world.events.slice(0, s.world.eventCount).map((e) => ({ ...e })));
  }
  return events;
}

describe('damage', () => {
  it('kills with 3 body hits (34 each), the killer is reported', () => {
    const { s, target } = duelSetup(1.2);
    const hp: number[] = [];
    let kill: SimEvent | undefined;
    for (let shot = 0; shot < 3; shot++) {
      const events = fireAndCollect(s);
      hp.push(target.hp);
      kill ??= events.find((e) => e.kind === SimEventKind.kill);
    }
    expect(hp).toEqual([66, 32, 0]);
    expect(target.alive).toBe(false);
    expect(kill).toEqual({ kind: SimEventKind.kill, entity: 1, value: 0, other: 0 });
  });

  it('kills with 2 head hits (50 each)', () => {
    const { s, target } = duelSetup(body.height - 0.1);
    fireAndCollect(s);
    expect(target.hp).toBe(50);
    fireAndCollect(s);
    expect(target.hp).toBe(0);
    expect(target.alive).toBe(false);
  });

  it('reports only the damage actually dealt and never goes below 0', () => {
    const { s, target } = duelSetup(0.9);
    target.hp = 10;
    const damage = fireAndCollect(s).find((e) => e.kind === SimEventKind.damage);
    expect(damage?.value).toBe(10);
    expect(target.hp).toBe(0);
  });

  it('passes through a teammate (no damage, no push) and hits the enemy behind it', () => {
    const { s, target } = duelSetup(1.3);
    const enemy = addEntity(s.world, { x: 0, y: 0, z: -16 });
    s.world.entities[0]!.team = 0;
    target.team = 0;
    enemy.team = 1;
    fireAndCollect(s);
    expect(target.hp).toBe(100);
    expect(target.vel.z).toBe(0);
    expect(enemy.hp).toBe(66);
  });

  it('leaves invulnerable entities (playground dummies) unharmed', () => {
    const { s, target } = duelSetup(0.9);
    target.invulnerable = true;
    fireAndCollect(s);
    expect(target.hp).toBe(w.maxHp);
    expect(target.vel.z).not.toBe(0); // the impact still pushes
  });
});

describe('dead entities', () => {
  it('do not move, shoot or get hit', () => {
    const { s, target } = duelSetup(0.9);
    target.alive = false;
    placeInAir(s, 0); // keep the player where it is
    s.player.onGround = true;
    const y = target.pos.y;
    const events = fireAndCollect(s);
    expect(s.world.shots[0]?.hitEntity ?? -1).toBe(-1);
    expect(events.some((e) => e.kind === SimEventKind.damage)).toBe(false);
    expect(target.pos.y).toBe(y);
  });

  it('cannot fire', () => {
    const s = createScenario();
    placeInAir(s, 50);
    s.player.alive = false;
    s.cmd.buttons = Buttons.fire;
    run(s, 1);
    expect(s.world.shotCount).toBe(0);
  });
});

describe('mutual kill', () => {
  /** A and B face each other with 34 hp and fire in the same tick, created in `order`. */
  function mutual(order: 'ab' | 'ba'): { a: EntityState; b: EntityState } {
    const world = createWorld(flatLevel(), cloneConfig(defaultConfig));
    const pa = { x: 0, y: 0, z: 0 };
    const pb = { x: 0, y: 0, z: -8 };
    const first = addEntity(world, order === 'ab' ? pa : pb);
    const second = addEntity(world, order === 'ab' ? pb : pa);
    const [a, b] = order === 'ab' ? [first, second] : [second, first];
    a.hp = 34;
    b.hp = 34;
    const cmdA: InputCmd = { ...createInputCmd(), yaw: quantizeYaw(0), buttons: Buttons.fire };
    const cmdB: InputCmd = {
      ...createInputCmd(),
      yaw: quantizeYaw(Math.PI),
      buttons: Buttons.fire,
    };
    const cmds = order === 'ab' ? [cmdA, cmdB] : [cmdB, cmdA];
    for (let t = 0; t < 3; t++) stepWorld(world, cmds);
    return { a, b };
  }

  it('kills both, whatever the entity order', () => {
    for (const order of ['ab', 'ba'] as const) {
      const { a, b } = mutual(order);
      expect([a.alive, b.alive]).toEqual([false, false]);
    }
  });
});

describe('shield events (Battle Royale)', () => {
  const kinds = (events: SimEvent[]): number[] =>
    events.filter((e) => e.entity === 1 && e.kind !== SimEventKind.land).map((e) => e.kind);

  it('a hit on a shield reports what it absorbed before the damage', () => {
    const { s, target } = duelSetup(1.2);
    target.shield = 50;
    const events = fireAndCollect(s);
    expect(kinds(events)).toEqual([SimEventKind.shieldHit, SimEventKind.damage]);
    expect(events[0]).toEqual({ kind: SimEventKind.shieldHit, entity: 1, value: 34, other: 0 });
    expect(target.shield).toBe(16);
    expect(target.hp).toBe(100);
  });

  it('a hit that empties the shield also breaks it, the rest goes to health', () => {
    const { s, target } = duelSetup(1.2);
    target.shield = 20;
    const events = fireAndCollect(s);
    expect(kinds(events)).toEqual([
      SimEventKind.shieldHit,
      SimEventKind.shieldBreak,
      SimEventKind.damage,
    ]);
    expect(events[0]?.value).toBe(20);
    expect(events[1]).toEqual({ kind: SimEventKind.shieldBreak, entity: 1, value: 0, other: 0 });
    expect(events[2]?.value).toBe(34);
    expect(target.hp).toBe(86);
  });

  it('no shield, no shield events', () => {
    const { s } = duelSetup(1.2);
    expect(kinds(fireAndCollect(s))).toEqual([SimEventKind.damage]);
  });
});
