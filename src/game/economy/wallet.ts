import { ECONOMY } from './config';
import { readStore, writeStore, count } from './store';

/** One earning or purchase, newest first in the ledger. */
export interface LedgerEntry {
  /** ms since 1970. */
  at: number;
  amount: number;
  reason: string;
}

/** The Bolts account (locker milestone 2026-11-15). Local only: there are no accounts. */
export interface Wallet {
  balance: number;
  earned: number;
  spent: number;
  ledger: LedgerEntry[];
  /** Day-capped earnings: which day they count for and what was paid that day. */
  day: string;
  trialFinishes: number;
  aimRounds: number;
  firstWin: boolean;
  /** The one-time start credit was paid. */
  welcomed: boolean;
  /** Day of the last paid shop visit. */
  visitDay: string;
}

const KEY = 'kickflip.wallet.v1';
const MERGE_MS = 10 * 60 * 1000;

export function emptyWallet(): Wallet {
  return {
    balance: 0,
    earned: 0,
    spent: 0,
    ledger: [],
    day: '',
    trialFinishes: 0,
    aimRounds: 0,
    firstWin: false,
    welcomed: false,
    visitDay: '',
  };
}

export function sanitizeWallet(raw: unknown): Wallet {
  const w = emptyWallet();
  if (typeof raw !== 'object' || raw === null) return w;
  const r = raw as Record<string, unknown>;
  w.balance = count(r.balance);
  w.earned = count(r.earned);
  w.spent = count(r.spent);
  w.trialFinishes = count(r.trialFinishes);
  w.aimRounds = count(r.aimRounds);
  w.firstWin = r.firstWin === true;
  w.welcomed = r.welcomed === true;
  if (typeof r.visitDay === 'string') w.visitDay = r.visitDay;
  if (typeof r.day === 'string') w.day = r.day;
  if (Array.isArray(r.ledger)) {
    for (const e of r.ledger.slice(0, ECONOMY.ledgerSize)) {
      if (typeof e !== 'object' || e === null) continue;
      const x = e as Record<string, unknown>;
      if (typeof x.amount !== 'number' || !Number.isFinite(x.amount)) continue;
      w.ledger.push({
        at: count(x.at),
        amount: Math.round(x.amount),
        reason: typeof x.reason === 'string' ? x.reason.slice(0, 60) : '',
      });
    }
  }
  return w;
}

export function loadWallet(): Wallet {
  return sanitizeWallet(readStore(KEY));
}

/** Loads, changes and saves the wallet in one step. */
export function updateWallet(change: (w: Wallet) => void): Wallet {
  const w = loadWallet();
  change(w);
  writeStore(KEY, w);
  return w;
}

/** Starts a new day's caps when the day changed. */
export function rollDay(w: Wallet, day: string): void {
  if (w.day === day) return;
  w.day = day;
  w.trialFinishes = 0;
  w.aimRounds = 0;
  w.firstWin = false;
}

/** Books an earning (amounts <= 0 are ignored). */
export function credit(w: Wallet, amount: number, reason: string, at: number): void {
  if (!(amount > 0)) return;
  const a = Math.round(amount);
  w.balance += a;
  w.earned += a;
  // Kills (and repeated earnings) within 10 minutes share one line.
  const top = w.ledger[0];
  if (top && top.reason === reason && top.amount > 0 && at - top.at < MERGE_MS) {
    top.amount += a;
    top.at = at;
    return;
  }
  w.ledger.unshift({ at, amount: a, reason });
  w.ledger.length = Math.min(w.ledger.length, ECONOMY.ledgerSize);
}

/** Books a purchase; false (and nothing changes) when the balance does not cover it. */
export function debit(w: Wallet, amount: number, reason: string, at: number): boolean {
  const a = Math.round(amount);
  if (!(a > 0) || w.balance < a) return false;
  w.balance -= a;
  w.spent += a;
  w.ledger.unshift({ at, amount: -a, reason });
  w.ledger.length = Math.min(w.ledger.length, ECONOMY.ledgerSize);
  return true;
}

/** Bolts gained since `markBolts` (what a results screen shows). */
let roundStart = -1;

export function markBolts(): void {
  roundStart = loadWallet().earned;
}

export function boltsGained(): number {
  if (roundStart < 0) return 0;
  return Math.max(0, loadWallet().earned - roundStart);
}
