import { secondsToTicks, WeaponId, type BotDifficulty } from '../sim/config';
import { adsFraction, gunOf } from '../sim/gun';
import { createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import { Prng } from '../sim/prng';
import {
  Buttons,
  selectWeaponBits,
  WEAPON_SELECT_MASK,
  type DuelDef,
  type EntityState,
  type InputCmd,
} from '../sim/types';
import type { World } from '../sim/world';
import { BotAim } from './aim';
import { Fighter } from './fight';
import { groundAhead, keepOnGround, moveAxes, safeAround } from './ground';
import { BotMemory } from './memory';
import { Navigator, type KeepCircle } from './navigation';
import { GUN_SLOTS, slotFor } from '../sim/inventory';
import { eyeOf, visibleHeight } from './perception';
import { personalityNamed, pickWeapon, rollPersonality, type Personality } from './personality';
import { Mode, Tactics } from './tactics';
import { Plan } from './engage';
import { ClimbPhase, Climber } from './climb';
import { findPerches } from './perches';
import { Unstuck } from './unstuck';

const DEG = Math.PI / 180;

/** Gun kinds a fighter with an inventory can shoot now (rounds loaded or in reserve), and the knife. */
function armedMask(me: EntityState): number {
  let mask = 1 << WeaponId.knife;
  for (let s = 0; s < GUN_SLOTS; s++) {
    const w = me.slotWeapons[s] as number;
    if (w < 0) continue;
    const loaded = s === me.slot ? (me.ammo[w] as number) : (me.slotAmmo[s] as number);
    if (loaded > 0 || (me.reserve[w] ?? 0) > 0) mask |= 1 << w;
  }
  return mask;
}
/** m from an errand's spot inside which a bot walks straight at it. */
const ERRAND_STRAIGHT = 3;
/** m from a direct errand's spot inside which a bot stands still (see `errandDirect`). */
const ERRAND_THERE = 0.6;
/** Ticks an errand walk may be set aside before its way is planned again. */
const ERRAND_STALE = 30;
/** Ticks of target positions kept for the tracking lag and the read of its velocity. */
const HISTORY = 40;
/** Ticks over which it reads the target's velocity. */
const READ_SPAN = 6;
/** Ticks a bot holds crouch for one of its rare slides. */
const SLIDE_HOLD = 24;
/** m/s it needs before it slides (slides start at 6.6 m/s, sprint is 7.4). */
const SLIDE_SPEED = 7;
/** Ticks a new weapon choice must hold before it switches (no flip-flopping at a border). */
const SWITCH_PATIENCE = 30;
/** s a sniper holds its scope still before the shot (v3 M29: no instant flick shots). */
const SCOPE_STEADY = 0.25;
/** m: reactions slow down with distance, by this much more per meter (capped at +80 %). */
const REACT_PER_M = 1 / 60;
/** m/s: a target faster than this (or in the air) is hard to track. */
const FAST_TARGET = 9;
/**
 * m: further than this from its opponent, a Battle Royale bot breaking off to heal turns and
 * sprints for cover; closer it shoots back while it backs off (bots-tougher: backing off
 * while shooting it could not sprint, and a third died on the way). The same when the zone
 * hurts it: it sprints in (bots-endgame: in finals they side-stepped in at a walk and died).
 */
const RUN_FOR_COVER = 10;
/** Aim error and tracking lag against a target in the air or flying fast. */
const AIR_AIM_ERROR = 1.3;
const AIR_TRACK_LAG = 1.5;
/** Ticks of a recoil boost: jump, look down, fire once in the air. */
const BOOST_TICKS = 42;

/**
 * m behind the bot that must be ground before it fires a charged shot: the recoil slides
 * it back on the ground, and in the air (no friction) it flies much further.
 */
const RECOIL_CHECK_GROUND = 3;
const RECOIL_CHECK_AIR = 9;
/** Ticks of one jiggle step or pause while holding an angle (0.4 s). */
const JIGGLE_TICKS = 24;

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** rad/s the target moves across the view from `eye` (its speed along the line not counted). */
function crossSpeed(foe: EntityState, eye: { x: number; y: number; z: number }): number {
  const dx = foe.pos.x - eye.x;
  const dy = foe.pos.y + 1 - eye.y;
  const dz = foe.pos.z - eye.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < 0.5) return 0;
  const along = (foe.vel.x * dx + foe.vel.y * dy + foe.vel.z * dz) / d;
  const across = Math.sqrt(
    Math.max(
      0,
      foe.vel.x * foe.vel.x + foe.vel.y * foe.vel.y + foe.vel.z * foe.vel.z - along * along,
    ),
  );
  return across / d;
}

