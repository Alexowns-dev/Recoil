import { describe, expect, it } from 'vitest';
import { InputSampler, wheelSlot } from './inputSampler';
import type { Keyboard } from './keyboard';
import type { MouseLook } from './mouseLook';
import { WeaponId } from '../sim/config';
import { Buttons } from '../sim/types';

describe('mouse wheel', () => {
  const UP = -100;
  const DOWN = 100;

  it('goes up to the lower slot and down to the higher one, and wraps', () => {
    expect(wheelSlot(1, UP, null)).toBe(0);
    expect(wheelSlot(1, DOWN, null)).toBe(2);
    expect(wheelSlot(0, UP, null)).toBe(3);
    expect(wheelSlot(3, DOWN, null)).toBe(0);
  });

  it('keeps the direction when only some slots can be chosen', () => {
    const slots = [WeaponId.knife, WeaponId.pistol, WeaponId.smg];
    const sorted = [...slots].sort((a, b) => a - b);
    expect(wheelSlot(sorted[1]!, UP, slots)).toBe(sorted[0]);
    expect(wheelSlot(sorted[1]!, DOWN, slots)).toBe(sorted[2]);
    expect(wheelSlot(sorted[0]!, UP, slots)).toBe(sorted[2]);
    expect(wheelSlot(sorted[2]!, DOWN, slots)).toBe(sorted[0]);
  });
});

describe('right mouse input', () => {
  it.each([WeaponId.knife, WeaponId.pistol])(
    'samples a quick tap once for knife slot %i',
    (weapon) => {
      const target = new EventTarget();
      const keys = { isDown: () => false, consumePress: () => false } as unknown as Keyboard;
      const look = { enabled: true, yaw: 0, pitch: 0 } as MouseLook;
      const sampler = new InputSampler(keys, look, target as unknown as Document);
      sampler.select(weapon);
      target.dispatchEvent(Object.assign(new Event('mousedown'), { button: 2 }));
      target.dispatchEvent(Object.assign(new Event('mouseup'), { button: 2 }));
      expect(sampler.sample().buttons & Buttons.aim).toBe(
        weapon === WeaponId.knife ? Buttons.aim : 0,
      );
      expect(sampler.sample().buttons & Buttons.aim).toBe(0);
    },
  );
});
