import { ALL_CONTRACTS, type ContractLine, type ContractStep } from './contracts';
import { count, readStore, writeStore } from './store';

/** Counters and claimed steps of the contracts (locker milestone 2026-11-15). */
export interface ContractState {
  counters: Record<string, number>;
  /** Step ids whose reward was paid. */
  claimed: string[];
  /** Best medal paid out per course key (medal Bolts are once per kind and course). */
  medals: Record<string, string>;
}

/** Counters worked out from older records (wins, medals, aim bests): they count back. */
export type Derived = Readonly<Record<string, number>>;

const KEY = 'kickflip.contracts.v1';

export function emptyContracts(): ContractState {
  return { counters: {}, claimed: [], medals: {} };
}

export function sanitizeContracts(raw: unknown): ContractState {
  const s = emptyContracts();
  if (typeof raw !== 'object' || raw === null) return s;
  const r = raw as Record<string, unknown>;
  if (typeof r.counters === 'object' && r.counters !== null) {
    for (const [k, v] of Object.entries(r.counters as Record<string, unknown>)) {
      const n = count(v);
      if (n > 0 && k !== '__proto__') s.counters[k] = n;
    }
  }
  if (Array.isArray(r.claimed)) {
    s.claimed = [...new Set(r.claimed.filter((v): v is string => typeof v === 'string'))];
  }
  if (typeof r.medals === 'object' && r.medals !== null) {
    for (const [k, v] of Object.entries(r.medals as Record<string, unknown>)) {
      if (typeof v === 'string' && k !== '__proto__') s.medals[k] = v;
    }
  }
  return s;
}

export function loadContracts(): ContractState {
  return sanitizeContracts(readStore(KEY));
}

export function saveContracts(s: ContractState): void {
  writeStore(KEY, s);
}

export function bump(s: ContractState, counter: string, by = 1): void {
  s.counters[counter] = (s.counters[counter] ?? 0) + by;
}

export function stepValue(s: ContractState, derived: Derived, step: ContractStep): number {
  return Math.max(s.counters[step.counter] ?? 0, derived[step.counter] ?? 0);
}

/** How far a line is: the index of its first unclaimed step (steps.length when done). */
export function lineStage(s: ContractState, line: ContractLine): number {
  const i = line.steps.findIndex((st) => !s.claimed.includes(st.id));
  return i < 0 ? line.steps.length : i;
}

export interface Completion {
  line: ContractLine;
  step: ContractStep;
  /** 1-based position of the step in its line. */
  index: number;
}

/**
 * Claims every step that is done, in order per line (a later step pays only after the ones
 * before it). Each step pays once. Returns what was claimed now.
 */
export function settle(s: ContractState, derived: Derived): Completion[] {
  const done: Completion[] = [];
  for (const line of ALL_CONTRACTS) {
    for (let i = 0; i < line.steps.length; i++) {
      const st = line.steps[i] as ContractStep;
      if (s.claimed.includes(st.id)) continue;
      if (stepValue(s, derived, st) < st.goal) break;
      s.claimed.push(st.id);
      done.push({ line, step: st, index: i + 1 });
    }
  }
  return done;
}