/**
 * A duel bot (SPEC M7, rebuilt in M22). It only reads the world and returns an InputCmd
 * for its entity, exactly like a player's input. It sees only along clear lines, hears
 * shots and steps, remembers and guesses, flanks, holds angles and falls back when hurt;
 * its hand flicks, overshoots and corrects. A personality per round decides its style,
 * the difficulty how well it plays. All randomness comes from a seeded PRNG.
 */
export class Bot {
  private readonly cmd = createInputCmd();
  private readonly rng: Prng;
  private nav: Navigator | null = null;
  /**
   * A spot to walk to while it fights nobody (Battle Royale, v4 M35: a gun, the zone, a
   * supply drop); null leaves the walk to its tactics. Set by the match before `think`.
   */
  errand: { x: number; y: number; z: number } | null = null;
  /**
   * The errand is a run into the zone from outside it (bot milestone): it goes on even while
   * fighting (it shoots on the way), or it dies to the zone in long fights.
   */
  errandUrgent = false;
  /**
   * Walk straight at the errand, without the waypoint graph, and stand still within
   * ERRAND_THERE m of it (Battle Royale: strolling on the sky island, which has no waypoints).
   */
  errandDirect = false;
  /** m beyond which it does not notice an opponent (Battle Royale: no duels across fields). */
  sightRange = Infinity;
  /** An aggressive bot closing in from far holds its fire (Battle Royale: it shoots). */
  holdFireRushing = true;
  /**
   * Hit by someone it has not seen yet: it turns and answers quicker (Battle Royale, v4 M37
   * playtest: "bots should shoot back more often"). Off elsewhere.
   */
  alertWhenHit = false;
  /**
   * The circle it must stay in (Battle Royale: the zone, the next one while it shrinks or
   * soon): a retreat looks for cover inside it only. Set by the match; null: anywhere.
   */
  keepIn: Readonly<KeepCircle> | null = null;
  /** It stands outside the Battle Royale zone (the zone hurts it). Set by the match. */
  zoneHurts = false;
  /**
   * 0..1: how careful its Battle Royale style is (bot milestone): a careful bot breaks off
   * fights it is losing, peeks more and pushes less. Set by the match.
   */
  caution = 0;
  /** It saw its target last tick. */
  private lastVisible = false;
  /** Its own route planner for errands (the tactics replan theirs every half second). */
  private errandNav: Navigator | null = null;
  /** The guns it carries (Battle Royale), rebuilt when `owned` changes. */
  private ownedArms: number[] = [];
  /** Stuck on an errand (a roof, a corner): it hops, tries another way, runs straight. */
  private readonly unstuck = new Unstuck();
  /**
   * Ticks its errand walk was set aside (a fight, a retreat): after a while it plans the way
   * again from where it is now (bots-endgame: an old way led through a wall when a fight
   * had taken it upstairs, and the zone killed it).
   */
  private errandIdle = 0;
  /** The errand's next point is below it (a roof, a ledge): it may step off. */
  private errandDown = false;
  private ownedMask = -1;
  /** Taking the high ground now and then (v3 M29 playtest). */
  private climber: Climber | null = null;
  /** Its own randomness: the rest of the bot rolls exactly as before the climbs came. */
  private readonly climbRng: Prng;
  private tactics: Tactics | null = null;
  private readonly memory = new BotMemory();
  private readonly aim = new BotAim();
  private personality: Personality;
  private seenTicks = 0;
  private target = -1;
  private reactTicks = 0;
  private readonly fighter = new Fighter();
  private readonly wish = { x: 0, z: 0 };
  private readonly view = { yaw: 0, pitch: 0 };
  private glanceYaw = 0;
  private glanceTicks = 0;
  private lastHp = -1;
  private steadyTicks = 0;
  private hurtTicks = 0;
  private boostTicks = 0;
  private readonly aimAt = { x: 0, y: 0, z: 0 };
  private readonly guess = { x: 0, y: 0, z: 0 };
  /** Middle of the arena (mean of the waypoints): where it backs off to from an edge. */
  private readonly center = { x: 0, z: 0 };
  private slideHold = 0;
  private weapon: number = WeaponId.pistol;
  private wantWeapon: number = WeaponId.pistol;
  private wantTicks = 0;
  private pull: { x: number; z: number } | null = null;
  /**
   * Team Deathmatch (v3 M29): moves like a player in a team match. It walks while it
   * clears the area around its lane's front (careful styles more often), slides more and
   * jumps out of slides, hops on the way, and its role stays fixed for the match.
   */
  teamPlay = false;
  /**
   * Team Deathmatch (v3 M31): on a push into the enemy half. Out of sight of its target it
   * forgets what it heard and goes on toward its pull (no detour to the middle's fights).
   */
  pushing = false;
  private walking = false;
  private paceTicks = 0;
  private readonly history = new Float64Array(HISTORY * 3);
  private historyCount = 0;
  private historyNext = 0;

