import { describe, expect, it } from 'vitest';
import { endgameFloor, royaleSkillOf, talentOf, withTalent } from '../bot/talent';
import { botDifficulties } from '../sim/config';

describe('Battle Royale talent (bots-tougher)', () => {
  it('is fixed per match seed and seat, within -1..1, centred on the level', () => {
    expect(talentOf(101, 7)).toBe(talentOf(101, 7));
    expect(talentOf(101, 7)).not.toBe(talentOf(102, 7));
    let sum = 0;
    let top = 0;
    for (let seat = 0; seat < 2000; seat++) {
      const t = talentOf(55, seat);
      expect(t).toBeGreaterThanOrEqual(-1);
      expect(t).toBeLessThanOrEqual(1);
      sum += t;
      if (t > 0.6) top++;
    }
    expect(Math.abs(sum / 2000)).toBeLessThan(0.05);
    // Triangular: a few stand out (8 % above 0.6), most are near the level.
    expect(top / 2000).toBeGreaterThan(0.04);
    expect(top / 2000).toBeLessThan(0.13);
  });

  it('makes better bots aim tighter and play smarter; talent 0 is the level', () => {
    const hard = botDifficulties.hard;
    expect(withTalent(hard, 0)).toEqual(hard);
    expect(withTalent(hard, 0.8, 1, 0)).toEqual(hard);
    const best = withTalent(hard, 1);
    const worst = withTalent(hard, -1);
    expect(best.aimError).toBeLessThan(hard.aimError);
    expect(worst.aimError).toBeGreaterThan(hard.aimError);
    expect(best.reaction).toBeLessThan(worst.reaction);
    expect(best.tactics).toBeGreaterThan(worst.tactics);
    expect(best.turnRate).toBe(hard.turnRate);
  });

  it('keeps the best Insane bot above the old, too hard Insane (2.2 deg, settle 0.28 s)', () => {
    const best = withTalent(botDifficulties.insane, 1, 0.5);
    expect(best.aimError).toBeGreaterThanOrEqual(2.1);
    expect(best.settle).toBeGreaterThan(0.28);
  });

  it('leaves Easy as it is and gives each Battle Royale bot of a match its own skill', () => {
    expect(royaleSkillOf('easy', 9)(3)).toBe(botDifficulties.easy);
    const hard = royaleSkillOf('hard', 9);
    expect(hard(3)).toEqual(royaleSkillOf('hard', 9)(3));
    expect(hard(3).aimError).not.toBe(hard(4).aimError);
    expect(royaleSkillOf('hard', 9, 0)(3)).toBe(botDifficulties.hard);
  });

  it('lifts the bots left to at least talent 0.6 by the last three', () => {
    expect(endgameFloor(45)).toBe(-1);
    expect(endgameFloor(12)).toBeCloseTo(-0.4);
    expect(endgameFloor(3)).toBeCloseTo(0.6);
    expect(endgameFloor(2)).toBeCloseTo(0.6);
    const hard = royaleSkillOf('hard', 9);
    let worst = 0;
    for (let e = 0; e < 45; e++) if (talentOf(9, e) < talentOf(9, worst)) worst = e;
    expect(hard(worst, endgameFloor(3)).aimError).toBeCloseTo(
      withTalent(botDifficulties.hard, 0.6).aimError,
    );
    // Never below its own talent, and Easy never moves.
    expect(hard(worst, -1).aimError).toBeGreaterThan(botDifficulties.hard.aimError);
    expect(royaleSkillOf('easy', 9)(worst, 0.6)).toBe(botDifficulties.easy);
  });
});
