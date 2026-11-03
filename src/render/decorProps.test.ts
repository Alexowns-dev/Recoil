import { describe, expect, it } from 'vitest';
import { levelById } from '../levels';
import { levelProps } from './decorProps';
import { themedStyle } from './style';

describe('arena props', () => {
  for (const id of ['duel-1', 'duel-2', 'duel-3']) {
    it(`${id}: only flat things on faces, never anything that looks solid`, () => {
      const level = levelById(id);
      const props = levelProps(level, themedStyle(level));
      expect(props.length).toBeGreaterThan(50);
      for (const p of props) {
        const thinnest = Math.min(p.max.x - p.min.x, p.max.y - p.min.y, p.max.z - p.min.z);
        expect(thinnest).toBeLessThanOrEqual(0.08);
      }
    });
  }

  it('leaves the other maps alone', () => {
    const level = levelById('foundry');
    expect(levelProps(level, themedStyle(level))).toEqual([]);
  });
});
