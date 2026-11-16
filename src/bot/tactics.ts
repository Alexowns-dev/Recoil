import { secondsToTicks, type BotDifficulty } from '../sim/config';
import type { Prng } from '../sim/prng';
import type { EntityState, Vec3 } from '../sim/types';
import { choosePlan, Plan, type FightStart } from './engage';
import { LAST_CALL, mendChance, mended, wantsMend } from './mend';
import type { BotMemory } from './memory';
import { inside, type KeepCircle, type Navigator } from './navigation';
import type { Personality } from './personality';

const REPLAN_TICKS = 30;
/** m around a guessed position it searches hidden spots. */
const SEARCH_RADIUS = 14;
/** Ticks without a fight after which the next one is a new gunfight (a new plan). */
const NEW_FIGHT = 6 * 60;
/** m within which a peek or flank finds cover to duck behind; further for a real retreat. */
const DUCK_COVER = 12;
const RETREAT_COVER = 16;
/** Ticks hidden before a flanker goes around, and before a leaving bot forgets the fight. */
const FLANK_HIDDEN = 20;
const LEAVE_HIDDEN = 60;
/** Ticks of shooting before a flanker or a leaving bot breaks off. */
const FLANK_AFTER = 30;
const LEAVE_AFTER = 18;

/** Why it is in retreat: hurt (the old fall-back), a peek's duck, a flank, healing, leaving. */
const Back = { hurt: 0, duck: 1, flank: 2, heal: 3, leave: 4 } as const;
type Back = (typeof Back)[keyof typeof Back];

/** What the bot is doing (M22). */
export const Mode = {
  /** Knows nothing: walks the arena on varied routes, glancing around. */
  roam: 0,
  /** Heard or lost the opponent: goes there (flanking), then checks hidden spots. */
  hunt: 1,
  /** Holds an angle toward where it expects the opponent. */
  hold: 2,
  /** Sees the opponent and has reacted: shoots, strafes, keeps its range. */
  fight: 3,
  /** Hurt: breaks line of sight, reloads, then holds. */
  retreat: 4,
} as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

/**
 * A bot's decisions (M22): which mode it is in (roam, hunt, hold, fight, retreat) and
 * where it walks for it. The bot itself turns this into aim and inputs.
 */
export class Tactics {
  mode: Mode = Mode.roam;
  personality: Personality;
  replanTicks = 0;
  private planVersion = -1;
  /** Mode at the last plan: choices below are rolled once per mode change or news. */
  private plannedMode: Mode = Mode.roam;
  /** m it keeps in this fight (rolled when the fight starts). */
  private fightRange = 10;
  /** This hunt takes a flank route (rolled on news). */
  private flank = false;
  private holdTicks = 0;
  private retreatRolled = false;
  /** Battle Royale: the second, last-call roll to break off and heal (bots-tougher). */
  private lastCallRolled = false;
  /** Its shield last tick (a shield that just broke sends it back to heal). */
  private lastShield = 0;
  private readonly searched: Uint8Array;
  /** Tick each waypoint was last in view: roaming checks the stale ones first. */
  private readonly viewed: Float64Array;
  private tick = 0;
  /**
   * Team Deathmatch (v3 M28): a point it roams toward (its lane's front), so a team spreads
   * over the lanes instead of meeting in the middle. Null: roam the whole arena.
   */
  pull: { x: number; z: number } | null = null;
  /** On a push (v3 M31): the pull outweighs everything else when it picks where to go. */
  pushing = false;
  /** A push began: the next roam plan drops the goal it walks to. */
  private repick = false;
  /** This gunfight's plan (bot milestone), rolled when it starts. */
  fightPlan: Plan = Plan.trade;
  /** Counts gunfights (tools count the plans by it). */
  engageId = 0;
  /** 0..1, set by the match: how careful its Battle Royale style is. */
  caution = 0;
  /** The circle it must stay in (Battle Royale zone), set by the bot; null: anywhere. */
  keep: Readonly<KeepCircle> | null = null;
  private readonly keepAt = { x: 0, y: 0, z: 0 };
  /** Why it is in retreat now. */
  back: Back = Back.hurt;
  private lastFight = -1e9;
  private fightTicks = 0;
  private hiddenTicks = 0;
  private peekTicks = 0;
  private duckTicks = 0;
  private pushRange = 5;
  /** The next hunt takes a flank route (after a flank's duck). */
  private forceFlank = false;
  private readonly start: FightStart = {
    me: null as unknown as EntityState,
    foe: null as unknown as EntityState,
    distance: 0,
    health: 0,
    foeHealth: 0,
    maxHealth: 1,
    cover: false,
    caution: 0,
  };

