import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../sim/config';
import { importConfig, serializeConfig } from './configIO';

describe('config import/export', () => {
  it('round-trips the movement config', () => {
    const source = cloneConfig(defaultConfig);
    source.movement.friction = 3.25;
    source.movement.autoHop = false;
    source.weapon.recoilImpulse = 11;
    const target = cloneConfig(defaultConfig);
    expect(importConfig(target, serializeConfig(source))).toEqual([]);
    expect(target.movement).toEqual(source.movement);
    expect(target.weapon).toEqual(source.weapon);
  });

  it('skips unknown keys and wrong types but applies the rest', () => {
    const target = cloneConfig(defaultConfig);
    const json = JSON.stringify({
      format: 'kickflip-config',
      version: 1,
      movement: { gravity: 25, friction: 'high', bogus: 1, autoHop: 0 },
    });
    const problems = importConfig(target, json);
    expect(problems).toEqual([
      'movement: "friction" must be a number',
      'movement: unknown key "bogus"',
      'movement: "autoHop" must be a boolean',
    ]);
    expect(target.movement.gravity).toBe(25);
    expect(target.movement.friction).toBe(defaultConfig.movement.friction);
  });

  it('ignores inherited keys such as __proto__', () => {
    const target = cloneConfig(defaultConfig);
    const json =
      '{"format":"kickflip-config","version":1,"movement":{"__proto__":{"evil":true},"constructor":1}}';
    expect(importConfig(target, json)).toEqual([
      'movement: unknown key "__proto__"',
      'movement: unknown key "constructor"',
    ]);
    expect(Object.getPrototypeOf(target.movement)).toBe(Object.prototype);
  });

  it('still imports version 1 files (movement only)', () => {
    const target = cloneConfig(defaultConfig);
    const json = JSON.stringify({
      format: 'kickflip-config',
      version: 1,
      movement: { gravity: 18 },
    });
    expect(importConfig(target, json)).toEqual([]);
    expect(target.movement.gravity).toBe(18);
    expect(target.weapon).toEqual(defaultConfig.weapon);
  });

  it('rejects files that are not kickflip configs', () => {
    const target = cloneConfig(defaultConfig);
    expect(importConfig(target, 'nope')).toEqual(['not valid JSON']);
    expect(importConfig(target, '{"movement":{}}')).toEqual(['not a kickflip config file']);
    expect(target).toEqual(defaultConfig);
  });
});
