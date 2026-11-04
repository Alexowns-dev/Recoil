import { describe, expect, it } from 'vitest';
import type { Box, Vec3 } from '../sim/types';
import { DeathCamera, floorBelow } from './deathCamera';

const box = (minX: number, maxY: number, maxX: number, h = 1): Box => ({
  min: { x: minX, y: maxY - h, z: -20 },
  max: { x: maxX, y: maxY, z: 20 },
  material: 'floor',
});
const FLOOR: Box[] = [box(-20, 0, 20)];
const still: Vec3 = { x: 0, y: 0, z: 0 };

function die(
  boxes: Box[],
  feet: Vec3,
  eye: number,
  vel: Vec3 = still,
  pitch = 0,
  seconds = 3,
): DeathCamera {
  const cam = new DeathCamera(() => boxes);
  cam.update(1 / 60, true, feet, vel, eye, 0, pitch);
  for (let t = 0; t < seconds * 60; t++) cam.update(1 / 60, false, feet, vel, eye, 0, pitch);
  return cam;
}

describe('death camera (v3 M31 playtest)', () => {
  it('rests just above the real ground from any eye height, never under it', () => {
    for (const eye of [1.6, 0.8, 0.3]) {
      const cam = die(FLOOR, { x: 0, y: 0, z: 0 }, eye);
      expect(cam.y).toBeGreaterThan(0.1);
      expect(cam.y).toBeLessThanOrEqual(Math.max(eye, 0.34) + 1e-9);
    }
  });

  it('never dips below the ground on the way down', () => {
    const cam = new DeathCamera(() => FLOOR);
    for (let t = 0; t < 200; t++) {
      cam.update(1 / 60, false, { x: 0, y: 0, z: 0 }, still, 0.8, 0, 0);
      expect(cam.y).toBeGreaterThan(0.1);
    }
  });

  it('dying in the air it falls to the ground below, in a bounded time', () => {
    const cam = die(FLOOR, { x: 0, y: 40, z: 0 }, 1.6, still, 0, 1.31);
    expect(cam.y).toBeCloseTo(0.34, 5);
  });

  it('over the void it stays put: no endless fall', () => {
    const cam = die([], { x: 0, y: -20, z: 0 }, 1.6);
    expect(cam.overVoid).toBe(true);
    expect(cam.y).toBeCloseTo(-18.4, 5);
  });

  it('keeps the view from the moment of death and limits how far it looks down', () => {
    const cam = die(FLOOR, { x: 0, y: 0, z: 0 }, 1.6, still, -1.4);
    expect(cam.pitch).toBeGreaterThanOrEqual(-0.5);
    expect(Math.abs(cam.roll)).toBeGreaterThan(0.3);
    expect(Math.abs(cam.roll)).toBeLessThan(0.5);
  });

  it('a running death skids a little and stops short of a wall', () => {
    const open = die(FLOOR, { x: 0, y: 0, z: 0 }, 1.6, { x: 7, y: 0, z: 0 });
    expect(open.x).toBeGreaterThan(0.5);
    expect(open.x).toBeLessThan(1.2);
    const wall: Box = {
      min: { x: 0.6, y: 0, z: -20 },
      max: { x: 1, y: 5, z: 20 },
      material: 'wall',
    };
    const blocked = die([...FLOOR, wall], { x: 0, y: 0, z: 0 }, 1.6, { x: 7, y: 0, z: 0 });
    expect(blocked.x).toBeLessThan(0.21);
  });

  it('alternates the side, and is gone when alive', () => {
    const boxes = () => FLOOR;
    const cam = new DeathCamera(boxes);
    const feet = { x: 0, y: 0, z: 0 };
    for (let t = 0; t < 60; t++) cam.update(1 / 60, false, feet, still, 1.6, 0, 0);
    const first = Math.sign(cam.roll);
    cam.update(1 / 60, true, feet, still, 1.6, 0, 0);
    expect(cam.active).toBe(false);
    for (let t = 0; t < 60; t++) cam.update(1 / 60, false, feet, still, 1.6, 0, 0);
    expect(Math.sign(cam.roll)).toBe(-first);
  });

  it('floorBelow finds the first top below, or nothing', () => {
    expect(floorBelow(FLOOR, 0, 5, 0)).toBeCloseTo(0, 6);
    expect(floorBelow(FLOOR, 30, 5, 0)).toBeNull();
  });
});
