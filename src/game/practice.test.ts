import { describe, expect, it } from 'vitest';
import { course1 } from '../levels/course1';
import { playground } from '../levels/playground';
import { cloneConfig, defaultConfig, WeaponId } from '../sim/config';
import { createInputCmd } from '../sim/input';
import { selectWeaponBits } from '../sim/types';
import { Session } from './session';

describe('practice and parkour (v3 M29 playtest)', () => {
  it.each([playground, course1])('give only the pistol (and the knife) on $id', (level) => {
    const session = new Session(level, cloneConfig(defaultConfig));
    const cmd = createInputCmd();
    for (const w of [WeaponId.sniper, WeaponId.smg]) {
      cmd.buttons = selectWeaponBits(w);
      for (let t = 0; t < 3; t++) session.tick(cmd);
      expect(session.player.weapon).toBe(WeaponId.pistol);
    }
    cmd.buttons = selectWeaponBits(WeaponId.knife);
    for (let t = 0; t < 3; t++) session.tick(cmd);
    expect(session.player.weapon).toBe(WeaponId.knife);
  });
});
