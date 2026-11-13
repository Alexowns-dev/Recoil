/**
 * Fight statistics for whole Battle Royale matches (`npm run royales`): for every kill, how
 * long the victim lived from the first hit of that fight (no hit for 5 s starts a new one),
 * how many attackers hit it in that time (third parties), whether it saw its first attacker
 * coming and shot back, the killer's gun and tier and the distance.
 */
import type { Bot } from '../src/bot/bot';
import { PLAN_NAMES } from '../src/bot/engage';
import { visibleHeight } from '../src/bot/perception';
import { SimEventKind, type EntityState } from '../src/sim/types';
import type { World } from '../src/sim/world';

/** Ticks without a hit after which the next hit starts a new fight. */
const QUIET = 5 * 60;
const GUN = ['pistol', 'sniper', 'smg', 'knife'];

interface Exposure {
  start: number;
  last: number;
  attackers: Set<number>;
  aware: boolean;
  shotBack: boolean;
  health: number;
}

export interface Kill {
  ttk: number;
  attackers: number;
  aware: boolean;
  shotBack: boolean;
  gun: string;
  tier: number;
  distance: number;
  health: number;
  /** The killer carried a sniper / an SMG with rounds. */
  hadSniper: boolean;
  hadSmg: boolean;
}

export class FightStats {
  readonly kills: Kill[] = [];
  private readonly open = new Map<number, Exposure>();
  /** Gunfight plans the bots chose (src/bot/engage.ts), and each bot's last fight count. */
  private readonly planCount = PLAN_NAMES.map(() => 0);
  private readonly seen = new Map<Bot, number>();
  /** Heals and shields started. */
  supplies = 0;

  /** After each tick: which bots started a new gunfight, and with which plan. */
  observePlans(bots: readonly (Bot | null)[]): void {
    for (const b of bots) {
      if (!b) continue;
      const id = b.engageId;
      if (id !== (this.seen.get(b) ?? 0)) {
        this.seen.set(b, id);
        this.planCount[b.fightPlan] = (this.planCount[b.fightPlan] ?? 0) + 1;
      }
    }
  }

  /** The plans' shares. */
  plans(): string {
    const total = this.planCount.reduce((a, b) => a + b, 0) || 1;
    return `${total} gunfights; plans: ${PLAN_NAMES.map((n, i) => `${n} ${Math.round((100 * (this.planCount[i] ?? 0)) / total)} %`).join(', ')}; supplies used ${this.supplies}`;
  }

