import { describe, expect, it } from 'vitest';
import { defaultConfig, secondsToTicks } from './config';
import { quantizeYaw } from './input';
import { createScenario, flatLevel, placeInAir, run, runUntil, type Scenario } from './scenario';
import { Buttons, type Box } from './types';
import { horizontalSpeed } from './vec';

const m = defaultConfig.movement;
const YAW_PLUS_X = -Math.PI / 2;
const SLIDE_TICKS = secondsToTicks(m.slideDuration);
const COOLDOWN_TICKS = secondsToTicks(m.slideCooldown);

/** Low ceiling: underside at 1.2 m, spanning x 5..10. */
const bar: Box = { min: { x: 5, y: 1.2, z: -5 }, max: { x: 10, y: 2, z: 5 }, material: 'platform' };

function onGroundAt(speed: number, level = flatLevel()): Scenario {
  const s = createScenario(level);
  s.cmd.yaw = quantizeYaw(YAW_PLUS_X);
  s.player.vel.x = speed;
  return s;
}

describe('crouch', () => {
  it('limits ground speed to crouchMaxSpeed', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.crouch;
    run(s, 120);
    expect(s.player.crouched).toBe(true);
    expect(s.player.slideTicks).toBe(0);
    expect(horizontalSpeed(s.player.vel)).toBeCloseTo(m.crouchMaxSpeed, 9);
  });

  it('fits under a 1.2 m ceiling only when crouched', () => {
    const standing = onGroundAt(0, flatLevel([bar]));
    standing.cmd.moveZ = 1;
    run(standing, 120);
    expect(standing.player.pos.x).toBeLessThan(5 - 0.39);

    const crouched = onGroundAt(0, flatLevel([bar]));
    crouched.cmd.moveZ = 1;
    crouched.cmd.buttons = Buttons.crouch;
    run(crouched, 120);
    expect(crouched.player.pos.x).toBeGreaterThan(5);
  });

  it('stays crouched under a ceiling and stands up once clear', () => {
    const s = onGroundAt(0, flatLevel([bar]));
    s.player.pos.x = 7;
    s.cmd.buttons = Buttons.crouch;
    run(s, 2);
    s.cmd.buttons = 0;
    run(s, 10);
    expect(s.player.crouched).toBe(true);
    s.cmd.moveZ = 1; // walk out (+X)
    runUntil(s, () => !s.player.crouched, 300);
    expect(s.player.crouched).toBe(false);
    expect(s.player.pos.x).toBeGreaterThanOrEqual(10 + 0.4);
  });
});

