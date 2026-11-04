import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, TICK_DT } from './config';
import { quantizeYaw } from './input';
import {
  aimAlongVelocity,
  createScenario,
  flatLevel,
  placeInAir,
  run,
  runUntil,
  type Scenario,
} from './scenario';
import { Buttons } from './types';
import { horizontalSpeed } from './vec';

const m = defaultConfig.movement;
/** yaw that makes "forward" point along +X. */
const YAW_PLUS_X = -Math.PI / 2;

describe('ground movement', () => {
  it('stays perfectly still without input', () => {
    const s = createScenario();
    const start = { ...s.player.pos };
    run(s, 600);
    expect(s.player.pos).toEqual(start);
    expect(s.player.vel).toEqual({ x: 0, y: 0, z: 0 });
    expect(s.player.onGround).toBe(true);
  });

  it('reaches exactly groundMaxSpeed and no more', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    run(s, 120);
    expect(horizontalSpeed(s.player.vel)).toBeCloseTo(m.groundMaxSpeed, 9);
  });

  it('stops from max speed in under 0.5 s', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    run(s, 120);
    s.cmd.moveZ = 0;
    const ticks = runUntil(s, () => horizontalSpeed(s.player.vel) === 0);
    expect(ticks * TICK_DT).toBeLessThan(0.5);
  });

  it('caps diagonal input at groundMaxSpeed', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    s.cmd.moveX = 1;
    run(s, 120);
    expect(horizontalSpeed(s.player.vel)).toBeCloseTo(m.groundMaxSpeed, 9);
  });
});

describe('sprint (M10)', () => {
  const sprintFor = (moveX: number, moveZ: number, extra = 0): number => {
    const s = createScenario();
    s.cmd.moveX = moveX;
    s.cmd.moveZ = moveZ;
    s.cmd.buttons = Buttons.sprint | extra;
    run(s, 120);
    return horizontalSpeed(s.player.vel);
  };

  it('reaches sprintMaxSpeed forward and on diagonals', () => {
    expect(sprintFor(0, 1)).toBeCloseTo(m.sprintMaxSpeed, 9);
    expect(sprintFor(1, 1)).toBeCloseTo(m.sprintMaxSpeed, 9);
  });

  it('only walks backwards or sideways', () => {
    expect(sprintFor(0, -1)).toBeCloseTo(m.groundMaxSpeed, 9);
    expect(sprintFor(1, 0)).toBeCloseTo(m.groundMaxSpeed, 9);
  });

  it('does not sprint while crouched', () => {
    expect(sprintFor(0, 1, Buttons.crouch)).toBeCloseTo(m.crouchMaxSpeed, 9);
  });

  it('stops from sprint speed in under 0.5 s', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.sprint;
    run(s, 120);
    s.cmd.moveZ = 0;
    s.cmd.buttons = 0;
    const ticks = runUntil(s, () => horizontalSpeed(s.player.vel) === 0);
    expect(ticks * TICK_DT).toBeLessThan(0.5);
  });

  it('walking or sprinting plus crouch slides (v3 M30); standing it only crouches', () => {
    for (const [buttons, moveZ, slides] of [
      [0, 0, false],
      [0, 1, true],
      [Buttons.sprint, 1, true],
    ] as const) {
      const s = createScenario();
      s.cmd.moveZ = moveZ;
      s.cmd.buttons = buttons;
      run(s, 120);
      s.cmd.buttons = buttons | Buttons.crouch;
      run(s, 1);
      expect(s.player.slideTicks > 0).toBe(slides);
    }
  });

  it('reaches sprint speed quickly from walking (M15)', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    run(s, 120);
    s.cmd.buttons = Buttons.sprint;
    const ticks = runUntil(s, () => horizontalSpeed(s.player.vel) >= m.sprintMaxSpeed - 0.1);
    expect(ticks * TICK_DT).toBeLessThan(0.2);
    run(s, 60);
    expect(horizontalSpeed(s.player.vel)).toBeCloseTo(m.sprintMaxSpeed, 6);
  });

  it('drops back to walking speed at once when Shift is released, no glide (M15)', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.sprint;
    run(s, 120);
    s.cmd.buttons = 0; // W still held
    const ticks = runUntil(s, () => horizontalSpeed(s.player.vel) <= m.groundMaxSpeed + 0.1);
    expect(ticks * TICK_DT).toBeLessThan(0.12);
    run(s, 60);
    expect(horizontalSpeed(s.player.vel)).toBeCloseTo(m.groundMaxSpeed, 6);
  });

  it('stops within 0.2 s when the keys are released (M15, no gliding)', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    run(s, 120);
    s.cmd.moveZ = 0;
    const ticks = runUntil(s, () => horizontalSpeed(s.player.vel) === 0);
    expect(ticks * TICK_DT).toBeLessThan(0.2);
  });

  it('air control does not depend on the walking speed', () => {
    const a = cloneConfig(defaultConfig);
    const b = cloneConfig(defaultConfig);
    b.movement.groundMaxSpeed = 3;
    const speeds = [a, b].map((config) => {
      const s = createScenario(flatLevel(), config);
      placeInAir(s, 100);
      s.player.vel.x = 8;
      s.cmd.moveX = 1;
      run(s, 30, () => aimAlongVelocity(s));
      return horizontalSpeed(s.player.vel);
    });
    expect(speeds[1]).toBe(speeds[0]);
  });
});