  constructor(
    private readonly nav: Navigator,
    private skill: BotDifficulty,
    private readonly memory: BotMemory,
    private readonly rng: Prng,
    personality: Personality,
  ) {
    this.personality = personality;
    this.searched = new Uint8Array(nav.count);
    this.viewed = new Float64Array(nav.count).fill(-1e9);
  }

  /** A new life: back to roaming with fresh routes. */
  reset(): void {
    this.mode = Mode.roam;
    this.replanTicks = 0;
    this.holdTicks = 0;
    this.retreatRolled = false;
    this.lastCallRolled = false;
    this.lastShield = 0;
    this.fightPlan = Plan.trade;
    this.lastFight = -1e9;
    this.forceFlank = false;
    this.searched.fill(0);
    this.viewed.fill(-1e9);
    this.nav.reroll(this.rng, this.personality.variety);
  }

  /** A new skill of the same level (Battle Royale talent floor). */
  setSkill(skill: BotDifficulty): void {
    this.skill = skill;
  }

  setPushing(on: boolean): void {
    this.pushing = on;
    this.repick = on;
    if (on) this.replanTicks = 0;
  }

  repull(): void {
    this.repick = true;
    if (this.mode === Mode.roam) this.replanTicks = 0;
  }

  /** Marks the waypoints in view from `meNode` as checked (every few ticks). */
  look(meNode: number, tick: number): void {
    this.tick = tick;
    if (tick % 10 !== 0) return;
    const nav = this.nav;
    for (let i = 0; i < nav.count; i++) if (nav.canSee(meNode, i)) this.viewed[i] = tick;
    this.viewed[meNode] = tick;
  }

  /** Replans on news, a mode change, an arrival or every half second. */
  update(
    me: EntityState,
    foe: EntityState,
    meNode: number,
    guess: Readonly<Vec3>,
    visible: boolean,
  ): void {
    const nav = this.nav;
    if (this.mode === Mode.hunt && nav.arrived(me.pos) && !visible) this.replanTicks = 0;
    if (this.mode === Mode.roam && nav.arrived(me.pos)) this.replanTicks = 0;
    if (--this.replanTicks <= 0 || this.memory.version !== this.planVersion) {
      this.plan(me, foe, meNode, guess);
    }
  }

  /** A new target (Brawl, Battle Royale): the next fight is a new one. */
  newTarget(): void {
    this.lastFight = -1e9;
  }

  /** It is breaking line of sight to heal or shield up (Battle Royale supplies). */
  get healing(): boolean {
    return this.mode === Mode.retreat && this.back === Back.heal;
  }

  /**
   * The mode for this tick. `maxHealth`: health plus the most shield it can carry.
   */
  decide(
    reacting: boolean,
    visible: boolean,
    me: EntityState,
    foe: EntityState,
    maxHp: number,
    maxHealth: number,
    magazine: number,
  ): void {
    const s = this.skill;
    const p = this.personality;
    const mem = this.memory;
    const empty = (me.ammo[me.weapon] as number) === 0 && magazine > 0;
    const shieldBroke = this.lastShield > 0 && me.shield <= 0;
    this.lastShield = me.shield;
    const mending = this.mode === Mode.retreat && this.back === Back.heal;
    // Battle Royale, out of its sight (ducked from a peek, holding, hunting, lost track) and
    // low: it mends at once, no roll (bots-tougher: these waited the match's 2.5 s quiet time).
    if (
      me.inventory &&
      !reacting &&
      !mending &&
      wantsMend(me, foe, maxHp, maxHealth, shieldBroke, false)
    ) {
      this.toRetreat(Back.heal);
    }
    if (reacting) {
      if (this.tick - this.lastFight > NEW_FIGHT) this.startFight(me, foe, maxHealth);
      this.lastFight = this.tick;
      this.fightTicks++;
      this.hiddenTicks = 0;
      if (me.inventory) {
        // Battle Royale (bots-tougher): low with a heal or shield at hand, it nearly always
        // breaks off at once to mend (a dying opponent is finished first); a failed roll gets
        // one more when it is nearly dead. Dry, it breaks off as before.
        if (!mending && wantsMend(me, foe, maxHp, maxHealth, shieldBroke)) {
          const roll = !this.retreatRolled || (!this.lastCallRolled && me.hp < maxHp * LAST_CALL);
          if (roll) {
            if (this.retreatRolled) this.lastCallRolled = true;
            this.retreatRolled = true;
            if (this.rng.next() < mendChance(s, p)) this.toRetreat(Back.heal);
          }
        } else if (!this.retreatRolled && empty) {
          this.retreatRolled = true;
          if (this.rng.next() < s.tactics * (1 - p.aggression * 0.5)) this.toRetreat(Back.heal);
        }
      } else if (!this.retreatRolled && (me.hp < maxHp * 0.4 || empty)) {
        // Hurt (or dry): a smart bot breaks line of sight and heals, decided once per fight.
        this.retreatRolled = true;
        if (this.rng.next() < s.tactics * (1 - p.aggression * 0.5)) this.toRetreat(Back.heal);
      }
      if (this.mode === Mode.retreat) return;
      this.mode = Mode.fight;
      const plan = this.fightPlan;
      if (plan === Plan.peek && this.fightTicks > this.peekTicks) this.toRetreat(Back.duck);
      else if (plan === Plan.flank && this.fightTicks > FLANK_AFTER) this.toRetreat(Back.flank);
      else if (plan === Plan.leave && this.fightTicks > LEAVE_AFTER) this.toRetreat(Back.leave);
      else if (plan === Plan.heal && me.hp + me.shield < maxHealth * 0.5) this.toRetreat(Back.heal);
      return;
    }
    if (this.mode === Mode.retreat) {
      this.hiddenTicks = visible ? 0 : this.hiddenTicks + 1;
      if (visible) return;
      this.endRetreat(me, maxHp, maxHealth, magazine);
      return;
    }
    if (!mem.known) {
      if (this.mode !== Mode.roam) this.searched.fill(0);
      this.mode = Mode.roam;
      return;
    }
    if (this.mode === Mode.fight) {
      // Lost sight: hold the angle a moment (long for a lurker), then go looking.
      this.startHold(this.rng.range(0.4, 1.1));
      return;
    }
    if (this.mode === Mode.hold) {
      if (--this.holdTicks <= 0) this.mode = Mode.hunt;
      return;
    }
    if (this.mode === Mode.roam) {
      // Heard something: a patient bot waits for it to come, an aggressive one goes.
      if (this.rng.next() < s.tactics * (1 - p.aggression)) this.startHold(0.6);
      else this.mode = Mode.hunt;
    }
  }