describe('slide', () => {
  it('needs at least slideMinSpeed', () => {
    const slow = onGroundAt(m.slideMinSpeed - 0.01);
    slow.cmd.buttons = Buttons.crouch;
    run(slow, 1);
    expect(slow.player.slideTicks).toBe(0);

    const fast = onGroundAt(m.slideMinSpeed);
    fast.cmd.buttons = Buttons.crouch;
    run(fast, 1);
    expect(fast.player.slideTicks).toBeGreaterThan(0);
  });

  it('lasts at most slideDuration, then turns into a crouch', () => {
    const s = onGroundAt(20);
    s.cmd.buttons = Buttons.crouch;
    run(s, 1); // slide starts in this tick
    expect(s.player.slideTicks).toBeGreaterThan(0);
    const ticks = 1 + runUntil(s, () => s.player.slideTicks === 0, 300);
    expect(ticks).toBe(SLIDE_TICKS);
    expect(s.player.crouched).toBe(true);
    expect(horizontalSpeed(s.player.vel)).toBeGreaterThan(m.slideMinSpeed);
  });

  it('gives a push at the start, then the low slide friction and no more speed', () => {
    const s = onGroundAt(10);
    s.cmd.buttons = Buttons.crouch;
    s.cmd.moveZ = 1; // input must not add speed
    run(s, 1); // slide starts: +slideBoost, minus one tick of slide friction
    expect(horizontalSpeed(s.player.vel)).toBeGreaterThan(10 + m.slideBoost - 0.2);
    let last = horizontalSpeed(s.player.vel);
    run(s, 29, () => {
      const v = horizontalSpeed(s.player.vel);
      expect(v).toBeLessThanOrEqual(last);
      last = v;
    });
    // 0.5 s at friction 0.6 keeps ~74 % of the speed; normal friction would keep ~5 %.
    expect(horizontalSpeed(s.player.vel)).toBeGreaterThan(8);
  });

  it('bends toward the move keys at slideSteerRate without gaining speed (M11)', () => {
    const straight = onGroundAt(10);
    const steered = onGroundAt(10);
    for (const s of [straight, steered]) {
      s.cmd.buttons = Buttons.crouch;
      run(s, 1);
    }
    steered.cmd.yaw = quantizeYaw(YAW_PLUS_X + Math.PI / 4); // look 45 deg to the side
    steered.cmd.moveZ = 1; // and push forward (toward the view)
    run(straight, 20);
    run(steered, 20);
    const turned = Math.abs(Math.atan2(steered.player.vel.z, steered.player.vel.x));
    // 20 ticks at 90 deg/s = 30 deg (the view is 45 deg away, so no overshoot).
    expect(turned).toBeCloseTo((30 * Math.PI) / 180, 2);
    expect(horizontalSpeed(steered.player.vel)).toBeCloseTo(
      horizontalSpeed(straight.player.vel),
      9,
    );
  });

  it('slides straight while only looking around, and never turns back', () => {
    for (const [yaw, moveZ] of [
      [YAW_PLUS_X + Math.PI / 2, 0], // looking sideways (aiming), no keys
      [YAW_PLUS_X + Math.PI, 1], // pushing backwards along -X
    ] as const) {
      const s = onGroundAt(10);
      s.cmd.buttons = Buttons.crouch;
      run(s, 1);
      s.cmd.yaw = quantizeYaw(yaw);
      s.cmd.moveZ = moveZ;
      run(s, 20);
      expect(s.player.vel.z).toBeCloseTo(0, 9);
      expect(s.player.vel.x).toBeGreaterThan(0);
    }
  });

  it(`waits ${COOLDOWN_TICKS} ticks before the next slide`, () => {
    function slideAgainAfter(gap: number): boolean {
      const s = onGroundAt(10);
      s.cmd.buttons = Buttons.crouch;
      run(s, 5);
      s.cmd.buttons = 0; // release: slide ends, cooldown starts
      const keepSpeed = (): void => {
        s.player.vel.x = 10;
      };
      run(s, 1, keepSpeed);
      run(s, gap - 1, keepSpeed);
      s.cmd.buttons = Buttons.crouch;
      run(s, 1, keepSpeed);
      return s.player.slideTicks > 0;
    }
    expect(slideAgainAfter(COOLDOWN_TICKS - 1)).toBe(false);
    expect(slideAgainAfter(COOLDOWN_TICKS)).toBe(true);
  });

  it('keeps its speed when jumping out of it', () => {
    const s = onGroundAt(12);
    s.cmd.buttons = Buttons.crouch;
    run(s, 10);
    const before = horizontalSpeed(s.player.vel);
    s.cmd.buttons = Buttons.crouch | Buttons.jump;
    run(s, 1);
    expect(s.player.onGround).toBe(false);
    expect(s.player.slideTicks).toBe(0);
    expect(horizontalSpeed(s.player.vel)).toBe(before);
  });

  it('ends when sliding off an edge', () => {
    const ledge: Box = {
      min: { x: -50, y: 0, z: -50 },
      max: { x: 2, y: 3, z: 50 },
      material: 'wall',
    };
    const level = flatLevel([ledge]);
    level.spawn = { x: 0, y: 3, z: 0 };
    const s = onGroundAt(10, level);
    s.cmd.buttons = Buttons.crouch;
    run(s, 2);
    expect(s.player.slideTicks).toBeGreaterThan(0);
    runUntil(s, () => !s.player.onGround);
    run(s, 1);
    expect(s.player.slideTicks).toBe(0);
  });

  it('does not start in the air', () => {
    const s = onGroundAt(10);
    placeInAir(s, 5);
    s.cmd.buttons = Buttons.crouch;
    run(s, 5);
    expect(s.player.crouched).toBe(true);
    expect(s.player.slideTicks).toBe(0);
  });
});
