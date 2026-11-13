import { WeaponId, type BotDifficulty } from '../sim/config';
import type { Prng } from '../sim/prng';
import type { EntityState } from '../sim/types';
import type { Personality } from './personality';

/**
 * How a bot means to play one gunfight (bot milestone, user: "every gunfight different and
 * surprising"), rolled when the fight starts and kept until it is over:
 * - trade: stands its ground, side-steps and shoots (the old fight).
 * - push: closes in fast while shooting, slides and hops (a weak target, an SMG up close).
 * - peek: shoots from cover a moment, ducks back, comes out again somewhere near.
 * - flank: breaks line of sight and comes back around another way.
 * - heal: breaks line of sight and heals or shields up (Battle Royale supplies), then returns.
 * - leave: breaks line of sight and goes on with what it was doing (a careful bot outgunned).
 */
export const Plan = { trade: 0, push: 1, peek: 2, flank: 3, heal: 4, leave: 5 } as const;
export type Plan = (typeof Plan)[keyof typeof Plan];
export const PLAN_NAMES = ['trade', 'push', 'peek', 'flank', 'heal', 'leave'] as const;

/** What a bot knows when a fight starts. */
export interface FightStart {
  me: EntityState;
  foe: EntityState;
  /** m to the opponent. */
  distance: number;
  /** Its own and the opponent's health plus shield (it sees how hurt the opponent looks). */
  health: number;
  foeHealth: number;
  maxHealth: number;
  /** Cover to duck behind is near. */
  cover: boolean;
  /** 0..1: how careful its Battle Royale style is (a rat avoids fights, a hunter seeks them). */
  caution: number;
}

/** m beyond which a flank is worth the walk; closer it rarely is. */
const FLANK_FROM = 18;
/** m: closer than this an SMG push is tempting. */
const SMG_PUSH = 15;
/** m beyond which a pistol or SMG is outgunned by a rifle. */
const OUTGUNNED = 40;
/** The weights of one roll (reused: no garbage). */
const WEIGHTS = new Float64Array(6);

/** Weighted roll of a plan for this fight. Smarter levels use cover and flanks more. */
export function choosePlan(f: FightStart, s: BotDifficulty, p: Personality, rng: Prng): Plan {
  const mine = f.health / f.maxHealth;
  const weak = f.foeHealth < f.health * 0.5;
  const smg = f.me.weapon === WeaponId.smg;
  const rifle = f.foe.weapon === WeaponId.sniper && f.me.weapon !== WeaponId.sniper;
  const w = WEIGHTS;
  w.fill(0);
  w[Plan.trade] = 1;
  w[Plan.push] =
    Math.max(0, p.aggression * 0.9 - f.caution * 0.6) +
    (weak ? 1.2 : 0) +
    (smg && f.distance < SMG_PUSH ? 0.5 : 0);
  w[Plan.peek] = f.cover ? s.tactics * (1.1 - p.aggression * 0.6) + f.caution * 0.4 : 0;
  w[Plan.flank] =
    f.cover && f.distance > FLANK_FROM ? p.flank * s.tactics * 0.9 : p.flank * s.tactics * 0.1;
  w[Plan.heal] = mine < 0.5 ? s.tactics * 1.6 * (1 - p.aggression * 0.4) + f.caution : 0;
  w[Plan.leave] =
    f.caution *
    ((rifle && f.distance > OUTGUNNED ? 1.5 : 0) + (mine < 0.35 ? 1 : 0) + (weak ? 0 : 0.2));
  let total = 0;
  for (const x of w) total += x;
  let roll = rng.next() * total;
  for (let i = 0; i < w.length; i++) {
    roll -= w[i] as number;
    if (roll < 0) return i as Plan;
  }
  return Plan.trade;
}
