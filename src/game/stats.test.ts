import { describe, expect, it } from 'vitest';
import { cardHtml, isUnlocked } from './cards';
import { cleanName, emptyProfile, sanitizeProfile } from './profile';
import { MatchTally, sanitizeStats } from './stats';
import { robotBlocks, ROBOTS } from '../render/robots';

describe('profile, card and stats (v3 M30)', () => {
  it('counts kills, deaths and the best streak of a match', () => {
    const t = new MatchTally();
    for (const [k, v] of [
      [0, 3],
      [0, 4],
      [5, 0],
      [0, 2],
      [-1, 0],
      [0, 1],
      [0, 6],
      [0, 7],
    ] as const)
      t.note(k, v);
    expect([t.kills, t.deaths, t.best]).toEqual([6, 2, 3]);
  });

  it('keeps only valid stored stats and history', () => {
    const s = sanitizeStats({
      modes: { duel: { played: 3, won: -1, kills: 'x' } },
      history: [
        { at: 5, mode: 'duel', map: 'Plaza', result: 'win', kills: 2, deaths: 1, score: '3 : 1' },
        { mode: 'nope' },
      ],
    });
    expect(s.modes.duel).toEqual({ played: 3, won: 0, kills: 0, deaths: 0, bestStreak: 0 });
    expect(s.history).toHaveLength(1);
  });

  it('cleans names (no markup, 2-16 characters) and falls back to the default', () => {
    expect(cleanName('  <b>Neo</b>  ')).toBe('bNeob');
    expect(cleanName('a'.repeat(30))).toHaveLength(16);
    expect(sanitizeProfile({ name: '<' }).name).toBe('Player');
    expect(sanitizeProfile({ name: 'Ränger 7' }).name).toBe('Ränger 7');
  });

  it('unlocks card parts by level, kills and wins; the card escapes the name', () => {
    const p = emptyProfile();
    expect(isUnlocked({ level: 3 }, p, { level: 2, goldMedals: 0 })).toBe(false);
    expect(isUnlocked({ level: 3 }, p, { level: 3, goldMedals: 0 })).toBe(true);
    expect(isUnlocked({ insane: true }, p, { level: 50, goldMedals: 0 })).toBe(false);
    p.name = '<x>';
    expect(cardHtml(p, 4)).not.toContain('<x>');
  });

  it('builds every robot inside the body (looks only, the hit box stays true)', () => {
    for (const r of ROBOTS) {
      const { body } = robotBlocks(r.id);
      for (const [, w, h, d, x, y, z] of body) {
        expect(Math.abs(x) + w / 2).toBeLessThanOrEqual(0.5);
        expect(y + h / 2).toBeLessThanOrEqual(1.9);
        expect(Math.abs(z) + d / 2).toBeLessThanOrEqual(0.45);
      }
    }
  });
});
