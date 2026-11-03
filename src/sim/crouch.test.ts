import { describe, expect, it } from 'vitest';
import { defaultConfig, secondsToTicks } from './config';
import { quantizeYaw } from './input';
import { createScenario, flatLevel, placeInAir, run, runUntil, type Scenario } from './scenario';
import { Buttons, type Box } from './types';
import { horizontalSpeed } from './vec';

const m = defaultConfig.movement;
const YAW_PLUS_X = -Math.PI / 2;
const SLIDE_TICKS = secondsToTicks(m.slideDuration);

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

describe('slide (v3 M29, like Neon)', () => {
  /** On the ground at `speed` along +X, sprint held, then crouch pressed. */
  function slideFrom(speed: number, moveX = 0, moveZ = 0, charges = false): Scenario {
    const s = onGroundAt(speed);
    // Fights count charges; practice has endless slides.
    s.world.config.movement.infiniteSlides = !charges;
    s.cmd.moveX = moveX;
    s.cmd.moveZ = moveZ;
    s.cmd.buttons = Buttons.sprint;
    run(s, 1, () => (s.player.vel.x = speed));
    s.cmd.buttons = Buttons.sprint | Buttons.crouch;
    run(s, 1);
    return s;
  }

  it('needs a move key and slideMinSpeed, no sprint (v3 M30); standing it is a crouch', () => {
    // From a standstill one tick of walking stays below slideMinSpeed: a crouch.
    const start = onGroundAt(0);
    start.cmd.moveZ = 1;
    start.cmd.buttons = Buttons.crouch;
    run(start, 1);
    expect(start.player.slideTicks).toBe(0);
    expect(slideFrom(m.slideMinSpeed + 0.5, 0, 1).player.slideTicks).toBeGreaterThan(0);
    const walk = onGroundAt(m.groundMaxSpeed);
    walk.cmd.moveZ = -1; // walking backwards: the slide goes back
    walk.cmd.buttons = Buttons.crouch;
    run(walk, 1);
    expect(walk.player.slideTicks).toBeGreaterThan(0);
    expect(walk.player.vel.x).toBeLessThan(-m.slideSpeed + 0.01);
    const stand = onGroundAt(0);
    stand.cmd.buttons = Buttons.crouch;
    run(stand, 1);
    expect(stand.player.slideTicks).toBe(0);
    expect(stand.player.crouched).toBe(true);
  });

  it('keeps its momentum when entered faster than the burst (v3 M30)', () => {
    const s = slideFrom(16, 0, 1);
    expect(s.player.slideTicks).toBeGreaterThan(SLIDE_TICKS);
    let last = horizontalSpeed(s.player.vel);
    expect(last).toBeGreaterThan(15);
    // Still going after the burst's whole time (far above its 4.5 m/s end), never faster.
    for (let i = 0; i < SLIDE_TICKS; i++) {
      run(s, 1);
      const v = horizontalSpeed(s.player.vel);
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      last = v;
    }
    expect(s.player.slideTicks).toBeGreaterThan(0);
    expect(last).toBeGreaterThan(2 * m.slideEndSpeed);
    const ticks = runUntil(s, () => s.player.slideTicks === 0, 300);
    expect(ticks).toBeLessThanOrEqual(secondsToTicks(m.slideMomentumTime));
    expect(s.player.vel.z).toBeCloseTo(0, 9);
  });

  it('costs no charge in practice', () => {
    const s = slideFrom(7, 0, 1);
    expect(s.player.slideCharges).toBe(m.slideCharges);
  });

  it('bursts to slideSpeed, holds it, eases to slideEndSpeed by slideDuration', () => {
    const s = slideFrom(7, 0, 1);
    expect(horizontalSpeed(s.player.vel)).toBeCloseTo(m.slideSpeed, 6);
    run(s, secondsToTicks(m.slideHold) - 2);
    expect(horizontalSpeed(s.player.vel)).toBeCloseTo(m.slideSpeed, 6);
    let last = horizontalSpeed(s.player.vel);
    const ticks =
      1 +
      runUntil(
        s,
        () => {
          const v = horizontalSpeed(s.player.vel);
          expect(v).toBeLessThanOrEqual(last + 1e-9);
          last = v;
          return s.player.slideTicks === 0;
        },
        300,
      );
    expect(ticks).toBeLessThanOrEqual(SLIDE_TICKS);
    expect(s.player.crouched).toBe(true);
  });

  it('goes where the move keys point (left with A), not where the body ran', () => {
    // Running +X, looking +X, A held: the slide goes to the left of the view (-Z).
    const s = slideFrom(7, -1, 0);
    expect(s.player.vel.z).toBeLessThan(-m.slideSpeed + 0.01);
    expect(Math.abs(s.player.vel.x)).toBeLessThan(0.01);
  });

  it('runs its course after crouch is released, and keeps straight', () => {
    const s = slideFrom(7, 0, 1);
    s.cmd.buttons = 0;
    s.cmd.yaw = quantizeYaw(YAW_PLUS_X + Math.PI / 2);
    run(s, 10);
    expect(s.player.slideTicks).toBeGreaterThan(0);
    expect(s.player.vel.z).toBeCloseTo(0, 9);
  });

  it('has slideCharges in fights, each back after slideRecharge', () => {
    const s = slideFrom(7, 0, 1, true);
    expect(s.player.slideCharges).toBe(m.slideCharges - 1);
    const keep = (): void => {
      s.player.vel.x = 7;
    };
    const again = (): boolean => {
      s.cmd.buttons = Buttons.sprint;
      run(s, secondsToTicks(m.slideDuration + m.slideCooldown) + 2, keep);
      s.cmd.buttons = Buttons.sprint | Buttons.crouch;
      run(s, 1);
      return s.player.slideTicks > 0;
    };
    expect(again()).toBe(true);
    expect(s.player.slideCharges).toBe(0);
    expect(again()).toBe(false);
    s.cmd.buttons = Buttons.sprint;
    run(s, secondsToTicks(m.slideRecharge), keep);
    expect(s.player.slideCharges).toBeGreaterThanOrEqual(1);
  });

  it('keeps its speed when jumping out of it', () => {
    const s = slideFrom(7, 0, 1);
    run(s, 5);
    const before = horizontalSpeed(s.player.vel);
    s.cmd.buttons = Buttons.sprint | Buttons.crouch | Buttons.jump;
    run(s, 1);
    expect(s.player.onGround).toBe(false);
    expect(horizontalSpeed(s.player.vel)).toBeGreaterThan(before - 0.5);
    run(s, 1);
    expect(s.player.slideTicks).toBe(0);
  });

  it('starts on landing with crouch held at speed (slide out of a jump)', () => {
    const s = onGroundAt(9);
    placeInAir(s, 1);
    s.player.vel.x = 9;
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.crouch;
    runUntil(s, () => s.player.onGround, 200);
    run(s, 1);
    expect(s.player.slideTicks).toBeGreaterThan(0);
  });

  it('does not start in the air', () => {
    const s = onGroundAt(10);
    placeInAir(s, 5);
    s.cmd.buttons = Buttons.sprint | Buttons.crouch;
    run(s, 5);
    expect(s.player.crouched).toBe(true);
    expect(s.player.slideTicks).toBe(0);
  });
});

describe('landing (v3 M29)', () => {
  it('keeps the run going right after a landing instead of braking hard', () => {
    const s = onGroundAt(9);
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.sprint;
    placeInAir(s, 2);
    s.player.vel.x = 9;
    runUntil(s, () => s.player.onGround, 200);
    const landed = horizontalSpeed(s.player.vel);
    run(s, 6);
    // Normal friction 9 takes ~3.9 m/s in 6 ticks at this speed; the soft landing a third.
    expect(landed - horizontalSpeed(s.player.vel)).toBeLessThan(2);
  });
});