describe('jump', () => {
  it('reaches v^2 / (2g) within 2 %', () => {
    const s = createScenario();
    const y0 = s.player.pos.y;
    s.cmd.buttons = Buttons.jump;
    run(s, 1);
    s.cmd.buttons = 0;
    let maxY = s.player.pos.y;
    runUntil(s, () => {
      maxY = Math.max(maxY, s.player.pos.y);
      return s.player.onGround;
    });
    const expected = (m.jumpVelocity * m.jumpVelocity) / (2 * m.gravity);
    expect(Math.abs(maxY - y0 - expected) / expected).toBeLessThan(0.02);
  });

  it('loses no speed to friction when jumping on the first ground tick', () => {
    const config = cloneConfig(defaultConfig);
    config.movement.autoHop = true; // a held jump re-jumps on landing
    const s = createScenario(undefined, config);
    placeInAir(s, 0.5);
    s.player.vel.x = 10;
    s.cmd.buttons = Buttons.jump;
    s.player.prevButtons = Buttons.jump;
    runUntil(s, () => s.player.onGround);
    const landed = horizontalSpeed(s.player.vel);
    run(s, 1);
    expect(s.player.onGround).toBe(false);
    expect(s.player.vel.y).toBeGreaterThan(0);
    expect(horizontalSpeed(s.player.vel)).toBe(landed);
  });

  it('does lose speed when staying on the ground for that tick', () => {
    const s = createScenario();
    placeInAir(s, 0.5);
    s.player.vel.x = 10;
    runUntil(s, () => s.player.onGround);
    const landed = horizontalSpeed(s.player.vel);
    run(s, 1);
    expect(horizontalSpeed(s.player.vel)).toBeLessThan(landed);
  });
});

describe('air control (v3 M29)', () => {
  it('A/D move you sideways in the air, but never faster than you were', () => {
    const s = createScenario();
    s.cmd.yaw = quantizeYaw(YAW_PLUS_X);
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.sprint;
    run(s, 120);
    const takeoff = horizontalSpeed(s.player.vel);
    s.cmd.buttons = Buttons.sprint | Buttons.jump;
    run(s, 1);
    s.cmd.buttons = 0;
    s.cmd.moveZ = 0;
    s.cmd.moveX = -1; // A: to the left of the view (+X), that is -Z
    run(s, 18); // 0.3 s
    expect(s.player.vel.z).toBeLessThan(-2.5);
    expect(horizontalSpeed(s.player.vel)).toBeLessThanOrEqual(takeoff + 1e-9);
  });
});