  /** Where in its jiggle a holding bot starts (by seed: bots jiggle out of step). */
  private readonly jiggleOffset: number;
  constructor(
    private readonly duel: DuelDef,
    private skill: BotDifficulty,
    seed: number,
  ) {
    this.rng = new Prng(seed);
    this.climbRng = new Prng((seed ^ 0x5bd1e995) >>> 0);
    this.jiggleOffset = seed % (4 * JIGGLE_TICKS);
    this.arms = skill.weapons;
    this.personality = this.driven(rollPersonality(this.rng, this.arms));
    for (const w of duel.waypoints) {
      this.center.x += w.pos.x / duel.waypoints.length;
      this.center.z += w.pos.z / duel.waypoints.length;
    }
  }

  /** A style with the difficulty's drive: higher levels push harder in every style (v3 M31). */
  private driven(p: Personality): Personality {
    const aggression = Math.max(0, Math.min(1, p.aggression + (this.skill.aggression - 0.5) * 0.6));
    return { ...p, aggression };
  }

  /** Its style's numbers (with the level's drive). */
  get traits(): Readonly<Personality> {
    return this.personality;
  }

  /** The next roam plan drops the goal it walks to: its pull has moved (following someone). */
  repull(): void {
    this.tactics?.repull();
  }

  /** Its style this round. */
  get style(): Personality['name'] {
    return this.personality.name;
  }

  /** What it is doing now (for tests and tools). */
  get mode(): Mode {
    return this.tactics?.mode ?? Mode.roam;
  }

  /** This gunfight's plan (bot milestone; tests and tools). */
  get fightPlan(): Plan {
    return this.tactics?.fightPlan ?? Plan.trade;
  }

  /** Counts its gunfights (tools count the plans by it). */
  get engageId(): number {
    return this.tactics?.engageId ?? 0;
  }

  /** Out of sight in a retreat to heal: the match lets it use a supply now (Battle Royale). */
  get wantsHeal(): boolean {
    return !this.lastVisible && (this.tactics?.healing ?? false);
  }

  /**
   * The same level with other aim, reaction and tactics (Battle Royale talent floor,
   * bots-tougher). Guns and drive stay.
   */
  setSkill(skill: BotDifficulty): void {
    this.skill = skill;
    this.tactics?.setSkill(skill);
  }

  /** A fixed role (Team Deathmatch): kept over rounds until set again. */
  setPersonality(name: Personality['name']): void {
    this.role = name;
    this.personality = this.driven(personalityNamed(name));
    if (this.tactics) this.tactics.personality = this.personality;
  }

  private role: Personality['name'] | null = null;
  /** The guns it may use (its difficulty's, or a duel round's class). */
  private arms: readonly number[];

  /** The guns of a duel round's class (v3 M29); its style is rolled again to fit them. */
  setArms(weapons: readonly number[]): void {
    this.arms = weapons;
    this.ownedMask = -1;
    if (!this.role) this.personality = this.driven(rollPersonality(this.rng, weapons));
    if (this.tactics) this.tactics.personality = this.personality;
  }

  /** A new round: a new personality (unless it has a fixed role). */
  newRound(): void {
    this.personality = this.driven(
      this.role ? personalityNamed(this.role) : rollPersonality(this.rng, this.arms),
    );
    if (this.tactics) this.tactics.personality = this.personality;
  }

  /** Call when the bot (re)spawns. */
  reset(yaw: number): void {
    this.aim.reset(yaw);
    this.memory.reset();
    this.seenTicks = 0;
    this.slideHold = 0;
    this.historyCount = 0;
    this.wantTicks = 0;
    this.lastHp = -1;
    this.hurtTicks = 0;
    this.boostTicks = 0;
    this.tactics?.reset();
    this.climber?.reset(this.climbRng);
  }

