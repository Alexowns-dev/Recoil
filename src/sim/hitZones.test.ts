import { describe, expect, it } from 'vitest';
import { defaultConfig, WeaponId } from './config';
import { hitZone, Zone } from './hitZones';
import type { Vec3 } from './types';

const body = defaultConfig.body;
const feet: Vec3 = { x: 0, y: 0, z: 0 };

/** A level shot along -Z from 10 m at height `y`, `side` m beside the body's axis. */
function level(y: number, side = 0): Zone {
  const origin = { x: side, y, z: 10 };
  return hitZone(origin, { x: 0, y: 0, z: -1 }, 10 - 0.4, feet, body.height, body);
}

describe('hit zones of a standing robot', () => {
  it('head only where the head is', () => {
    expect(level(1.7)).toBe(Zone.head);
    expect(level(1.57)).toBe(Zone.head);
    expect(level(1.7, 0.18)).toBe(Zone.head);
  });

  it('shoulders below the head and beside it are no head', () => {
    expect(level(1.5)).toBe(Zone.shoulders);
    expect(level(1.42)).toBe(Zone.shoulders);
    expect(level(1.5, 0.35)).toBe(Zone.shoulders);
    // Past the ear, inside the wide hit box.
    expect(level(1.7, 0.35)).toBe(Zone.shoulders);
  });

  it('body, then legs', () => {
    expect(level(1.3)).toBe(Zone.body);
    expect(level(0.9)).toBe(Zone.body);
    expect(level(0.8)).toBe(Zone.legs);
    expect(level(0.1)).toBe(Zone.legs);
  });

  it('a shot from above reaches the head through the top of the box', () => {
    const origin = { x: 0, y: 8, z: 6 };
    const len = Math.hypot(1.7 - 8, 6);
    const dir = { x: 0, y: (1.7 - 8) / len, z: -6 / len };
    const entry = (1.8 - 8) / dir.y; // through the top face
    expect(hitZone(origin, dir, entry, feet, body.height, body)).toBe(Zone.head);
  });

  it('a steep shot at the shoulder stays one', () => {
    const origin = { x: 0.35, y: 8, z: 0 };
    const dir = { x: 0, y: -1, z: 0 };
    expect(hitZone(origin, dir, 8 - 1.8, feet, body.height, body)).toBe(Zone.shoulders);
  });

  it('straight down on the head is the head', () => {
    const dir = { x: 0, y: -1, z: 0 };
    expect(hitZone({ x: 0, y: 8, z: 0 }, dir, 8 - 1.8, feet, body.height, body)).toBe(Zone.head);
  });
});

describe('hit zones of a crouching robot', () => {
  const crouch = body.crouchHitHeight;
  const at = (y: number): Zone =>
    hitZone({ x: 0, y, z: 10 }, { x: 0, y: 0, z: -1 }, 9.6, feet, crouch, body);

  it('move down with the body', () => {
    expect(at(crouch - 0.1)).toBe(Zone.head);
    expect(at(crouch - body.headZone - 0.05)).toBe(Zone.shoulders);
    expect(at(0.8)).toBe(Zone.body);
    expect(at(0.3)).toBe(Zone.legs);
  });
});

describe('zones in older configs', () => {
  it('keep the old rule, so recorded runs replay the same', () => {
    const old = { ...body, headZone: 0.35 } as Partial<typeof body> & typeof body;
    delete old.headRadius;
    delete old.shoulderZone;
    const zone = hitZone({ x: 0.35, y: 1.5, z: 10 }, { x: 0, y: 0, z: -1 }, 9.6, feet, 1.8, old);
    expect(zone).toBe(Zone.head);
    expect(hitZone({ x: 0, y: 0.5, z: 10 }, { x: 0, y: 0, z: -1 }, 9.6, feet, 1.8, old)).toBe(
      Zone.body,
    );
  });
});

describe('damage by zone', () => {
  const maxHp = defaultConfig.weapon.maxHp;
  const sniper = defaultConfig.guns[WeaponId.sniper]!;

  it('the sniper kills with the head only; shoulders leave a body almost dead', () => {
    expect(sniper.headDamage).toBeGreaterThanOrEqual(maxHp);
    expect(sniper.shoulderDamage!).toBeLessThan(maxHp);
    expect(sniper.shoulderDamage!).toBeGreaterThanOrEqual(maxHp * 0.85);
  });

  it('every gun does less further down', () => {
    for (const g of defaultConfig.guns) {
      expect(g.headDamage).toBeGreaterThan(g.shoulderDamage!);
      expect(g.shoulderDamage!).toBeGreaterThanOrEqual(g.damage);
      expect(g.damage).toBeGreaterThanOrEqual(g.legDamage!);
    }
  });
});
