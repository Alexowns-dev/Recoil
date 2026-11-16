import { WeaponId } from '../../sim/config';

/** Where a contract step can be done. `fight`: duel, Brawl, TDM, Battle Royale or online. */
export type ModeTag = 'fight' | 'duel' | 'brawl' | 'tdm' | 'royale' | 'online' | 'trial' | 'aim';

export const MODE_LABELS: Record<ModeTag, string> = {
  fight: 'Any fight',
  duel: 'Duel',
  brawl: 'Brawl',
  tdm: 'Team Deathmatch',
  royale: 'Battle Royale',
  online: 'Online',
  trial: 'Time Trial',
  aim: 'Aim Training',
};

export interface ContractStep {
  id: string;
  /** English, through `t()`; `{n}` is the goal. */
  text: string;
  modes: readonly ModeTag[];
  /** The counter it reads (see `rewards.ts`) and the count it needs. */
  counter: string;
  goal: number;
  bolts: number;
  /** A gun skin (for the line's gun) or robot finish it gives. */
  skin?: string;
  finish?: string;
}

/** A row of steps done in order: one per gun, one per mode. */
export interface ContractLine {
  id: string;
  title: string;
  gun?: WeaponId;
  steps: readonly ContractStep[];
}

const step = (
  id: string,
  text: string,
  modes: readonly ModeTag[],
  counter: string,
  goal: number,
  bolts: number,
  reward: { skin?: string; finish?: string } = {},
): ContractStep => ({ id, text, modes, counter, goal, bolts, ...reward });

const FIGHT: readonly ModeTag[] = ['fight'];

/**
 * Every contract (locker milestone 2026-11-15), rewritten for today's modes: kills count in
 * every fight mode (never on dummies), gun steps ask for what that gun is good at.
 */
export const GUN_CONTRACTS: readonly ContractLine[] = [
  {
    id: 'pistol',
    title: 'Pistol',
    gun: WeaponId.pistol,
    steps: [
      step('pistol-1', 'Get {n} kills with the pistol', FIGHT, 'kills.0', 15, 150),
      step('pistol-2', 'Get {n} headshot kills with the pistol', FIGHT, 'head.0', 10, 200),
      step('pistol-3', 'Get {n} pistol kills while you are in the air', FIGHT, 'air.0', 5, 300),
      step(
        'pistol-4',
        'Place top 3 in Brawl or top 10 in Battle Royale with 3 pistol kills in that match',
        ['brawl', 'royale'],
        'pistolPlace',
        1,
        400,
        { skin: 'kickback' },
      ),
    ],
  },
  {
    id: 'sniper',
    title: 'Sniper',
    gun: WeaponId.sniper,
    steps: [
      step('sniper-1', 'Get {n} kills with the sniper', FIGHT, 'kills.1', 10, 150),
      step('sniper-2', 'Get {n} sniper kills from 50 m or more', FIGHT, 'far.1', 5, 250),
      step('sniper-3', 'Get {n} headshot kills with the sniper', FIGHT, 'head.1', 10, 300),
      step('sniper-4', 'Get {n} sniper kills while you are in the air', FIGHT, 'air.1', 3, 400, {
        skin: 'deadeye',
      }),
    ],
  },
  {
    id: 'smg',
    title: 'SMG',
    gun: WeaponId.smg,
    steps: [
      step('smg-1', 'Get {n} kills with the SMG', FIGHT, 'kills.2', 25, 150),
      step('smg-2', 'Get 3 SMG kills in one life, {n} times', FIGHT, 'life3.2', 3, 250),
      step('smg-3', 'Get {n} SMG kills in Battle Royale', ['royale'], 'royale.2', 10, 300),
      step('smg-4', 'Win a Team Deathmatch with 8 SMG kills', ['tdm'], 'tdmSmg8', 1, 400, {
        skin: 'overdrive',
      }),
    ],
  },
  {
    id: 'knife',
    title: 'Knife',
    gun: WeaponId.knife,
    steps: [
      step('knife-1', 'Get {n} kills with the knife', FIGHT, 'kills.3', 5, 200),
      step('knife-2', 'Get {n} knife kills from behind', FIGHT, 'behind.3', 3, 300),
      step('knife-3', 'Get 2 knife kills in one match', FIGHT, 'knife2', 1, 300),
      step('knife-4', 'Get {n} knife kills in Battle Royale', ['royale'], 'royale.3', 3, 400, {
        skin: 'phantomedge',
      }),
    ],
  },
];

export const MODE_CONTRACTS: readonly ContractLine[] = [
  {
    id: 'royale',
    title: 'Battle Royale',
    steps: [
      step('royale-1', 'Finish in the top 10 in {n} matches', ['royale'], 'royale.top10', 3, 200),
      step('royale-2', 'Finish in the top 3 in {n} matches', ['royale'], 'royale.top3', 3, 250),
      step('royale-3', 'Win a Battle Royale', ['royale'], 'royale.win', 1, 500, {
        finish: 'victor',
      }),
    ],
  },
  {
    id: 'brawl',
    title: 'Brawl',
    steps: [
      step('brawl-1', 'Finish in the top 3 in {n} matches', ['brawl'], 'brawl.top3', 5, 200),
      step('brawl-2', 'Win a Brawl on Hard or Insane', ['brawl'], 'brawl.winHard', 1, 300),
    ],
  },
  {
    id: 'tdm',
    title: 'Team Deathmatch',
    steps: [step('tdm-1', 'Win {n} Team Deathmatches', ['tdm'], 'tdm.wins', 5, 250)],
  },
  {
    id: 'duel',
    title: 'Duel',
    steps: [
      step('duel-1', 'Beat a Hard bot', ['duel'], 'duel.hard', 1, 200),
      step('duel-2', 'Beat an Insane bot', ['duel'], 'duel.insane', 1, 400),
      step(
        'duel-3',
        'Beat Insane on Plaza, Twin Spires and Sky Crown',
        ['duel'],
        'duel.arenas',
        3,
        600,
        { finish: 'spectrum' },
      ),
    ],
  },
  {
    id: 'online',
    title: 'Online',
    steps: [
      step('online-1', 'Play {n} online matches', ['online'], 'online.played', 3, 150),
      step(
        'online-2',
        'Win an online duel against a person',
        ['online'],
        'online.winHuman',
        1,
        300,
      ),
    ],
  },
  {
    id: 'trial',
    title: 'Time Trial',
    steps: [
      step('trial-1', 'Earn a gold medal on a course', ['trial'], 'trial.gold', 1, 200),
      step('trial-2', 'Earn gold on all four courses', ['trial'], 'trial.gold', 4, 500, {
        finish: 'chrome',
      }),
    ],
  },
  {
    id: 'aim',
    title: 'Aim Training',
    steps: [step('aim-1', 'Score 25 in Flick', ['aim'], 'aim.flick', 25, 150)],
  },
];

export const ALL_CONTRACTS: readonly ContractLine[] = [...GUN_CONTRACTS, ...MODE_CONTRACTS];

/** The contract step whose reward is this gun skin or robot finish, if any. */
export function stepGiving(id: string): { line: ContractLine; step: ContractStep } | null {
  for (const line of ALL_CONTRACTS) {
    for (const s of line.steps) if (s.skin === id || s.finish === id) return { line, step: s };
  }
  return null;
}
