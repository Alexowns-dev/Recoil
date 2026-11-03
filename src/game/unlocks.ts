import { TICK_RATE } from '../sim/config';
import { levels } from '../levels';
import { robotInfo } from '../render/robots';
import { isUnlocked, type CardPart, type UnlockFacts } from './cards';
import { loadProfile, type Profile } from './profile';
import { medalFor, RecordStore } from './records';
import { levelFor } from './xp';

/** Courses with a gold medal on record. */
export function goldMedals(): number {
  const records = new RecordStore();
  let n = 0;
  for (const level of Object.values(levels)) {
    const course = level.course;
    const best = course ? records.load(level) : null;
    if (course && best && medalFor(best.ticks / TICK_RATE, course.medals) === 'gold') n++;
  }
  return n;
}

/** What unlocks are checked against, for the profile as it is now. */
export function unlockFacts(p: Profile = loadProfile()): UnlockFacts {
  return { level: levelFor(p.xp).level, goldMedals: goldMedals() };
}

/** Has the player reached the robot's level? (v3 M30) */
export function robotUnlocked(id: string, p: Profile = loadProfile()): boolean {
  return levelFor(p.xp).level >= robotInfo(id).level;
}

export function partUnlocked(part: CardPart, p: Profile, facts: UnlockFacts): boolean {
  return isUnlocked(part.unlock, p, facts);
}
