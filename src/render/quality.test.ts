import { describe, expect, it } from 'vitest';
import { sanitizeSettings } from '../game/settings';
import { DynamicResolution, guessQuality, isQualitySetting } from './quality';

describe('graphics quality (v2 M23)', () => {
  it('guesses Low for software rendering, Medium for integrated GPUs, High otherwise', () => {
    expect(guessQuality('Google SwiftShader')).toBe('low');
    expect(guessQuality('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)')).toBe('medium');
    expect(guessQuality('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)')).toBe('high');
    expect(guessQuality('')).toBe('high');
  });

  it('lowers the resolution when frames are slow and raises it again when fast', () => {
    const d = new DynamicResolution(1000 / 58);
    for (let i = 0; i < 45; i++) d.sample(30);
    expect(d.scale).toBeCloseTo(0.9, 5);
    for (let i = 0; i < 45 * 10; i++) d.sample(30);
    expect(d.scale).toBeCloseTo(0.6, 5); // never below the minimum
    for (let i = 0; i < 45 * 20; i++) d.sample(8);
    expect(d.scale).toBe(1);
  });

  it('keeps a valid quality setting in the stored settings', () => {
    expect(isQualitySetting('ultra')).toBe(true);
    expect(isQualitySetting('extreme')).toBe(false);
    expect(sanitizeSettings({ quality: 'extreme' }).quality).toBe('auto');
    expect(sanitizeSettings({ quality: 'low', showFps: true }).showFps).toBe(true);
  });
});
