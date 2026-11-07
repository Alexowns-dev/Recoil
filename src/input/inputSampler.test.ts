import { describe, expect, it } from 'vitest';
import { InputSampler } from './inputSampler';
import type { Keyboard } from './keyboard';
import type { MouseLook } from './mouseLook';
import { WeaponId } from '../sim/config';
import { Buttons } from '../sim/types';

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