describe('air control per key (v3 M30 playtest)', () => {
  it('W+A after a forward jump steers left too, never faster than you were', () => {
    const s = createScenario();
    s.cmd.yaw = quantizeYaw(YAW_PLUS_X);
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.sprint;
    run(s, 120);
    const takeoff = horizontalSpeed(s.player.vel);
    s.cmd.buttons = Buttons.sprint | Buttons.jump;
    run(s, 1);
    s.cmd.buttons = 0;
    s.cmd.moveX = -1; // W+A: forward and to the left of the view (-Z)
    run(s, 18);
    expect(s.player.vel.z).toBeLessThan(-2.5);
    expect(s.player.vel.x).toBeGreaterThan(0);
    expect(horizontalSpeed(s.player.vel)).toBeLessThanOrEqual(takeoff + 1e-9);
  });
});

describe('air strafing', () => {
  it('steers up to the air speed, no Quake-style gain on top', () => {
    const s = createScenario();
    s.cmd.yaw = quantizeYaw(YAW_PLUS_X);
    s.cmd.moveZ = 1;
    run(s, 120);
    s.cmd.buttons = Buttons.jump;
    run(s, 1);
    s.cmd.buttons = 0;
    s.cmd.moveZ = 0;
    s.cmd.moveX = 1;
    // Re-aim every tick so pure strafe input stays perpendicular to the velocity.
    for (let i = 0; i < 200 && !s.player.onGround; i++) {
      aimAlongVelocity(s);
      run(s, 1);
    }
    expect(s.player.onGround).toBe(true);
    expect(horizontalSpeed(s.player.vel)).toBeGreaterThan(m.groundMaxSpeed + 0.5);
    expect(horizontalSpeed(s.player.vel)).toBeLessThanOrEqual(m.airMaxSpeed + 1e-9);
  });
});

describe('coyote time', () => {
  function walkOffEdge(waitTicks: number): Scenario {
    const level = flatLevel([
      {
        min: { x: -50, y: 0, z: -50 },
        max: { x: 0, y: 1, z: 50 },
        material: 'platform',
      },
    ]);
    level.spawn = { x: -2, y: 1, z: 0 };
    const s = createScenario(level);
    s.cmd.yaw = quantizeYaw(YAW_PLUS_X);
    s.cmd.moveZ = 1;
    runUntil(s, () => !s.player.onGround);
    run(s, waitTicks);
    s.cmd.buttons = Buttons.jump;
    run(s, 1);
    return s;
  }

  it('allows a jump 5 ticks after leaving the edge', () => {
    expect(walkOffEdge(5).player.vel.y).toBeGreaterThan(0);
  });

  it('refuses a jump 6 ticks after leaving the edge', () => {
    expect(walkOffEdge(6).player.vel.y).toBeLessThan(0);
  });
});

describe('jump buffer', () => {
  function dropAndPress(ticksBeforeLanding: number): Scenario {
    const config = cloneConfig(defaultConfig);
    config.movement.autoHop = false;
    const probe = createScenario(flatLevel(), config);
    placeInAir(probe, 3);
    const landing = runUntil(probe, () => probe.player.onGround);

    const s = createScenario(flatLevel(), config);
    placeInAir(s, 3);
    run(s, landing - ticksBeforeLanding - 1);
    s.cmd.buttons = Buttons.jump;
    run(s, 1);
    s.cmd.buttons = 0;
    run(s, ticksBeforeLanding + 1);
    return s;
  }

  it('honors a press 4 ticks before landing', () => {
    expect(dropAndPress(4).player.vel.y).toBeGreaterThan(0);
  });

  it('forgets a press 5 ticks before landing', () => {
    const s = dropAndPress(5);
    expect(s.player.onGround).toBe(true);
    expect(s.player.vel.y).toBe(0);
  });
});

describe('auto-hop', () => {
  function countJumps(autoHop: boolean): number {
    const config = cloneConfig(defaultConfig);
    config.movement.autoHop = autoHop;
    const s = createScenario(flatLevel(), config);
    s.cmd.buttons = Buttons.jump;
    let jumps = 0;
    let wasGround = s.player.onGround;
    run(s, 180, () => {
      if (wasGround && !s.player.onGround) jumps++;
      wasGround = s.player.onGround;
    });
    return jumps;
  }

  it('re-jumps on every landing while jump is held', () => {
    expect(countJumps(true)).toBeGreaterThanOrEqual(4);
  });

  it('jumps only once per press when disabled', () => {
    expect(countJumps(false)).toBe(1);
  });
});

