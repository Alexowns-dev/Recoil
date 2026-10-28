import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../sim/config';
import { createFigure } from './figures';
import { STYLES, STYLE_IDS } from './style';

const { width, height } = defaultConfig.body;

describe('style figures (M10)', () => {
  it.each(STYLE_IDS.map((id) => STYLES[id].figure))('%s stays inside the hit box', (kind) => {
    const f = createFigure(kind, width, height);
    for (const g of [f.body, f.accent]) {
      if (!g) continue;
      g.computeBoundingBox();
      const b = g.boundingBox!;
      // The hit box is what counts; a figure may not look bigger than it (fairness).
      // Only thin accents (visors) may stick out a few cm, as before M10.
      expect(b.min.y).toBeGreaterThanOrEqual(-1e-6);
      expect(b.max.y).toBeLessThanOrEqual(height + 1e-6);
      for (const v of [b.min.x, b.max.x, b.min.z, b.max.z]) {
        expect(Math.abs(v)).toBeLessThanOrEqual(width / 2 + 0.08);
      }
    }
  });

  it('keeps the pre-M10 look as classic', () => {
    expect(STYLES.classic.materials).toEqual({
      floor: 0x8f98a3,
      wall: 0xd6d9de,
      platform: 0xe6d6bb,
    });
    expect(STYLES.classic.opponent).toBe(0x7c5cff);
    expect(STYLES.classic.edgeColor).toBe(0);
    expect(STYLES.classic.edgeAmount).toBe(0.35);
  });

  it('gives every new style distinct floor, wall and platform brightness', () => {
    const luma = (hex: number): number =>
      0.2126 * ((hex >> 16) & 255) + 0.7152 * ((hex >> 8) & 255) + 0.0722 * (hex & 255);
    for (const id of STYLE_IDS.filter((s) => s !== 'classic')) {
      const { floor, wall, platform } = STYLES[id].materials;
      const l = [floor, wall, platform].map(luma).sort((a, b) => a - b);
      expect(l[1]! - l[0]!, id).toBeGreaterThan(8);
      expect(l[2]! - l[1]!, id).toBeGreaterThan(8);
    }
  });
});
