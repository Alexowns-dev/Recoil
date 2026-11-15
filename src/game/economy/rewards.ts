import { WeaponId, type BotLevel } from '../../sim/config';
import { loadAimBest } from '../modes/aimTraining';
import { loadProfile } from '../profile';
import { goldMedals } from '../unlocks';
import { gunKey, robotKey } from './catalog';
import { ECONOMY } from './config';
import {
  bump,
  loadContracts,
  saveContracts,
  settle,
  type Completion,
  type Derived,
} from './contractProgress';
import type { ModeTag } from './contracts';
import { updateLoadout, grant } from './loadout';
import { dayKey } from './store';
import { boltsGained, credit, markBolts, rollDay, updateWallet, type Wallet } from './wallet';

/** The mode being played, set by the game when a mode starts (null: menu, practice). */
let mode: ModeTag | null = null;
let clock = (): number => Date.now();
/** Kills this match per gun, and this life per gun. */
const matchKills = [0, 0, 0, 0];
const lifeKills = [0, 0, 0, 0];

const FIGHTS: readonly ModeTag[] = ['duel', 'brawl', 'tdm', 'royale', 'online'];

/** Called with each finished contract step (the HUD shows a toast) and each match's Bolts. */
export const rewardEvents: {
  onStep: ((c: Completion) => void) | null;
  onMatch: ((bolts: number) => void) | null;
} = { onStep: null, onMatch: null };

/** Contract steps finished since markRewards (the results screen lists them). */
export const roundSteps: Completion[] = [];

/** A round starts: results count Bolts and steps from here. */
export function markRewards(): void {
  markBolts();
  roundSteps.length = 0;
}

export function setRewardMode(m: ModeTag | null): void {
  mode = m;
  resetMatch();
  markRewards();
}

export function rewardMode(): ModeTag | null {
  return mode;
}

/** Tests only: a fixed clock. */
export function setRewardClock(now: () => number): void {
  clock = now;
}

function resetMatch(): void {
  matchKills.fill(0);
  lifeKills.fill(0);
}

/** Counters that older records already know (they count back, see `contracts.ts`). */
export function derivedCounters(): Derived {
  const p = loadProfile();
  const arenas = ['duel-1', 'duel-2', 'duel-3'].filter((id) => p.insaneArenas.includes(id));
  return {
    'duel.hard': p.wins.hard + p.wins.insane,
    'duel.insane': p.wins.insane,
    'duel.arenas': arenas.length,
    'trial.gold': goldMedals(),
    'aim.flick': loadAimBest('flick') ?? 0,
  };
}

/** Changes counters and the wallet together, then pays every contract step now done. */
function book(change: (bumpBy: (counter: string, by?: number) => void, w: Wallet) => void): void {
  const at = clock();
  const contracts = loadContracts();
  let done: Completion[] = [];
  updateWallet((w) => {
    rollDay(w, dayKey(new Date(at)));
    change((counter, by = 1) => bump(contracts, counter, by), w);
    done = settle(contracts, derivedCounters());
    for (const c of done) credit(w, c.step.bolts, `Contract: ${c.line.title} ${c.index}`, at);
  });
  saveContracts(contracts);
  if (done.length === 0) return;
  updateLoadout((l) => {
    for (const c of done) {
      if (c.step.skin && c.line.gun !== undefined) grant(l, gunKey(c.step.skin, c.line.gun));
      if (c.step.finish) grant(l, robotKey(c.step.finish));
    }
  });
  for (const c of done) {
    roundSteps.push(c);
    rewardEvents.onStep?.(c);
  }
}

export interface KillInfo {
  gun: WeaponId;
  head: boolean;
  /** Meters between the killer's and the victim's feet. */
  distance: number;
  /** The killer was off the ground. */
  air: boolean;
  /** The killer stood behind the victim. */
  behind: boolean;
}

/** The player killed an opponent (a bot or a person; never a dummy). */
export function noteKill(k: KillInfo): void {
  if (!mode || !FIGHTS.includes(mode)) return;
  const g = k.gun;
  matchKills[g] = (matchKills[g] ?? 0) + 1;
  lifeKills[g] = (lifeKills[g] ?? 0) + 1;
  book((b, w) => {
    b(`kills.${g}`);
    if (k.head) b(`head.${g}`);
    if (k.air) b(`air.${g}`);
    if (k.distance >= ECONOMY.longShot) b(`far.${g}`);
    if (k.behind) b(`behind.${g}`);
    if (mode === 'royale') b(`royale.${g}`);
    if (g === WeaponId.smg && lifeKills[g] === 3) b('life3.2');
    if (g === WeaponId.knife && matchKills[g] === 2) b('knife2');
    credit(w, ECONOMY.kill + (k.head ? ECONOMY.headshotKill : 0), 'Kills', clock());
  });
}

/** The player died: a new life starts. */
export function noteDeath(): void {
  lifeKills.fill(0);
}

