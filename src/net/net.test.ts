import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../sim/config';
import { createInputCmd, quantizeYaw } from '../sim/input';
import { createScenario, run } from '../sim/scenario';
import { ENTITY_FIELDS, readEntity, writeEntity } from '../sim/serialize';
import { stepWorld } from '../sim/step';
import { Buttons } from '../sim/types';
import { addEntity, createEntity, createWorld } from '../sim/world';
import { flatLevel } from '../sim/scenario';
import { hashWorld } from '../sim/hash';
import { isValidCmd, RateLimiter, TickOrder } from './validate';

describe('entity serialization', () => {
  it('round-trips the full state bit-exactly (via JSON)', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.jump | Buttons.fire;
    s.cmd.yaw = quantizeYaw(0.3);
    run(s, 37);
    const out: number[] = [];
    writeEntity(s.player, out, 0);
    expect(out).toHaveLength(ENTITY_FIELDS);
    const copy = createEntity(0, { x: 0, y: 0, z: 0 }, 0, 0, 0);
    readEntity(JSON.parse(JSON.stringify(out)) as number[], 0, copy);
    const again: number[] = [];
    writeEntity(copy, again, 0);
    const unsignedZero = (v: number): number => (v === 0 ? 0 : v); // JSON turns -0 into 0
    expect(again.map(unsignedZero)).toEqual(out.map(unsignedZero));
  });

  it('lets a restored copy continue exactly like the original', () => {
    const a = createWorld(flatLevel(), cloneConfig(defaultConfig));
    const b = createWorld(flatLevel(), cloneConfig(defaultConfig));
    addEntity(a, { x: 0, y: 0, z: 0 });
    addEntity(b, { x: 5, y: 3, z: 1 });
    const cmd = { ...createInputCmd(), moveZ: 1, buttons: Buttons.jump };
    for (let t = 0; t < 50; t++) stepWorld(a, [cmd]);
    const wire: number[] = [];
    writeEntity(a.entities[0]!, wire, 0);
    readEntity(wire, 0, b.entities[0]!);
    b.tick = a.tick;
    for (let t = 0; t < 120; t++) {
      stepWorld(a, [cmd]);
      stepWorld(b, [cmd]);
    }
    expect(hashWorld(b)).toBe(hashWorld(a));
  });
});

describe('input validation', () => {
  it('accepts well-formed commands only', () => {
    expect(isValidCmd([10, 1, -1, 1000, -200, 5, 8])).toBe(true);
    expect(isValidCmd([10, 2, 0, 0, 0, 0, 0])).toBe(false); // moveX out of range
    expect(isValidCmd([10, 0, 0, 70000, 0, 0, 0])).toBe(false); // yaw
    expect(isValidCmd([10, 0, 0, 0, 20000, 0, 0])).toBe(false); // pitch beyond 89 deg
    expect(isValidCmd([10, 0, 0, 0, 0, 8, 0])).toBe(true); // sprint (M10)
    expect(isValidCmd([10, 0, 0, 0, 0, 16 | 32 | 192, 0])).toBe(true); // aim, reload, weapon (M16)
    expect(isValidCmd([10, 0, 0, 0, 0, 256, 0])).toBe(true); // knife bit (M22)
    expect(isValidCmd([10, 0, 0, 0, 0, 512, 0])).toBe(false); // unknown button
    expect(isValidCmd([10, 0, 0, 0.5, 0, 0, 0])).toBe(false); // not an integer
    expect(isValidCmd([10, 0, 0, 0, 0, 0])).toBe(false); // too short
    expect(isValidCmd('hello')).toBe(false);
  });

  it('rate-limits to 60 per second on average', () => {
    const limiter = new RateLimiter(60, 120);
    let accepted = 0;
    for (let i = 0; i < 600; i++) if (limiter.allow(i * 5)) accepted++; // 200/s for 3 s
    // Burst of 120 plus 60/s for 3 s.
    expect(accepted).toBeGreaterThan(290);
    expect(accepted).toBeLessThan(310);
  });

  it('keeps ticks in order and not too far ahead', () => {
    const order = new TickOrder();
    expect(order.check(100, 100)).toBe('ok');
    expect(order.check(100, 100)).toBe('duplicate');
    expect(order.check(99, 100)).toBe('duplicate');
    expect(order.check(200, 100)).toBe('future');
    expect(order.check(101, 105)).toBe('old');
    expect(order.check(106, 105)).toBe('ok');
  });
});

describe('lag compensation hook', () => {
  it('evaluates hits against the position the shooter saw', () => {
    const s = createScenario();
    const target = addEntity(s.world, { x: 3, y: 0, z: -10 }); // off to the side now
    run(s, 1);
    s.cmd.yaw = quantizeYaw(0); // aim straight ahead, where the target was
    s.cmd.buttons = Buttons.fire;
    s.world.hitPosition = (_shooter, t) => (t === target.id ? { x: 0, y: 0, z: -10 } : null);
    run(s, 1);
    expect(s.world.shots[0]?.hitEntity).toBe(target.id);

    const plain = createScenario();
    addEntity(plain.world, { x: 3, y: 0, z: -10 });
    run(plain, 1);
    plain.cmd.yaw = quantizeYaw(0);
    plain.cmd.buttons = Buttons.fire;
    run(plain, 1);
    expect(plain.world.shots[0]?.hitEntity).toBe(-1);
  });
});