describe('bunny-hop fatigue (v3 M31 playtest)', () => {
  /** Holds jump from a fast fall: per takeoff the jump speed and the horizontal speed. */
  function hops(fatigue: boolean, count: number) {
    const config = cloneConfig(defaultConfig);
    config.movement.autoHop = true; // a held jump re-jumps on every landing
    config.movement.hopFatigue = fatigue;
    const s = createScenario(flatLevel(), config);
    placeInAir(s, 0.5);
    s.player.vel.x = 12;
    s.cmd.buttons = Buttons.jump;
    s.player.prevButtons = Buttons.jump;
    const takeoffs: { up: number; speed: number }[] = [];
    let wasGround = false;
    run(s, 60 * 10, () => {
      if (wasGround && !s.player.onGround && takeoffs.length < count) {
        // The jump speed before this tick's gravity.
        const up = s.player.vel.y + m.gravity * TICK_DT;
        takeoffs.push({ up, speed: horizontalSpeed(s.player.vel) });
      }
      if (takeoffs.length >= count) s.cmd.buttons = 0;
      wasGround = s.player.onGround;
    });
    return { s, takeoffs };
  }

  it('the first three hops are full, later ones lower and slower, never below the floor', () => {
    const { takeoffs } = hops(true, 7);
    const free = hops(false, 7).takeoffs;
    for (let i = 0; i < 3; i++) expect(takeoffs[i]).toEqual(free[i]);
    const up = takeoffs.map((t) => t.up / m.jumpVelocity);
    expect(up[3]).toBeCloseTo(0.9, 9);
    expect(up[4]).toBeCloseTo(0.8, 9);
    expect(up[5]).toBeCloseTo(0.7, 9);
    expect(up[6]).toBeCloseTo(0.7, 9);
    for (let i = 3; i < 7; i++) {
      expect(takeoffs[i]?.speed).toBeLessThan(free[i]?.speed as number);
      expect(takeoffs[i]?.speed).toBeGreaterThanOrEqual(m.sprintMaxSpeed - 1e-9);
    }
  });

  it('a few seconds without hopping bring it fully back', () => {
    const { s } = hops(true, 7);
    // hops() stopped hopping and ran on: the chain is gone after 3.6 s.
    expect(s.player.hopChain).toBe(0);
  });

  it('jumps that are not chained hops cost nothing', () => {
    const config = cloneConfig(defaultConfig);
    config.movement.hopFatigue = true;
    const s = createScenario(flatLevel(), config);
    for (let i = 0; i < 6; i++) {
      s.cmd.buttons = Buttons.jump;
      run(s, 1);
      expect(s.player.vel.y + m.gravity * TICK_DT).toBeCloseTo(m.jumpVelocity, 9);
      s.cmd.buttons = 0;
      runUntil(s, () => s.player.onGround);
      run(s, 20); // a moment on the ground between jumps
    }
  });
});

describe('soft speed cap', () => {
  it('decays excess speed but never below the cap', () => {
    const s = createScenario();
    placeInAir(s, 1000);
    s.player.vel.x = 30;
    run(s, 60);
    const after1s = horizontalSpeed(s.player.vel);
    expect(after1s).toBeLessThan(30);
    expect(after1s).toBeGreaterThan(m.softCapSpeed);
    run(s, 240);
    expect(horizontalSpeed(s.player.vel)).toBeGreaterThanOrEqual(m.softCapSpeed);
  });

  it('leaves speed below the cap untouched in the air', () => {
    const s = createScenario();
    placeInAir(s, 1000);
    s.player.vel.x = 19;
    run(s, 60);
    expect(horizontalSpeed(s.player.vel)).toBe(19);
  });
});
