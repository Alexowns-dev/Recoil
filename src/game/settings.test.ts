import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../sim/config';
import {
  boundCodes,
  defaultBindings,
  isBindable,
  keyLabel,
  mouseCode,
  rebind,
  sanitizeBindings,
} from '../input/bindings';
import { isDefaultConfig } from './records';
import { defaultSettings, gunSensitivity, sanitizeSettings } from './settings';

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

  it('keep a sensitivity per gun (the knife uses the base)', () => {
    const s = sanitizeSettings({ sensPistol: 0.8, sensSniper: 9, sensSmg: 'fast' });
    expect([s.sensPistol, s.sensSniper, s.sensSmg]).toEqual([0.8, 3, 1]);
    expect([0, 1, 2, 3].map((w) => gunSensitivity(s, w))).toEqual([0.8, 3, 1, 1]);
  });

  it('round-trip through JSON', () => {
    const s = { ...defaultSettings, fovDeg: 110, speedFov: true, autoHop: false };
    expect(sanitizeSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('turns auto-hop off once for settings saved before M15, then keeps the choice', () => {
    expect(sanitizeSettings({ autoHop: true }).autoHop).toBe(false);
    expect(sanitizeSettings({ version: 2, autoHop: true }).autoHop).toBe(true);
  });
});

describe('key bindings', () => {
  it('match SPEC 5.9 and avoid Ctrl', () => {
    expect(defaultBindings.jump).toEqual(['Space']);
    expect(defaultBindings.sprint).toEqual(['ShiftLeft']); // M10: Shift sprints
    expect(defaultBindings.crouch).toEqual(['KeyC']);
    expect([...boundCodes(defaultBindings)].some((c) => c.startsWith('Control'))).toBe(false);
  });

  it('move a key that is already used to its new action', () => {
    const b = rebind(defaultBindings, 'jump', 1, 'KeyW');
    expect(b.jump).toEqual(['Space', 'KeyW']);
    expect(b.forward).toEqual([]);
    expect(defaultBindings.forward).toEqual(['KeyW']); // not mutated
  });

  it('replace a slot', () => {
    expect(rebind(defaultBindings, 'crouch', 0, 'KeyQ').crouch).toEqual(['KeyQ']);
    expect(rebind(defaultBindings, 'crouch', 1, 'KeyQ').crouch).toEqual(['KeyC', 'KeyQ']);
  });

  it('move Shift from crouch to sprint in settings saved before M10', () => {
    const old = { ...defaultBindings, crouch: ['ShiftLeft', 'KeyC'] } as Record<string, unknown>;
    delete old.sprint;
    const b = sanitizeBindings(old);
    expect(b.sprint).toEqual(['ShiftLeft']);
    expect(b.crouch).toEqual(['KeyC']);
  });

  it('keep an own sprint key and leave Shift on crouch then', () => {
    const own = { ...defaultBindings, sprint: ['KeyE'], crouch: ['ShiftLeft', 'KeyC'] };
    const b = sanitizeBindings(own);
    expect(b.sprint).toEqual(['KeyE']);
    expect(b.crouch).toEqual(['ShiftLeft', 'KeyC']);
  });

  it('settings from before br-supplies: 5 and 6 become bandage and medkit, X and V stay quick', () => {
    const old = {
      ...defaultBindings,
      heal: ['Digit5', 'KeyX'],
      shieldUp: ['Digit6', 'KeyV'],
      map: ['Digit7'],
    } as Record<string, unknown>;
    delete old.bandage;
    delete old.medkit;
    delete old.shieldCell;
    delete old.battery;
    const b = sanitizeBindings(old);
    expect(b.bandage).toEqual(['Digit5']);
    expect(b.medkit).toEqual(['Digit6']);
    // An own key elsewhere stays there; the new action goes without.
    expect(b.shieldCell).toEqual([]);
    expect(b.map).toEqual(['Digit7']);
    expect(b.battery).toEqual(['Digit8']);
    expect(b.heal).toEqual(['KeyX']);
    expect(b.shieldUp).toEqual(['KeyV']);
    // Own heal keys are kept.
    const own = { ...old, heal: ['KeyG'] };
    expect(sanitizeBindings(own).heal).toEqual(['KeyG']);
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

  it('bind the middle and side mouse buttons, not left and right (v3 M29)', () => {
    expect([0, 1, 2, 3, 4].map(mouseCode)).toEqual([null, 'Mouse3', null, 'Mouse4', 'Mouse5']);
    const b = rebind(defaultBindings, 'sprint', 1, 'Mouse4');
    expect(b.sprint).toEqual(['ShiftLeft', 'Mouse4']);
    const moved = rebind(b, 'jump', 0, 'Mouse4');
    expect(moved.sprint).toEqual(['ShiftLeft']);
    expect(moved.jump).toEqual(['Mouse4']);
    // Stored mouse bindings survive a reload.
    expect(sanitizeBindings(JSON.parse(JSON.stringify(moved))).jump).toEqual(['Mouse4']);
    expect(keyLabel('Mouse5')).toBe('Mouse 5');
  });
});

describe('records with auto-hop off', () => {
  it('still count (auto-hop is a player setting, not tuning)', () => {
    const c = cloneConfig(defaultConfig);
    c.movement.autoHop = false;
    expect(isDefaultConfig(c)).toBe(true);
  });
});
