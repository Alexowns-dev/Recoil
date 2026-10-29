import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, TICK_DT } from './config';
import { createScenario, flatLevel, placeInAir, run, runUntil, type Scenario } from './scenario';
import { Buttons, type Box } from './types';

const m = defaultConfig.movement;
const MAX_CHARGES = defaultConfig.weapon.maxCharges;
const HALF = defaultConfig.body.width / 2;

/** Wall whose -X face sits at x = 1. */
const wallA: Box = { min: { x: 1, y: 0, z: -20 }, max: { x: 1.5, y: 10, z: 20 }, material: 'wall' };
/** Wall whose +X face sits at x = -1.5 (opposite side). */
const wallB: Box = {
  min: { x: -2, y: 0, z: -20 },
  max: { x: -1.5, y: 10, z: 20 },
  material: 'wall',
};

/** Player in the air with its right side `gap` meters from wall A. */
function nextToWall(gap: number): Scenario {
  const s = createScenario(flatLevel([wallA, wallB]));
  placeInAir(s, 3);
  s.player.pos.x = 1 - HALF - gap;
  return s;
}

/** A fresh press: jump was up in the previous tick, down in this one. */
function pressJump(s: Scenario): void {
  s.player.prevButtons = 0;
  s.cmd.buttons = Buttons.jump;
  run(s, 1);
  s.cmd.buttons = 0;
}

describe('wall-kick', () => {
  it('pushes away from the wall and up, keeping speed along the wall', () => {
    const s = nextToWall(0.1);
    s.player.vel.x = 3; // into the wall
    s.player.vel.z = 7; // along the wall
    s.player.vel.y = -2;
    pressJump(s);
    expect(s.player.vel.x).toBe(-m.wallKickImpulse);
    expect(s.player.vel.z).toBe(7);
    expect(s.player.vel.y).toBeCloseTo(m.wallKickMinUpSpeed - m.gravity * TICK_DT, 9);
  });

  it('keeps a higher upward speed instead of lowering it', () => {
    const s = nextToWall(0.1);
    s.player.vel.y = 8;
    pressJump(s);
    expect(s.player.vel.y).toBeCloseTo(8 - m.gravity * TICK_DT, 9);
  });

  it('works up to wallKickRange and not beyond', () => {
    const inRange = nextToWall(m.wallKickRange - 0.001);
    pressJump(inRange);
    expect(inRange.player.vel.x).toBe(-m.wallKickImpulse);

    const tooFar = nextToWall(m.wallKickRange + 0.01);
    pressJump(tooFar);
    expect(tooFar.player.vel.x).toBe(0);
  });

  it('only works in the air', () => {
    const s = createScenario(flatLevel([wallA]));
    s.player.pos.x = 1 - HALF - 0.1;
    pressJump(s);
    expect(s.player.vel.x).toBe(0); // plain jump, no push
    expect(s.player.vel.y).toBeCloseTo(m.jumpVelocity - m.gravity * TICK_DT, 9);
    expect(s.player.lastWallFace).toBe(-1);
  });

  it('refuses the same face twice in a row, until a different wall or landing', () => {
    const s = nextToWall(0.1);
    pressJump(s);
    const face = s.player.lastWallFace;
    expect(face).toBeGreaterThanOrEqual(0);

    // Back against the same wall: no second kick.
    s.player.pos.x = 1 - HALF - 0.1;
    s.player.vel.x = 0;
    pressJump(s);
    expect(s.player.vel.x).toBe(0);

    // A different wall is fine, and it unlocks wall A again.
    s.player.pos.x = -1.5 + HALF + 0.1;
    pressJump(s);
    expect(s.player.vel.x).toBe(m.wallKickImpulse);
    s.player.pos.x = 1 - HALF - 0.1;
    s.player.vel.x = 0;
    pressJump(s);
    expect(s.player.vel.x).toBe(-m.wallKickImpulse);
  });

  it('allows the same face again after landing', () => {
    const s = nextToWall(0.1);
    pressJump(s);
    s.player.vel.x = 0;
    s.player.pos.x = 1 - HALF - 0.1;
    run(s, 120); // fall and land
    expect(s.player.onGround).toBe(true);
    expect(s.player.lastWallFace).toBe(-1);
    placeInAir(s, 3);
    pressJump(s);
    expect(s.player.vel.x).toBe(-m.wallKickImpulse);
  });

  it('kicks with a held jump key once the rise has slowed (M14: easier)', () => {
    const s = nextToWall(0.1);
    s.player.prevButtons = Buttons.jump;
    s.cmd.buttons = Buttons.jump;
    run(s, 1);
    expect(s.player.vel.x).toBeLessThan(0); // pushed away from wall A
  });

  it('does not kick with a held key right after a jump (still rising fast)', () => {
    const s = nextToWall(0.1);
    s.player.prevButtons = Buttons.jump;
    s.player.vel.y = m.jumpVelocity;
    s.cmd.buttons = Buttons.jump;
    run(s, 1);
    expect(s.player.vel.x).toBe(0);
  });

  it('is not triggered by a held key when wallKickOnHold is off (pre-M14 rule)', () => {
    const config = cloneConfig(defaultConfig);
    config.movement.wallKickOnHold = false;
    const s = createScenario(flatLevel([wallA, wallB]), config);
    placeInAir(s, 3);
    s.player.pos.x = 1 - HALF - 0.1;
    s.player.prevButtons = Buttons.jump;
    s.cmd.buttons = Buttons.jump;
    run(s, 5);
    expect(s.player.vel.x).toBe(0);
  });

  it('gives +1 charge, capped at maxCharges', () => {
    const s = nextToWall(0.1);
    s.player.charges = 0;
    pressJump(s);
    expect(s.player.charges).toBe(1);

    const full = nextToWall(0.1);
    full.player.charges = MAX_CHARGES;
    pressJump(full);
    expect(full.player.charges).toBe(MAX_CHARGES);
  });

  it('refills charges on landing', () => {
    const s = createScenario();
    s.player.charges = 0;
    run(s, 1);
    expect(s.player.charges).toBe(MAX_CHARGES);
  });

  it('lets a coyote jump win over a wall-kick', () => {
    const ledge: Box = {
      min: { x: -50, y: 0, z: -50 },
      max: { x: 0, y: 3, z: 50 },
      material: 'wall',
    };
    const wall: Box = {
      min: { x: 1, y: 0, z: -50 },
      max: { x: 1.5, y: 10, z: 50 },
      material: 'wall',
    };
    const level = flatLevel([ledge, wall]);
    level.spawn = { x: 0, y: 3, z: 0 };
    const s = createScenario(level);
    // Start at the very edge, drifting toward the wall, so the next tick leaves the ledge.
    s.player.pos.x = HALF - 0.01;
    s.player.vel.x = 2;
    runUntil(s, () => !s.player.onGround, 30);
    expect(s.player.onGround).toBe(false);
    pressJump(s);
    expect(s.player.lastWallFace).toBe(-1);
    expect(s.player.vel.y).toBeCloseTo(m.jumpVelocity - m.gravity * TICK_DT, 9);
  });
});