export interface MatchResult {
  mode: 'duel' | 'brawl' | 'tdm' | 'royale' | 'online';
  /** Duel, TDM, online: won. Brawl and Battle Royale: 0-based place. */
  won?: boolean;
  place?: number;
  /** The bot level of the match (duel, Brawl, online bot rooms). */
  botLevel?: BotLevel | null;
  /** Online against a person (not a server bot). */
  vsHuman?: boolean;
}

/** Bolts a finished match pays (first win of the day not included). */
export function matchBolts(r: MatchResult): number {
  const E = ECONOMY;
  const place = r.place ?? -1;
  switch (r.mode) {
    case 'duel':
      return E.matchPlayed + (r.won && r.botLevel ? E.duelWin[r.botLevel] : 0);
    case 'brawl':
      return E.matchPlayed + (E.brawlPlace[place] ?? 0);
    case 'tdm':
      return E.matchPlayed + (r.won ? E.tdmWin : 0);
    case 'royale':
      return (
        E.matchPlayed +
        (place === 0
          ? E.royaleWin
          : place >= 0 && place < 3
            ? E.royaleTop3
            : place >= 0 && place < 10
              ? E.royaleTop10
              : 0)
      );
    case 'online':
      if (r.vsHuman) return E.onlinePlayed + (r.won ? E.onlineWin : 0);
      return E.matchPlayed + (r.won && r.botLevel ? E.duelWin[r.botLevel] : 0);
  }
}

const MATCH_NAMES: Record<MatchResult['mode'], string> = {
  duel: 'Duel',
  brawl: 'Brawl',
  tdm: 'Team Deathmatch',
  royale: 'Battle Royale',
  online: 'Online duel',
};

/** A fight mode's match ended (call after the profile counted the win). */
export function noteMatch(r: MatchResult): void {
  const place = r.place ?? -1;
  const won = r.won === true || place === 0;
  const kills = [...matchKills];
  resetMatch();
  book((b, w) => {
    const at = clock();
    credit(w, matchBolts(r), MATCH_NAMES[r.mode], at);
    if (won && !w.firstWin) {
      w.firstWin = true;
      credit(w, ECONOMY.firstWinOfDay, 'First win of the day', at);
    }
    if (r.mode === 'brawl' && place >= 0 && place < 3) b('brawl.top3');
    if (r.mode === 'brawl' && place === 0 && (r.botLevel === 'hard' || r.botLevel === 'insane')) {
      b('brawl.winHard');
    }
    if (r.mode === 'tdm' && won) b('tdm.wins');
    if (r.mode === 'tdm' && won && (kills[WeaponId.smg] ?? 0) >= 8) b('tdmSmg8');
    if (r.mode === 'royale' && place >= 0 && place < 10) b('royale.top10');
    if (r.mode === 'royale' && place >= 0 && place < 3) b('royale.top3');
    if (r.mode === 'royale' && place === 0) b('royale.win');
    const placed =
      (r.mode === 'brawl' && place >= 0 && place < 3) ||
      (r.mode === 'royale' && place >= 0 && place < 10);
    if (placed && (kills[WeaponId.pistol] ?? 0) >= 3) b('pistolPlace');
    if (r.mode === 'online') b('online.played');
    if (r.mode === 'online' && won && r.vsHuman) b('online.winHuman');
  });
  rewardEvents.onMatch?.(boltsGained());
}

/** A time trial run reached the finish (`medal`: what this run earned). */
export function noteTrial(course: string, medal: string | null): void {
  const contracts = loadContracts();
  const order = ['bronze', 'silver', 'gold'];
  const had = order.indexOf(contracts.medals[course] ?? '');
  const got = medal ? order.indexOf(medal) : -1;
  if (got > had) {
    contracts.medals[course] = medal as string;
    saveContracts(contracts);
  }
  book((_b, w) => {
    const at = clock();
    if (w.trialFinishes < ECONOMY.trialFinishesPerDay) {
      w.trialFinishes++;
      credit(w, ECONOMY.trialFinish, 'Time trial', at);
    }
    for (let i = had + 1; i <= got; i++) {
      const kind = order[i] as string;
      credit(w, ECONOMY.medal[kind] ?? 0, `First ${kind} medal`, at);
    }
  });
}

/** An aim training round ended. */
export function noteAimRound(): void {
  book((_b, w) => {
    if (w.aimRounds >= ECONOMY.aimRoundsPerDay) return;
    w.aimRounds++;
    credit(w, ECONOMY.aimRound, 'Aim training', clock());
  });
}

/** The first look into the shop on a day pays `ECONOMY.dailyVisit` once; returns what it paid. */
export function claimDailyVisit(day: string): number {
  let paid = 0;
  updateWallet((w) => {
    if (w.visitDay === day) return;
    w.visitDay = day;
    paid = ECONOMY.dailyVisit;
    credit(w, paid, 'Daily shop visit', clock());
  });
  return paid;
}

/** The one-time start credit: 500, plus 25 per level for players from before. */
export function welcome(level: number): void {
  updateWallet((w) => {
    if (w.welcomed) return;
    w.welcomed = true;
    const extra = level > 1 ? level * ECONOMY.welcomePerLevel : 0;
    credit(w, ECONOMY.welcome + extra, 'Welcome credit', clock());
  });
}
