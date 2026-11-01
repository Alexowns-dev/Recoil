import { describe, expect, it } from 'vitest';
import { levelFor } from './xp';

describe('levels (v2 M26)', () => {
  it('starts at 1 and needs 50 more XP per level', () => {
    expect(levelFor(0)).toEqual({ level: 1, into: 0, need: 100 });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toEqual({ level: 2, into: 0, need: 150 });
    expect(levelFor(260)).toEqual({ level: 3, into: 10, need: 200 });
  });
});