  /** Where it is in a climb to the high ground (tests and tools). */
  get climbPhase(): ClimbPhase {
    return this.climber?.phase ?? ClimbPhase.idle;
  }

  /** Starts a climb to perch `i` of its arena now (tests). */
  climbTo(i: number, me: EntityState): void {
    this.climber?.start(i, me);
  }

  /** Team Deathmatch (v3 M28): roam toward (x, z), its lane's front; null roams freely. */
  setPull(x: number | null, z = 0): void {
    this.pull = x === null ? null : { x, z };
    if (this.tactics) this.tactics.pull = this.pull;
  }

  /** Starts or ends a push (see `pushing`). */
  setPushing(on: boolean): void {
    if (on === this.pushing) return;
    this.pushing = on;
    this.tactics?.setPushing(on);
  }

  /** Picks a gun for the distance to the target, with some patience before switching. */
  private chooseWeapon(distance: number, me: EntityState): void {
    // With an inventory (Battle Royale) only the guns with rounds left count.
    const mask = me.inventory ? armedMask(me) : me.owned;
    if (mask !== this.ownedMask) {
      this.ownedMask = mask;
      this.ownedArms = this.arms.filter((w) => ((mask >> w) & 1) === 1);
    }
    const pick = pickWeapon(this.ownedArms, this.personality.prefer, distance);
    if (pick !== this.wantWeapon) {
      this.wantWeapon = pick;
      this.wantTicks = 0;
    } else if (++this.wantTicks >= SWITCH_PATIENCE) this.weapon = pick;
  }

  /** The next point on the way to `errand`: over the waypoint graph, the last meters straight. */
  private errandStep(
    me: EntityState,
    errand: { x: number; y: number; z: number },
    world: World,
  ): { x: number; y: number; z: number } {
    if (this.errandDirect) {
      this.errandDown = false;
      return Math.hypot(errand.x - me.pos.x, errand.z - me.pos.z) < ERRAND_THERE ? me.pos : errand;
    }
    if (Math.hypot(errand.x - me.pos.x, errand.z - me.pos.z) < ERRAND_STRAIGHT) {
      this.errandNav?.replan();
      this.errandIdle = 0;
      this.unstuck.reset(me.pos);
      this.errandDown = errand.y < me.pos.y - 1.5;
      return errand;
    }
    const en = (this.errandNav ??= new Navigator(
      this.duel.waypoints,
      world.level.boxes,
      world.config,
    ));
    if (this.errandIdle > ERRAND_STALE) {
      en.replan();
      this.unstuck.reset(me.pos);
    }
    this.errandIdle = 0;
    // No progress while it means to walk: hop, then avoid the waypoint it is stuck at, then
    // run straight at the goal a moment (off roofs and ledges too).
    if (this.unstuck.update(me.pos)) en.avoid(en.next);
    if (this.unstuck.straight > 0) {
      this.errandDown = true;
      return errand;
    }
    en.setGoal(me.pos, en.nearest(errand));
    const wp = en.steer(me.pos);
    const to = !wp || en.arrived(me.pos) ? errand : wp;
    this.errandDown = to.y < me.pos.y - 1.5;
    return to;
  }

  /**
   * Where it believes the target is: where it was `lag` ticks ago, led on by the velocity it
   * read `read` ticks ago (a steady run is tracked, a change of direction fools it a moment).
   */
  private lagged(
    foe: EntityState,
    lag: number,
    read: number,
    out: { x: number; y: number; z: number },
  ): void {
    const o = this.historyNext * 3;
    this.history[o] = foe.pos.x;
    this.history[o + 1] = foe.pos.y;
    this.history[o + 2] = foe.pos.z;
    this.historyNext = (this.historyNext + 1) % HISTORY;
    this.historyCount = Math.min(HISTORY, this.historyCount + 1);
    const back = Math.min(lag, this.historyCount - 1);
    const i = (((this.historyNext - 1 - back) % HISTORY) + HISTORY) % HISTORY;
    out.x = this.history[i * 3] as number;
    out.y = this.history[i * 3 + 1] as number;
    out.z = this.history[i * 3 + 2] as number;
    // Its read of the velocity: over READ_SPAN ticks, `read` ticks old.
    const r0 = Math.min(read, this.historyCount - 1);
    const r1 = Math.min(read + READ_SPAN, this.historyCount - 1);
    if (r1 <= r0 || lag <= 0) return;
    const a = (((this.historyNext - 1 - r0) % HISTORY) + HISTORY) % HISTORY;
    const b = (((this.historyNext - 1 - r1) % HISTORY) + HISTORY) % HISTORY;
    const k = Math.min(back, lag) / (r1 - r0);
    out.x += ((this.history[a * 3] as number) - (this.history[b * 3] as number)) * k;
    out.z += ((this.history[a * 3 + 2] as number) - (this.history[b * 3 + 2] as number)) * k;
  }