  /** After each tick: the tick's shots, damage and kills. */
  observe(world: World): void {
    for (let i = 0; i < world.shotCount; i++) {
      const s = world.shots[i];
      if (!s || s.pierced) continue;
      const x = this.open.get(s.shooter);
      if (x) x.shotBack = true;
    }
    for (let i = 0; i < world.eventCount; i++) {
      const ev = world.events[i];
      if (!ev || ev.other < 0 || ev.other === ev.entity) continue;
      if (ev.kind === SimEventKind.damage) {
        let x = this.open.get(ev.entity);
        if (!x || world.tick - x.last > QUIET) {
          const me = world.entities[ev.entity] as EntityState;
          const foe = world.entities[ev.other] as EntityState;
          const seen = visibleHeight(me, foe, 1.2, world.dynamic.solids, world.config) >= 0;
          const toFoe = Math.atan2(-(foe.pos.x - me.pos.x), -(foe.pos.z - me.pos.z));
          const off = Math.abs(Math.atan2(Math.sin(toFoe - me.yaw), Math.cos(toFoe - me.yaw)));
          x = {
            start: world.tick,
            last: world.tick,
            attackers: new Set(),
            aware: seen && off < Math.PI / 3,
            shotBack: false,
            health: me.hp + me.shield + ev.value,
          };
          this.open.set(ev.entity, x);
        }
        x.last = world.tick;
        x.attackers.add(ev.other);
      } else if (ev.kind === SimEventKind.kill) {
        const x = this.open.get(ev.entity);
        const me = world.entities[ev.entity] as EntityState;
        const foe = world.entities[ev.other] as EntityState;
        this.open.delete(ev.entity);
        if (!x) continue;
        this.kills.push({
          ttk: (world.tick - x.start) / 60,
          attackers: x.attackers.size,
          aware: x.aware,
          shotBack: x.shotBack,
          gun: GUN[foe.weapon] ?? '?',
          tier: foe.tiers[foe.weapon] ?? 0,
          distance: Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z),
          health: x.health,
          hadSniper: foe.slotWeapons.includes(1),
          hadSmg: foe.slotWeapons.includes(2),
        });
      }
    }
  }

  /** A short report over all kills seen so far. */
  report(): string {
    const k = this.kills;
    if (k.length === 0) return 'no kills';
    const pct = (f: (x: Kill) => boolean): string =>
      `${Math.round((100 * k.filter(f).length) / k.length)} %`;
    const ttks = k.map((x) => x.ttk).sort((a, b) => a - b);
    const q = (p: number): string => (ttks[Math.floor(p * (ttks.length - 1))] as number).toFixed(1);
    const guns = GUN.map((g) => `${g} ${pct((x) => x.gun === g)}`).join(', ');
    const tiers = [0, 1, 2].map(
      (t) => `${['grey', 'blue', 'gold'][t]} ${pct((x) => x.tier === t)}`,
    );
    const dist = k.map((x) => x.distance).sort((a, b) => a - b);
    const d = (p: number): string => (dist[Math.floor(p * (dist.length - 1))] as number).toFixed(0);
    const full = k.filter((x) => x.health >= 90);
    const fullTtk = full.map((x) => x.ttk).sort((a, b) => a - b);
    const fq = (p: number): string =>
      fullTtk.length ? (fullTtk[Math.floor(p * (fullTtk.length - 1))] as number).toFixed(1) : '-';
    const fullPct = (f: (x: Kill) => boolean): string =>
      `${Math.round((100 * full.filter(f).length) / Math.max(1, full.length))} %`;
    const hp = k.map((x) => x.health).sort((a, b) => a - b);
    const h = (p: number): string => (hp[Math.floor(p * (hp.length - 1))] as number).toFixed(0);
    return [
      `health at a fight's first hit: p25 ${h(0.25)}, median ${h(0.5)}, p75 ${h(0.75)}; killed by the first hit ${pct((x) => x.ttk === 0)}`,
      `full-health victims (90+ at the first hit, ${full.length}): median first hit -> kill ${fq(0.5)} s, dead within 1 s ${fullPct((x) => x.ttk <= 1)}, within 2 s ${fullPct((x) => x.ttk <= 2)}`,
      `${k.length} kills. Time from a fight's first hit to the kill: p25 ${q(0.25)} s, median ${q(0.5)} s, p75 ${q(0.75)} s`,
      `dead within 1 s of the first hit ${pct((x) => x.ttk <= 1)}, within 2 s ${pct((x) => x.ttk <= 2)}; over 100 health at the first hit: ${pct((x) => x.health > 100)}`,
      `victim saw its attacker coming ${pct((x) => x.aware)}, shot back ${pct((x) => x.shotBack)}, hit by 2+ attackers ${pct((x) => x.attackers >= 2)}`,
      `killer carried a sniper ${pct((x) => x.hadSniper)}, an SMG ${pct((x) => x.hadSmg)}; pistol kills beyond 15 m with a sniper on the back ${pct((x) => x.gun === 'pistol' && x.hadSniper && x.distance > 15)}, within 9 m with an SMG ${pct((x) => x.gun === 'pistol' && x.hadSmg && x.distance < 9)}`,
      `kill distance p25 ${d(0.25)} m, median ${d(0.5)} m, p75 ${d(0.75)} m; guns: ${guns}; tiers: ${tiers.join(', ')}`,
    ].join('\n');
  }
}