  /** A gunfight starts: its plan (see engage.ts). */
  private startFight(me: EntityState, foe: EntityState, maxHealth: number): void {
    const nav = this.nav;
    const rng = this.rng;
    this.engageId++;
    this.fightTicks = 0;
    this.retreatRolled = false;
    this.lastCallRolled = false;
    this.forceFlank = false;
    const f = this.start;
    f.me = me;
    f.foe = foe;
    f.distance = Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z);
    f.health = me.hp + me.shield;
    f.foeHealth = foe.hp + foe.shield;
    f.maxHealth = maxHealth;
    f.cover = nav.coverFrom(nav.nearest(foe.pos), me.pos, DUCK_COVER) >= 0;
    f.caution = this.caution;
    this.fightPlan = choosePlan(f, this.skill, this.personality, rng);
    this.peekTicks = secondsToTicks(rng.range(0.6, 1.5));
    this.pushRange = rng.range(3, 6);
  }

  private toRetreat(back: Back): void {
    this.mode = Mode.retreat;
    this.back = back;
    this.hiddenTicks = 0;
    this.duckTicks = secondsToTicks(this.rng.range(0.3, 0.7));
  }

  /** Out of sight in retreat: whether (and how) it comes back. */
  private endRetreat(me: EntityState, maxHp: number, maxHealth: number, magazine: number): void {
    const hidden = this.hiddenTicks;
    const full = (me.ammo[me.weapon] as number) >= magazine;
    switch (this.back) {
      case Back.duck:
        // A peek: back out after a moment, from a spot near (the hold, then the hunt).
        if (hidden >= this.duckTicks) {
          this.fightTicks = 0;
          this.peekTicks = secondsToTicks(this.rng.range(0.6, 1.5));
          this.startHold(this.rng.range(0.3, 0.7));
        }
        return;
      case Back.flank:
        if (hidden >= FLANK_HIDDEN) {
          // Around it goes; the next contact is fought out.
          this.fightPlan = Plan.trade;
          this.forceFlank = true;
          this.mode = Mode.hunt;
        }
        return;
      case Back.leave:
        if (hidden >= LEAVE_HIDDEN) {
          this.fightPlan = Plan.trade;
          this.memory.reset();
          this.mode = Mode.roam;
        }
        return;
      case Back.heal: {
        // Until healed and shielded as far as its supplies go (bots-tougher: it came back
        // with an empty shield before); outside a Battle Royale: reloaded.
        const healed = !me.inventory || mended(me, maxHp, maxHealth);
        if (healed && me.useItem < 0 && full) {
          this.fightPlan = Plan.trade;
          this.startHold(1);
        }
        return;
      }
      default:
        if (full) this.startHold(1);
    }
  }

  private startHold(scale: number): void {
    this.mode = Mode.hold;
    this.holdTicks = secondsToTicks(
      this.personality.holdTime *
        scale *
        (0.6 + this.skill.tactics * 0.6) *
        (1 - this.skill.aggression * 0.4),
    );
  }

  /** Picks the movement goal for the current mode. */
  private plan(me: EntityState, foe: EntityState, meNode: number, guess: Readonly<Vec3>): void {
    const nav = this.nav;
    const s = this.skill;
    const p = this.personality;
    const mem = this.memory;
    this.replanTicks = REPLAN_TICKS;
    // Decide once per mode change or news, not on every replan (no dithering).
    const fresh = this.mode !== this.plannedMode || mem.version !== this.planVersion;
    this.plannedMode = this.mode;
    this.planVersion = mem.version;
    if (fresh) {
      this.fightRange =
        this.rng.range(s.rangeMin, s.rangeMax) * p.rangeScale * (1 - s.aggression * 0.25);
      this.flank = this.forceFlank || this.rng.next() < p.flank * s.tactics;
      this.forceFlank = false;
    }
    switch (this.mode) {
      case Mode.fight: {
        // A spot at its range from the target, on its own side (not around the target); a
        // push goes in close.
        const range = this.fightPlan === Plan.push ? this.pushRange : this.fightRange;
        nav.setGoal(me.pos, nav.atRange(foe.pos, range, me.pos));
        break;
      }
      case Mode.retreat: {
        const threat = nav.nearest(mem.known ? guess : foe.pos);
        const reach =
          this.back === Back.duck || this.back === Back.flank ? DUCK_COVER : RETREAT_COVER;
        // Battle Royale: cover inside the zone only (bots-endgame: they backed out of the last
        // circles to heal and died there); none, then toward the zone's middle.
        const keep = this.keep;
        const cover = nav.coverFrom(threat, me.pos, reach, keep);
        let goal = cover >= 0 ? cover : nav.atRange(guess, 24, me.pos);
        if (cover < 0 && keep && !inside(nav.pos(goal), keep)) {
          this.keepAt.x = keep.x;
          this.keepAt.z = keep.z;
          goal = nav.nearest(this.keepAt);
        }
        nav.setGoal(me.pos, goal, threat);
        break;
      }
      case Mode.hunt: {
        const near = nav.nearest(guess);
        const close = Math.hypot(guess.x - me.pos.x, guess.z - me.pos.z) < 4;
        let goal = near;
        if (close || this.searched[near]) {
          // Nobody where it guessed: check the hidden spots around it.
          this.searched[near] = 1;
          goal = nav.searchSpot(guess, SEARCH_RADIUS, meNode, this.searched, this.rng.next());
          if (goal < 0) {
            mem.reset();
            this.mode = Mode.roam;
            this.planRoam(me, meNode, this.tick);
            break;
          }
          this.searched[goal] = 1;
        }
        nav.setGoal(me.pos, goal, this.flank ? near : -1);
        break;
      }
      case Mode.roam:
        this.planRoam(me, meNode, this.tick);
        break;
      case Mode.hold:
        break;
    }
  }

  /**
   * A spot some way off, scored like a player choosing where to go: one it has not had
   * in view for a while (checking corners), one that overlooks much of the arena, closer
   * to the middle rather than out at the edge. Best of a few random picks, so routes vary.
   */
  private planRoam(me: EntityState, meNode: number, tick: number): void {
    const nav = this.nav;
    const keep = nav.currentGoal >= 0 && nav.currentGoal !== meNode && !nav.arrived(me.pos);
    if (keep && !this.repick) return;
    this.repick = false;
    let best = -1;
    let bestScore = -Infinity;
    for (let tries = 0; tries < 12; tries++) {
      const goal = Math.floor(this.rng.next() * nav.count);
      const at = nav.pos(goal);
      if (Math.hypot(at.x - me.pos.x, at.z - me.pos.z) < 8) continue;
      const stale = Math.min(20, (tick - (this.viewed[goal] as number)) / 60);
      const centre = this.pull
        ? Math.hypot(at.x - this.pull.x, at.z - this.pull.z) * (this.pushing ? 2 : 0.6)
        : Math.hypot(at.x, at.z) * 0.15;
      const score = stale * 0.5 + nav.overlook(goal) * 10 - centre + this.rng.next();
      if (score > bestScore) {
        bestScore = score;
        best = goal;
      }
    }
    nav.setGoal(me.pos, best >= 0 ? best : Math.floor(this.rng.next() * nav.count));
  }
}
