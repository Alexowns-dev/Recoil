import { describe, expect, it } from 'vitest';
import type { BodyExtents } from './collision';
import { raycastEntity, raycastLevel, rayHit } from './raycast';
import type { Box } from './types';
import { vec3 } from './vec';

const wall: Box = { min: { x: -5, y: 0, z: -10.5 }, max: { x: 5, y: 5, z: -10 }, material: 'wall' };
const body: BodyExtents = { halfWidth: 0.4, height: 1.8 };

describe('raycast', () => {
  it('hits the nearest level face with its outward normal', () => {
    const near: Box = { min: { x: -1, y: 0, z: -6 }, max: { x: 1, y: 3, z: -5 }, material: 'wall' };
    expect(raycastLevel(vec3(0, 1, 0), vec3(0, 0, -1), [wall, near], 150)).toBe(true);
    expect(rayHit.t).toBeCloseTo(5, 12);
    expect([rayHit.nx, rayHit.ny, rayHit.nz]).toEqual([0, 0, 1]);
    expect(rayHit.entity).toBe(-1);
  });

  it('respects the range', () => {
    expect(raycastLevel(vec3(0, 1, 0), vec3(0, 0, -1), [wall], 9.99)).toBe(false);
    expect(raycastLevel(vec3(0, 1, 0), vec3(0, 0, -1), [wall], 10)).toBe(true);
  });

  it('picks an entity in front of the wall', () => {
    const o = vec3(0, 1, 0);
    const d = vec3(0, 0, -1);
    raycastLevel(o, d, [wall], 150);
    expect(raycastEntity(o, d, vec3(0, 0, -4), body, 3)).toBe(true);
    expect(rayHit.entity).toBe(3);
    expect(rayHit.t).toBeCloseTo(3.6, 12);
  });

  it('lets the wall cover an entity behind it', () => {
    const o = vec3(0, 1, 0);
    const d = vec3(0, 0, -1);
    raycastLevel(o, d, [wall], 150);
    expect(raycastEntity(o, d, vec3(0, 0, -12), body, 3)).toBe(false);
    expect(rayHit.entity).toBe(-1);
  });

  it('misses a crouched entity above its lowered top', () => {
    const o = vec3(0, 1.5, 0);
    const d = vec3(0, 0, -1);
    raycastLevel(o, d, [], 150);
    expect(raycastEntity(o, d, vec3(0, 0, -4), { halfWidth: 0.4, height: 1.0 }, 1)).toBe(false);
    expect(raycastEntity(o, d, vec3(0, 0, -4), body, 1)).toBe(true);
  });
});
