import { secondsToTicks, type BotDifficulty } from '../sim/config';
import type { Prng } from '../sim/prng';
import type { EntityState, Vec3 } from '../sim/types';
import type { BotMemory } from './memory';
import type { Navigator } from './navigation';
import type { Personality } from './personality';

const REPLAN_TICKS = 30;
/** m around a guessed position it searches hidden spots. */
const SEARCH_RADIUS = 14;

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

  constructor(
    private readonly nav: Navigator,
    private readonly skill: BotDifficulty,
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
    this.searched.fill(0);
    this.viewed.fill(-1e9);
    this.nav.reroll(this.rng, this.personality.variety);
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

  /** The mode for this tick. */
  decide(
    reacting: boolean,
    visible: boolean,
    me: EntityState,
    maxHp: number,
    magazine: number,
  ): void {
    const s = this.skill;
    const p = this.personality;
    const mem = this.memory;
    const empty = (me.ammo[me.weapon] as number) === 0 && magazine > 0;
    if (reacting) {
      // Hurt (or dry): a smart bot breaks line of sight, decided once per life.
      if (!this.retreatRolled && (me.hp < maxHp * 0.4 || empty)) {
        this.retreatRolled = true;
        if (this.rng.next() < s.tactics * (1 - p.aggression * 0.5)) this.mode = Mode.retreat;
      }
      if (this.mode !== Mode.retreat) this.mode = Mode.fight;
      return;
    }
    if (this.mode === Mode.retreat && !visible && (me.ammo[me.weapon] as number) >= magazine) {
      this.startHold(1);
      return;
    }
    if (this.mode === Mode.retreat) return;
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
      this.flank = this.rng.next() < p.flank * s.tactics;
    }
    switch (this.mode) {
      case Mode.fight: {
        // A spot at its range from the target, on its own side (not around the target).
        nav.setGoal(me.pos, nav.atRange(foe.pos, this.fightRange, me.pos));
        break;
      }
      case Mode.retreat: {
        const threat = nav.nearest(mem.known ? guess : foe.pos);
        const cover = nav.coverFrom(threat, me.pos, 16);
        nav.setGoal(me.pos, cover >= 0 ? cover : nav.atRange(guess, 24, me.pos), threat);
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
