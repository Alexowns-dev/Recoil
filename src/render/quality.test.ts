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

  it('lowers the resolution only when frames stay slow, and recovers at a locked 60 Hz', () => {
    const d = new DynamicResolution(1000 / 58);
    // One slow window (a hitch) changes nothing; two in a row step down.
    for (let i = 0; i < 60; i++) d.sample(30);
    expect(d.scale).toBe(1);
    for (let i = 0; i < 60; i++) d.sample(30);
    expect(d.scale).toBeCloseTo(0.875, 5);
    for (let i = 0; i < 60 * 20; i++) d.sample(30);
    expect(d.scale).toBeCloseTo(0.75, 5); // never below the minimum
    // Frames on time at 60 Hz (16.7 ms): back to full resolution.
    for (let i = 0; i < 60 * 8; i++) d.sample(1000 / 60);
    expect(d.scale).toBe(1);
  });

  it('keeps a valid quality setting in the stored settings', () => {
    expect(isQualitySetting('ultra')).toBe(true);
    expect(isQualitySetting('extreme')).toBe(false);
    expect(sanitizeSettings({ quality: 'extreme' }).quality).toBe('auto');
    expect(sanitizeSettings({ quality: 'low', showFps: true }).showFps).toBe(true);
    // Version 3: dynamic resolution off once for everyone, then the stored choice counts.
    expect(sanitizeSettings({ version: 2, dynamicRes: true }).dynamicRes).toBe(false);
    expect(sanitizeSettings({ version: 3, dynamicRes: true }).dynamicRes).toBe(true);
  });
});
