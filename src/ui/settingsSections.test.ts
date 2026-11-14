import { describe, expect, it } from 'vitest';
import { QUALITY_IDS } from '../render/quality';
import { QUALITY_HINTS, SECTIONS, SLIDERS, TOGGLES } from './settingsSections';

describe('settings sections', () => {
  const items = Object.values(SECTIONS).flatMap((sections) => sections.flatMap(([, i]) => i));

  it('show every slider and switch exactly once', () => {
    for (const key of [...Object.keys(SLIDERS), ...Object.keys(TOGGLES)]) {
      expect(
        items.filter((i) => i === key),
        key,
      ).toHaveLength(1);
    }
  });

  it('give every graphics preset a line about the PC it suits', () => {
    for (const id of ['auto', ...QUALITY_IDS] as const)
      expect(QUALITY_HINTS[id].length).toBeGreaterThan(10);
  });
});
