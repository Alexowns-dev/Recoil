import { describe, expect, it } from 'vitest';
import {
  SKIN,
  findGround,
  groundHit,
  moveAndSlide,
  type BodyExtents,
  type MoveResult,
} from './collision';
import { TICK_DT } from './config';
import type { Box, Vec3 } from './types';
import { vec3 } from './vec';

const body: BodyExtents = { halfWidth: 0.4, height: 1.8 };

function box(min: [number, number, number], max: [number, number, number]): Box {
  return {
    min: { x: min[0], y: min[1], z: min[2] },
    max: { x: max[0], y: max[1], z: max[2] },
    material: 'wall',
  };
}

function simulate(pos: Vec3, vel: Vec3, boxes: Box[], ticks: number): MoveResult {
  const out: MoveResult = { hitFloor: false, hitCeiling: false, hitWall: false };
  const any: MoveResult = { hitFloor: false, hitCeiling: false, hitWall: false };
  const d = vec3();
  for (let i = 0; i < ticks; i++) {
    d.x = vel.x * TICK_DT;
    d.y = vel.y * TICK_DT;
    d.z = vel.z * TICK_DT;
    moveAndSlide(pos, vel, d, boxes, body, out);
    any.hitFloor ||= out.hitFloor;
    any.hitCeiling ||= out.hitCeiling;
    any.hitWall ||= out.hitWall;
  }
  return any;
}

describe('moveAndSlide', () => {
  it('does not tunnel through a 0.2 m wall at 60 m/s', () => {
    const wall = box([-10, -10, -5.1], [10, 10, -4.9]);
    const pos = vec3(0, 0, 0);
    const vel = vec3(0, 0, -60);
    const hit = simulate(pos, vel, [wall], 60);
    expect(hit.hitWall).toBe(true);
    expect(pos.z).toBeCloseTo(-4.9 + body.halfWidth + SKIN, 9);
    expect(vel.z).toBe(0);
  });

  it('keeps the tangential velocity on an oblique impact', () => {
    const wall = box([5, -10, -50], [6, 10, 50]);
    const pos = vec3(0, 0, 0);
    const vel = vec3(10, 0, -10);
    simulate(pos, vel, [wall], 60);
    expect(vel.x).toBe(0);
    expect(vel.z).toBe(-10);
    expect(pos.x).toBeCloseTo(5 - body.halfWidth - SKIN, 9);
    // Started sliding after ~0.46 s, so total travel along z is the full 10 m.
    expect(pos.z).toBeCloseTo(-10, 6);
  });

  it('lands on a floor and stops vertical motion', () => {
    const floor = box([-10, -1, -10], [10, 0, 10]);
    const pos = vec3(0, 2, 0);
    const vel = vec3(0, -10, 0);
    const hit = simulate(pos, vel, [floor], 30);
    expect(hit.hitFloor).toBe(true);
    expect(vel.y).toBe(0);
    expect(pos.y).toBeCloseTo(SKIN, 12);
  });

  it('stops upward motion at a ceiling', () => {
    const ceiling = box([-10, 3, -10], [10, 4, 10]);
    const pos = vec3(0, 0, 0);
    const vel = vec3(0, 10, 0);
    const hit = simulate(pos, vel, [ceiling], 30);
    expect(hit.hitCeiling).toBe(true);
    expect(vel.y).toBe(0);
    expect(pos.y + body.height).toBeCloseTo(3 - SKIN, 9);
  });

  it('stops in a corner without penetrating either wall', () => {
    const wallX = box([2, -10, -10], [3, 10, 10]);
    const wallZ = box([-10, -10, -3], [10, 10, -2]);
    const pos = vec3(0, 0, 0);
    const vel = vec3(20, 0, -20);
    simulate(pos, vel, [wallX, wallZ], 60);
    expect(pos.x).toBeCloseTo(2 - body.halfWidth - SKIN, 9);
    expect(pos.z).toBeCloseTo(-2 + body.halfWidth + SKIN, 9);
    expect(vel.x).toBe(0);
    expect(vel.z).toBe(0);
  });

  it('slides along a floor without catching on a flush neighbor box', () => {
    const a = box([-10, -1, -1], [0, 0, 1]);
    const b = box([0, -1, -1], [10, 0, 1]);
    const pos = vec3(-5, SKIN, 0);
    const vel = vec3(10, 0, 0);
    simulate(pos, vel, [a, b], 60);
    expect(pos.x).toBeCloseTo(5, 9);
    expect(vel.x).toBe(10);
  });
});

describe('findGround', () => {
  const platform = box([-1, 0, -1], [1, 1, 1]);

  it('finds the box top under the feet', () => {
    expect(findGround(vec3(0.5, 1 + SKIN, 0), [platform], body)).toBe(true);
    expect(groundHit.top).toBe(1);
  });

  it('counts a partial overlap at the edge as standing', () => {
    expect(findGround(vec3(1.3, 1 + SKIN, 0), [platform], body)).toBe(true);
  });

  it('returns false once the body is fully past the edge or too high', () => {
    expect(findGround(vec3(1.41, 1 + SKIN, 0), [platform], body)).toBe(false);
    expect(findGround(vec3(0, 1.05, 0), [platform], body)).toBe(false);
  });
});
