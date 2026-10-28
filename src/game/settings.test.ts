import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../sim/config';
import {
  boundCodes,
  defaultBindings,
  isBindable,
  keyLabel,
  rebind,
  sanitizeBindings,
} from '../input/bindings';
import { isDefaultConfig } from './records';
import { defaultSettings, sanitizeSettings } from './settings';

describe('settings', () => {
  it('fall back to defaults for missing or broken data', () => {
    expect(sanitizeSettings(null)).toEqual(defaultSettings);
    expect(sanitizeSettings({ fovDeg: 'wide', autoHop: 1 })).toEqual(defaultSettings);
  });

  it('clamp numbers into their ranges', () => {
    const s = sanitizeSettings({ fovDeg: 200, sensitivity: -3, masterVolume: 2, sfxVolume: 0.5 });
    expect(s.fovDeg).toBe(120);
    expect(s.sensitivity).toBe(0.1);
    expect(s.masterVolume).toBe(1);
    expect(s.sfxVolume).toBe(0.5);
  });

  it('round-trip through JSON', () => {
    const s = { ...defaultSettings, fovDeg: 110, speedFov: true, autoHop: false };
    expect(sanitizeSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('key bindings', () => {
  it('match SPEC 5.9 and avoid Ctrl', () => {
    expect(defaultBindings.jump).toEqual(['Space']);
    expect(defaultBindings.crouch).toEqual(['ShiftLeft', 'KeyC']);
    expect([...boundCodes(defaultBindings)].some((c) => c.startsWith('Control'))).toBe(false);
  });

  it('move a key that is already used to its new action', () => {
    const b = rebind(defaultBindings, 'jump', 1, 'KeyW');
    expect(b.jump).toEqual(['Space', 'KeyW']);
    expect(b.forward).toEqual([]);
    expect(defaultBindings.forward).toEqual(['KeyW']); // not mutated
  });

  it('replace a slot', () => {
    expect(rebind(defaultBindings, 'crouch', 0, 'KeyQ').crouch).toEqual(['KeyQ', 'KeyC']);
  });

  it('refuse reserved keys', () => {
    expect(isBindable('Escape')).toBe(false);
    expect(isBindable('ControlLeft')).toBe(false);
    expect(rebind(defaultBindings, 'jump', 0, 'Escape')).toBe(defaultBindings);
  });

  it('sanitize stored bindings: no duplicates, no reserved keys, max two', () => {
    const b = sanitizeBindings({
      forward: ['KeyW', 'KeyI', 'KeyU'],
      back: ['KeyW', 'Escape', 'KeyK'],
      jump: 'Space',
    });
    expect(b.forward).toEqual(['KeyW', 'KeyI']);
    expect(b.back).toEqual(['KeyK']);
    expect(b.jump).toEqual(['Space']); // invalid entry -> default
  });

  it('label keys readably', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('ShiftLeft')).toBe('Left Shift');
    expect(keyLabel('Space')).toBe('Space');
    expect(keyLabel('ArrowUp')).toBe('Arrow Up');
  });
});

describe('records with auto-hop off', () => {
  it('still count (auto-hop is a player setting, not tuning)', () => {
    const c = cloneConfig(defaultConfig);
    c.movement.autoHop = false;
    expect(isDefaultConfig(c)).toBe(true);
  });
});
