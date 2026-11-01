import { describe, expect, it } from 'vitest';
import { emptyProfile, sanitizeProfile } from './profile';
import { activeSkin, isUnlocked, SKINS, type Progress } from './skins';

function progress(over: Partial<Progress> = {}): Progress {
  return { profile: emptyProfile(), goldMedal: false, flickBest: 0, ...over };
}

const skin = (id: string) => SKINS.find((s) => s.id === id)!;

describe('profile (M17)', () => {
  it('turns any stored value into a valid profile', () => {
    expect(sanitizeProfile(null)).toEqual(emptyProfile());
    const p = sanitizeProfile({
      wins: { hard: 2, easy: -1 },
      kills: 3.7,
      headshots: 'x',
      skin: 'jade',
    });
    expect(p.wins).toEqual({ easy: 0, medium: 0, hard: 2, insane: 0 });
    expect(p.kills).toBe(3);
    expect(p.headshots).toBe(0);
    expect(p.skin).toBe('jade');
  });
});

describe('skins (M17)', () => {
  it('have unique ids, two free ones first', () => {
    expect(new Set(SKINS.map((s) => s.id)).size).toBe(SKINS.length);
    expect(SKINS.filter((s) => !s.unlock).map((s) => s.id)).toEqual(['sandstone', 'carbon']);
  });

  it('unlock by their goals', () => {
    const p = progress();
    expect(isUnlocked(skin('oni'), p)).toBe(false);
    p.profile.headshots = 25;
    expect(isUnlocked(skin('oni'), p)).toBe(true);
    expect(isUnlocked(skin('toxic'), p)).toBe(false);
    p.profile.wins.hard = 1; // beating Hard also counts for the Medium skin
    expect(isUnlocked(skin('toxic'), p)).toBe(true);
    expect(isUnlocked(skin('prime'), p)).toBe(true);
    expect(isUnlocked(skin('dragonfire'), p)).toBe(false);
    p.profile.wins.insane = 1;
    expect(isUnlocked(skin('dragonfire'), p)).toBe(true);
    expect(isUnlocked(skin('ascendant'), p)).toBe(false); // Insane on every arena
    p.profile.insaneArenas = ['duel-1', 'duel-2'];
    expect(isUnlocked(skin('ascendant'), p)).toBe(false);
    p.profile.insaneArenas.push('duel-3');
    expect(isUnlocked(skin('ascendant'), p)).toBe(true);
    expect(isUnlocked(skin('phantom'), progress({ goldMedal: true }))).toBe(true);
    expect(isUnlocked(skin('neon'), progress({ flickBest: 30 }))).toBe(true);
  });

  it('unlock with the player level (v2 M26)', () => {
    const p = progress();
    expect(isUnlocked(skin('circuit'), p)).toBe(false);
    p.profile.xp = 100 + 150 + 200 + 250; // level 5
    expect(isUnlocked(skin('circuit'), p)).toBe(true);
    expect(isUnlocked(skin('solar'), p)).toBe(false);
  });

  it('falls back to the default when the chosen skin is locked or unknown', () => {
    const p = progress();
    p.profile.skin = 'prime';
    expect(activeSkin(p).id).toBe('sandstone');
    p.profile.skin = 'carbon';
    expect(activeSkin(p).id).toBe('carbon');
    p.profile.skin = 'nope';
    expect(activeSkin(p).id).toBe('sandstone');
  });
});