  /**
   * Decides this tick's input for entity `self` against entity `target`. Read-only.
   * `hint`: where a teammate sees the target (Team Deathmatch callouts).
   */
  think(
    world: World,
    self: number,
    target: number,
    hint: Readonly<{ x: number; y: number; z: number }> | null = null,
  ): InputCmd {
    const me = world.entities[self] as EntityState;
    const foe = world.entities[target] as EntityState;
    const c = this.cmd;
    c.moveX = 0;
    c.moveZ = 0;
    c.buttons = 0;
    // A new target (Brawl): what it knew about the old one does not apply.
    if (target !== this.target) {
      this.target = target;
      this.tactics?.newTarget();
      this.seenTicks = 0;
      this.memory.reset();
      this.historyCount = 0;
    }
    if (!me.alive) {
      this.seenTicks = 0;
      this.memory.reset();
      return this.output();
    }
    const { config, level } = world;
    if (!this.nav || !this.tactics) {
      this.nav = new Navigator(this.duel.waypoints, level.boxes, config);
      this.tactics = new Tactics(this.nav, this.skill, this.memory, this.rng, this.personality);
      this.tactics.pull = this.pull;
      this.tactics.setPushing(this.pushing);
      this.tactics.reset();
      // Its own route planner: the tactics replan theirs every half second.
      this.climber = new Climber(
        // No perches on a big map yet (v4 M33): finding them among thousands of boxes
        // stalls the first tick; the island's bots get their own high ground in M35.
        level.chunk ? [] : findPerches(level, this.duel.waypoints, config.body.eyeHeight),
        new Navigator(this.duel.waypoints, level.boxes, config),
        this.center,
      );
      this.climber.reset(this.climbRng);
    }
    const nav = this.nav;
    const tactics = this.tactics;
    const s = this.skill;
    const p = this.personality;
    const tick = world.tick;
    const maxHp = config.weapon.maxHp;

    // Senses: sight (clear line only; the head if only the head shows) and hearing.
    // Beyond its range it does not notice an opponent, unless that one is hurting it.
    const far =
      Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z) > this.sightRange &&
      this.hurtTicks === 0;
    const seenAt = far ? -1 : visibleHeight(me, foe, s.aimHeight, level.boxes, config);
    const visible = seenAt >= 0;
    this.memory.update(world, me, self, target, visible, s.awareness, this.rng);
    if (hint && !visible) this.memory.tell(hint.x, hint.y, hint.z, world.tick, this.rng);
    if (this.pushing && !visible) this.memory.reset();
    // Health and shield (Battle Royale): a hit on the shield is a hit too.
    const health = me.hp + me.shield;
    if (this.lastHp >= 0 && health < this.lastHp) this.hurtTicks = 45;
    this.lastHp = health;
    if (this.hurtTicks > 0) this.hurtTicks--;
    const stress = Math.min(1, (1 - me.hp / maxHp) * 0.7 + (this.hurtTicks > 0 ? 0.4 : 0));
    if (visible) {
      if (this.seenTicks === 0) {
        // Quicker where it was looking, slower for a flank or its back.
        const toFoe = Math.atan2(-(foe.pos.x - me.pos.x), -(foe.pos.z - me.pos.z));
        const angle = Math.abs(wrapAngle(toFoe - this.aim.yaw));
        const shot = this.alertWhenHit && this.hurtTicks > 0;
        const attention = shot ? 0.75 : angle < 35 * DEG ? 0.8 : angle > 100 * DEG ? 1.4 : 1;
        // Further away it takes longer to notice and react (v3 M29); less so under fire.
        const far =
          Math.min(0.8, Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z) * REACT_PER_M) *
          (shot ? 0.4 : 1);
        this.reactTicks = secondsToTicks(
          s.reaction * attention * (1 + far) * (0.75 + this.rng.next() * 0.5),
        );
        this.fighter.acquire(this.rng);
      }
      this.seenTicks++;
    } else this.seenTicks = 0;
    const reacting = visible && this.seenTicks > this.reactTicks;
    // A target in the air or flying fast (a recoil jump) is much harder to track and hit.
    const flying = !foe.onGround || Math.hypot(foe.vel.x, foe.vel.y, foe.vel.z) > FAST_TARGET;
    this.lagged(
      foe,
      secondsToTicks(s.trackLag * (flying ? AIR_TRACK_LAG : 1)),
      secondsToTicks(s.readTime),
      this.aimAt,
    );
    const mem = this.memory;
    mem.estimate(tick, this.guess);
    const guess = this.guess;
    if (visible || mem.known) {
      const at = visible ? foe.pos : guess;
      this.chooseWeapon(Math.hypot(at.x - me.pos.x, at.z - me.pos.z), me);
    }
    c.buttons |= selectWeaponBits(slotFor(me, this.weapon));
    const gun = gunOf(me, config);
    const scoped = me.weapon === WeaponId.sniper;

    this.lastVisible = visible;
    tactics.caution = this.caution;
    tactics.keep = this.keepIn;
    const maxHealth = maxHp + (me.inventory ? config.rules.royaleMaxShield : 0);
    tactics.decide(reacting, visible, me, foe, maxHp, maxHealth, gun.magazine);
    const push = tactics.fightPlan === Plan.push;
    // Movement goal per mode; replanned on news, a mode change or every half second.
    const meNode = nav.nearest(me.pos);
    tactics.look(meNode, tick);
    tactics.update(me, foe, meNode, guess, visible);
    const mode = tactics.mode;
    // An errand (Battle Royale) takes over the walk whenever it is not fighting.
    const errand = !reacting || this.errandUrgent ? this.errand : null;
    const holding = mode === Mode.hold && !errand;
    if (!errand) this.errandIdle++;
    const waypoint = errand
      ? this.errandStep(me, errand, world)
      : holding
        ? null
        : nav.steer(me.pos);
    const wish = this.wish;
    wish.x = waypoint ? waypoint.x - me.pos.x : 0;
    wish.z = waypoint ? waypoint.z - me.pos.z : 0;
    const view = this.view;

    // View: at the target once reacting; else toward where it expects it, or along the way.
    const eye = eyeOf(me, config);
    let wantYaw = this.aim.yaw;
    let wantPitch = 0;
    let onTarget = false;
    let rushing = false;
    const runAway =
      reacting &&
      me.inventory &&
      (tactics.healing || (this.zoneHurts && errand !== null)) &&
      Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z) > RUN_FOR_COVER;
    if (runAway) {
      // Back turned, along the way to cover or into the zone (it sprints, it does not shoot).
      if (wish.x !== 0 || wish.z !== 0) wantYaw = Math.atan2(-wish.x, -wish.z);
    } else if (reacting) {
      const fight = this.fighter.update(
        me,
        this.aimAt,
        eye,
        s,
        p,
        stress,
        this.rng,
        wish,
        view,
        seenAt,
        flying ? AIR_AIM_ERROR : 1,
        crossSpeed(foe, eye),
        push,
        // Battle Royale only: elsewhere the retreat stays as it was (duels, Brawl, TDM).
        mode === Mode.retreat && me.inventory,
      );
      wantYaw = view.yaw;
      wantPitch = view.pitch;
      onTarget = fight.onTarget;
      // An aggressive bot sprints in (it faces the target, so the push is forward) and
      // holds fire meanwhile; with an SMG it walks in firing. Otherwise it aims down
      // sights at range.
      // A bot with pressure (Hard, Insane) walks in firing instead (v3 M31 playtest).
      rushing =
        this.holdFireRushing &&
        fight.far &&
        p.aggression >= 0.5 &&
        me.weapon !== WeaponId.smg &&
        s.pressure < 0.2;
      if (rushing) c.buttons |= Buttons.sprint;
      else if (fight.ads) c.buttons |= Buttons.aim;
      // A push hops and slides in more (harder to hit on the way in).
      if (this.rng.next() < s.hopChance * p.jumpy * (push ? 2 : 1)) c.buttons |= Buttons.jump;
    } else if (mem.known && mem.age(tick) < 5) {
      // Check the angle it expects the opponent from (pre-aim at chest height).
      const dx = guess.x - eye.x;
      const dz = guess.z - eye.z;
      wantYaw = Math.atan2(-dx, -dz);
      wantPitch = Math.atan2(guess.y + 1.3 - eye.y, Math.hypot(dx, dz));
      if (holding && scoped && p.name === 'sniper') c.buttons |= Buttons.aim;
    } else if (wish.x !== 0 || wish.z !== 0) {
      // Walking: look along the way, with a glance to the side now and then.
      if (--this.glanceTicks <= 0) {
        const glance = this.rng.next() < 0.35;
        this.glanceTicks = secondsToTicks(
          glance ? this.rng.range(0.4, 0.8) : this.rng.range(1.5, 3),
        );
        this.glanceYaw = glance ? this.rng.spread(50 * DEG) : 0;
      }
      wantYaw = Math.atan2(-wish.x, -wish.z) + this.glanceYaw;
    }

    // Holding an angle it jiggles like a player (v3 M30 playtest: they stood still in
    // corners): a step to one side, a pause, a step to the other, across its view. By the
    // tick, so the rest of the bot rolls as before.
    if (holding && !reacting) {
      const phase = Math.floor((tick + this.jiggleOffset) / JIGGLE_TICKS) % 4;
      if (phase === 0 || phase === 2) {
        const side = phase === 0 ? 1 : -1;
        wish.x = Math.cos(wantYaw) * side;
        wish.z = -Math.sin(wantYaw) * side;
      }
    }

    // Now and then up onto a perch for the high ground: it takes over the walk, the view
    // out of a fight and the jump.
    const free = !reacting && !visible && mode !== Mode.retreat && mode !== Mode.hold;
    const climb = this.climber?.update(me, free, reacting, p.highGround, this.climbRng) ?? null;
    const climbing = this.climber !== null && this.climber.phase === ClimbPhase.jump;
    if (climb) {
      wish.x = climb.wish.x;
      wish.z = climb.wish.z;
      if (climb.look && (!reacting || climbing)) {
        wantYaw = climb.yaw;
        wantPitch = climb.pitch;
      }
      if (climb.jump) c.buttons |= Buttons.jump;
      if (climb.crouch) c.buttons |= Buttons.crouch;
      if (climb.pistol) {
        c.buttons = (c.buttons & ~WEAPON_SELECT_MASK) | selectWeaponBits(WeaponId.pistol);
      }
    }

    // A recoil boost: jump, look straight down, fire once in the air (charged guns only).
    if (!climb && this.boostTicks === 0 && !reacting && me.onGround && mode !== Mode.hold) {
      // In a team match boosting is the jumper's thing; the others boost now and then.
      const team = this.teamPlay && p.name !== 'duelist' ? 0.3 : 1;
      const roll = this.rng.next() < 0.0025 * p.jumpy * s.tactics * team;
      if (roll && gun.usesCharge && me.charges > 0 && safeAround(level.boxes, me, wish.x, wish.z)) {
        this.boostTicks = BOOST_TICKS;
      }
    }
    if (this.boostTicks > 0) {
      if (this.boostTicks === BOOST_TICKS) c.buttons |= Buttons.jump;
      wantPitch = -82 * DEG;
      this.boostTicks--;
    }

    this.aim.update(wantYaw, wantPitch, s.turnRate, s.overshoot, s.tremor, stress, this.rng);
    const offTarget = this.aim.offTarget(wantYaw, wantPitch);
    const yaw = this.aim.yaw;
    // A charged shot throws the shooter backwards: no shot with the back to an edge.
    const recoilSafe =
      !gun.usesCharge ||
      me.charges === 0 ||
      groundAhead(
        level.boxes,
        me,
        Math.sin(yaw),
        Math.cos(yaw),
        me.onGround ? RECOIL_CHECK_GROUND : RECOIL_CHECK_AIR,
      );
    // A sniper shoots only after holding its full scope still a moment (v3 M29).
    this.steadyTicks = scoped && adsFraction(me, gun) >= 1 ? this.steadyTicks + 1 : 0;
    const ready = !scoped || this.steadyTicks >= secondsToTicks(SCOPE_STEADY);
    // A protected (just respawned) opponent is not worth a shot.
    const target_ok = !foe.invulnerable;
    const aimed = onTarget && offTarget < s.fireCone * DEG && !rushing;
    if (reacting && ready && recoilSafe && target_ok && aimed) {
      c.buttons |= Buttons.fire;
    }
    if (this.boostTicks > 0 && !me.onGround && this.aim.pitch < -65 * DEG && me.charges > 0) {
      c.buttons |= Buttons.fire;
      this.boostTicks = 0;
    }
    // The climb's shots straight down, once the view is down (the aim turns over ticks).
    if (climb?.fire && this.aim.pitch < -65 * DEG) c.buttons |= Buttons.fire;
    else if (climb?.fire) this.climber?.retryShot();
    if (reacting && this.fighter.crouchShoot && Math.hypot(me.vel.x, me.vel.z) < 1.5) {
      c.buttons |= Buttons.crouch;
    }
    // Out of a fight with a half-empty magazine (or falling back): reload.
    const ammo = me.ammo[me.weapon] as number;
    if (!visible && (ammo < gun.magazine / 2 || (mode === Mode.retreat && ammo < gun.magazine))) {
      c.buttons |= Buttons.reload;
    }
    // Back to the edge while fighting: step toward the middle of the arena first.
    if (reacting && !recoilSafe) {
      wish.x = this.center.x - me.pos.x;
      wish.z = this.center.z - me.pos.z;
    }
    // In the air over a face it leans onto the top: no edge check there. On an errand from
    // a roof or ledge down to the ground it steps off (Battle Royale: they landed up there).
    const down = errand !== null && this.errandDown;
    if (!climbing && !down && keepOnGround(level.boxes, me, wish, waypoint)) this.fighter.flip();
    if (errand && this.unstuck.hop) c.buttons |= Buttons.jump;
    moveAxes(c, this.aim.yaw, wish);
    // On its way it sprints like a player holding Shift (and now and then slides); while
    // fighting or holding an angle it walks, like a player who wants to hit.
    if ((!reacting && !holding && mode !== Mode.hunt) || runAway) c.buttons |= Buttons.sprint;
    if (mode === Mode.hunt && (mem.age(tick) > 2 || p.aggression > 0.6)) {
      c.buttons |= Buttons.sprint;
    }
    if (this.teamPlay && !reacting && !this.pushing) this.teamPace(me, mode, p);
    if (climb?.walk) c.buttons &= ~Buttons.sprint;
    // Side-stepping in a fight, a mobile bot now and then slides sideways (out of a walk,
    // in its keys' direction) and jumps out of it like the slides on its way (v3 M31).
    if (reacting && me.onGround && this.slideHold === 0 && (c.moveX !== 0 || c.moveZ !== 0)) {
      const slide = s.fightSlide * (0.5 + p.jumpy * 0.5) * (push ? 3 : 1);
      if (this.rng.next() < slide) this.slideHold = SLIDE_HOLD;
    }
    if (!reacting && c.buttons & Buttons.sprint) {
      const speed = Math.hypot(me.vel.x, me.vel.z);
      const slides = s.slideChance * p.jumpy * (this.teamPlay ? 2.5 : 1);
      if (
        this.slideHold === 0 &&
        me.onGround &&
        c.moveZ > 0 &&
        speed >= SLIDE_SPEED &&
        this.rng.next() < slides
      ) {
        this.slideHold = SLIDE_HOLD;
      }
      // On the way, lively styles hop now and then (like a player bunny-hopping along).
      if (this.teamPlay && me.onGround && this.slideHold === 0) {
        if (this.rng.next() < 0.0035 * p.jumpy) c.buttons |= Buttons.jump;
      }
    }
    if (this.slideHold > 0) {
      this.slideHold--;
      c.buttons |= Buttons.crouch;
      // A slide jump: out of the slide at speed, keeping the momentum.
      if (this.teamPlay && this.slideHold === SLIDE_HOLD - 12 && p.jumpy >= 1) {
        if (this.rng.next() < 0.6) {
          c.buttons |= Buttons.jump;
          this.slideHold = 0;
        }
      }
    }
    return this.output();
  }

  /**
   * Team play pace: near its lane's front (where enemies may be) it walks some of the
   * time, rolled every few seconds; careful styles walk more, rushers hardly ever.
   */
  private teamPace(me: EntityState, mode: Mode, p: Personality): void {
    if (--this.paceTicks <= 0) {
      this.paceTicks = secondsToTicks(this.rng.range(1.5, 4));
      // v3 M31 playtest: they walked up to 75 % of that time.
      this.walking = this.rng.next() < 0.4 - p.aggression * 0.4;
    }
    const pull = this.pull;
    const near = pull !== null && Math.hypot(me.pos.x - pull.x, me.pos.z - pull.z) < 14;
    if (this.walking && near && mode === Mode.roam) this.cmd.buttons &= ~Buttons.sprint;
  }

  private output(): InputCmd {
    this.cmd.yaw = quantizeYaw(this.aim.yaw);
    this.cmd.pitch = quantizePitch(this.aim.pitch);
    return this.cmd;
  }
}
