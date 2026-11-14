/**
 * Survival statistics for whole Battle Royale matches (`npm run royales`, bots-tougher):
 * - Low moments: a hit by another fighter (not the zone) leaves a fighter below half its health plus shield (or under 50
 *   health) while it carries a supply that would help. How often it starts a heal or shield within
 *   5 s, how long that takes, and how often it dies first.
 * - Talent of the last fighters: where the last 3 and the winner rank among the match's
 *   talents (src/bot/talent.ts); by chance the last 3 come from the top third 33 % of the time.
 * - Shots that hit a fighter, while more than 10 are left and once 5 or fewer are (the
 *   endgame talent floor should show there).
 */
import { pickSupply } from '../src/game/modes/royaleSupplies';
import { SimEventKind, type EntityState } from '../src/sim/types';
import type { World } from '../src/sim/world';

/** Ticks within which a heal counts as quick. */
const QUICK = 5 * 60;

export class SurvivalStats {
  /** Per entity: tick its low moment began (-1: none open). */
  private lowSince: number[] = [];
  private outAt: number[] = [];
  private lastHealth: number[] = [];
  private delays: number[] = [];
  private moments = 0;
  private diedLow = 0;
  /** Supplies finished (heals and shields that took effect). */
  done = 0;
  private readonly foeHit = new Set<number>();
  /** Shots and hits on fighters: early (over 10 left) and late (5 or fewer). */
  private readonly shots = [0, 0];
  private readonly hits = [0, 0];
  /** Per match: talent percentiles (0 worst .. 1 best) of the last 3, and of the winner. */
  private last3: number[] = [];
  private winners: number[] = [];
  /** Per match: rank correlation of talent and placement (1: the better always lasts longer). */
  private rhos: number[] = [];

  /** Before each match. */
  start(fighters: number): void {
    this.lowSince = new Array<number>(fighters).fill(-1);
    this.outAt = new Array<number>(fighters).fill(Infinity);
    this.lastHealth = new Array<number>(fighters).fill(Infinity);
  }

  /** After each tick. */
  observe(world: World, alive: number): void {
    const phase = alive > 10 ? 0 : alive <= 5 ? 1 : -1;
    if (phase >= 0) {
      for (let i = 0; i < world.shotCount; i++) {
        const shot = world.shots[i];
        if (!shot || shot.pierced) continue;
        this.shots[phase] = (this.shots[phase] ?? 0) + 1;
        if (shot.hitEntity >= 0) this.hits[phase] = (this.hits[phase] ?? 0) + 1;
      }
    }
    const config = world.config;
    const maxHp = config.weapon.maxHp;
    const half = (maxHp + config.rules.royaleMaxShield) / 2;
    this.foeHit.clear();
    for (let i = 0; i < world.eventCount; i++) {
      const ev = world.events[i];
      if (ev?.kind === SimEventKind.damage && ev.other >= 0 && ev.other !== ev.entity)
        this.foeHit.add(ev.entity);
    }
    for (let e = 0; e < world.entities.length; e++) {
      const ent = world.entities[e] as EntityState;
      const since = this.lowSince[e] ?? -1;
      const health = ent.hp + ent.shield;
      const hit = health < (this.lastHealth[e] ?? Infinity) && this.foeHit.has(e);
      this.lastHealth[e] = health;
      if (!ent.alive) {
        if (this.outAt[e] === Infinity) this.outAt[e] = world.tick;
        if (since >= 0) this.diedLow++;
        this.lowSince[e] = -1;
        continue;
      }
      if (since >= 0) {
        if (ent.useItem >= 0) {
          this.delays.push(world.tick - since);
          this.lowSince[e] = -1;
        } else if (ent.hp + ent.shield >= half && ent.hp >= 50) this.lowSince[e] = -1;
        continue;
      }
      const low = health < half || ent.hp < 50;
      if (
        hit &&
        low &&
        ent.useItem < 0 &&
        (pickSupply(ent, false, config.rules, maxHp) >= 0 ||
          pickSupply(ent, true, config.rules, maxHp) >= 0)
      ) {
        this.lowSince[e] = world.tick;
        this.moments++;
      }
    }
  }

  /** After each match: ranks the last fighters by talent. */
  finish(talents: readonly number[]): void {
    const order = talents.map((_, e) => e).sort((a, b) => (talents[a] ?? 0) - (talents[b] ?? 0));
    const pct = (e: number): number => order.indexOf(e) / Math.max(1, order.length - 1);
    const byOut = talents
      .map((_, e) => e)
      .sort((a, b) => (this.outAt[b] ?? 0) - (this.outAt[a] ?? 0));
    for (const e of byOut.slice(0, 3)) this.last3.push(pct(e));
    this.winners.push(pct(byOut[0] as number));
    // Spearman: talent rank against placement rank (ties in the out tick get the same place).
    const n = talents.length;
    const place = new Array<number>(n);
    byOut.forEach((e, i) => (place[e] = n - 1 - i));
    let d2 = 0;
    for (let e = 0; e < n; e++) d2 += (order.indexOf(e) - (place[e] as number)) ** 2;
    this.rhos.push(1 - (6 * d2) / (n * (n * n - 1)));
  }

  report(): string {
    const d = [...this.delays].sort((a, b) => a - b);
    const quick = d.filter((x) => x <= QUICK).length;
    const med = d.length ? ((d[Math.floor(d.length / 2)] as number) / 60).toFixed(1) : '-';
    const n = Math.max(1, this.moments);
    const top = this.last3.filter((p) => p >= 2 / 3).length;
    const mean = (xs: number[]): string =>
      xs.length ? ((100 * xs.reduce((a, b) => a + b, 0)) / xs.length).toFixed(0) : '-';
    return [
      `supplies finished ${this.done}; low moments with a supply at hand ${this.moments}: heal or shield started within 5 s ${Math.round((100 * quick) / n)} %, at all ${Math.round((100 * d.length) / n)} % (median ${med} s), died first ${Math.round((100 * this.diedLow) / n)} %`,
      `talent percentile (0 worst, 100 best): last 3 mean ${mean(this.last3)}, from the top third ${Math.round((100 * top) / Math.max(1, this.last3.length))} %; winners mean ${mean(this.winners)}; talent-placement rank correlation ${(this.rhos.reduce((a, b) => a + b, 0) / Math.max(1, this.rhos.length)).toFixed(2)}`,
      `shots that hit a fighter: over 10 left ${this.rate(0)}, 5 or fewer left ${this.rate(1)}`,
    ].join('\n');
  }

  private rate(phase: number): string {
    const n = this.shots[phase] ?? 0;
    return n ? `${Math.round((100 * (this.hits[phase] ?? 0)) / n)} % of ${n}` : '-';
  }
}
