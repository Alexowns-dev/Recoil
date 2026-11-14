import { botDifficulties, type BotDifficulty, type BotLevel } from '../sim/config';
import { hash01 } from '../sim/gun';

/**
 * Battle Royale talent (bots-tougher, user: "the last 2-3 bots should mostly be the best"):
 * each bot of a match plays a little better or worse than its level. -1..1, triangular
 * around 0 (the mean bot is the level), from the match seed and the seat only, so a match
 * replays exactly and the bot's own randomness is untouched.
 */
export function talentOf(seed: number, seat: number): number {
  return hash01(seed, seat, 911) + hash01(seed, seat, 912) - 1;
}

/** Share of the level's aim error, tracking timing error, settle time and reaction per talent. */
const AIM = 0.18;
const TRACK = 0.15;
const SETTLE = 0.15;
const REACTION = 0.12;
/** Added to `tactics` per talent (smarter plans, breaks off in time, picks its fights). */
const TACTICS = 0.15;

/**
 * The level's skill for a bot of talent `t`. `up` scales the better half (Insane takes half
 * of it, so its best bot stays above the old too-hard Insane). `spread` 0 gives the level.
 */
export function withTalent(skill: BotDifficulty, t: number, up = 1, spread = 1): BotDifficulty {
  const k = (t > 0 ? t * up : t) * spread;
  return {
    ...skill,
    aimError: skill.aimError * (1 - AIM * k),
    trackJitter: skill.trackJitter * (1 - TRACK * k),
    settle: skill.settle * (1 - SETTLE * k),
    reaction: skill.reaction * (1 - REACTION * k),
    tactics: Math.max(0, Math.min(1, skill.tactics + TACTICS * k)),
  };
}

/**
 * Each Battle Royale bot's skill (by entity) for a match of `level` and `seed`. Easy stays as
 * it is (user: "easy stays"); Insane takes half of the better talents. `spread` 0: the level.
 */
export function royaleSkillOf(
  level: BotLevel,
  seed: number,
  spread = 1,
): (entity: number) => BotDifficulty {
  const skill = botDifficulties[level];
  if (level === 'easy' || spread === 0) return () => skill;
  const up = level === 'insane' ? 0.5 : 1;
  return (entity) => withTalent(skill, talentOf(seed, entity), up, spread);
}
