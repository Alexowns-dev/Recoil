import {
  defaultConfig,
  secondsToTicks,
  WeaponId,
  type BotDifficulty,
  type GameConfig,
  type RulesConfig,
} from '../../sim/config';
import { startInventory } from '../../sim/inventory';
import { raycastLevel, rayHit } from '../../sim/raycast';
import { hash01 } from '../../sim/gun';
import { cancelUse, pickSupply, startUse, tickUse } from './royaleSupplies';
import { KeyOutcome, SupplyKeys } from './royaleSupplyKeys';
import {
  Buttons,
  SimEventKind,
  WEAPON_SELECT_MASK,
  type DuelDef,
  type EntityState,
  type SimEvent,
} from '../../sim/types';
import type { Session } from '../session';
import { BrawlMode, type BrawlScore } from './brawl';
import { RoyaleLoot, type LootItem } from './royaleLoot';
import { dealSkySpots, skySpots } from './royaleStart';
import { SkyWait } from './royaleSkyWait';
import { RoyaleZone } from './royaleZone';
import { RoyaleSecrets, type SecretsHost } from './royaleSecrets';
import { RoyaleBots, STYLE_CAUTION, STYLE_SIGHT } from './royaleBots';
import type { Bot } from '../../bot/bot';
import { HEAL_BELOW } from '../../bot/mend';
import { endgameFloor } from '../../bot/talent';

/** Where a fighter is in its match: on the sky island, gliding down, on the ground. */
export const Stage = { sky: 0, drop: 1, ground: 2 } as const;

/** s: a ring-out (a fall into the sea) counts for whoever hit the faller this recently. */
const RING_OUT_CREDIT = 5;
/** s between two zone hits (half the HP per second each). */
const ZONE_EVERY = 0.5;
/** m around its landing spot at which a gliding bot dives. */
const DIVE_NEAR = 30;
/** Share of the gap to the wished glide velocity closed per tick. */
const GLIDE_STEER = 0.08;
/** m under the sky island's top below which a fighter is over the map. */
const SKY_DEPTH = 10;
/** s without being hit before a bot heals or shields up (half of it without firing). */
// Bot milestone: 4 -> 2.5 s (they went into the next fight hurt: 29 % died to its first hit).
const BOT_SAFE = 2.5;
/** s without a hit before a bot that broke line of sight to heal starts (bot milestone). */
// bots-tougher (user: "pull back fast, heal, shields, and fight on"): 1.2 -> 0.6 s.
const BOT_COVER_SAFE = 0.6;
/** m/s up, at least m/s out, and m past the sky island's half size of the throw off it. */
const LAUNCH_UP = 9;
const LAUNCH_MIN = 9;
const LAUNCH_CLEAR = 6;
const down = { x: 0, y: -1, z: 0 };
const from = { x: 0, y: 0, z: 0 };

/** s a supply drop takes to fall. */
export const DROP_FALL = 10;
/** m around the middle of the island the first zone reaches. */
const ZONE_RADIUS = 380;

/**
 * Battle Royale (v4 M34): everyone starts on the sky island high above the map, jumps off
 * (bots at rolled times, everyone left after \`royaleDropTime\`), glides down steering with
 * the keys (crouch dives) and lands untouchable. On the ground: one life, guns picked up by
 * walking over them (only the pistol at the start), a zone that shrinks in phases and hurts
 * outside. The last one standing wins. Places count from the back as fighters fall.
 * Deterministic: everything rolls from the seed and the tick.
 */
export class RoyaleMode extends BrawlMode {
  readonly loot = new RoyaleLoot();
  readonly zone: RoyaleZone;
  /** Halcyon Isle's secrets (island life): bell, beacon, duck, fox, the saucer's beam. */
  readonly secrets = new RoyaleSecrets();
  readonly stage: number[] = [];
  /** Place of each fighter once out (1 = winner), 0 while in. */
  readonly place: number[] = [];
  alive = 0;
  /** The match ends when the player is out (false: headless runs end with one left). */
  endOnPlayerDeath = false;
  /** Seat 0 is a person (keys steer the glide, F picks up); false in headless runs. */
  humanSeat = true;
  /** Someone picked up a gun. */
  onLoot: ((entity: number, item: LootItem) => void) | null = null;
  /** A supply drop is on its way down (v4 M35). */
  onDrop: ((item: LootItem) => void) | null = null;
  /** A fighter started using a supply, and finished it (v4 M37 playtest). */
  onSupplyStart: ((entity: number, kind: number) => void) | null = null;
  onSupplyDone: ((entity: number, kind: number) => void) | null = null;
  /** The player's supply key did nothing: which supply (pair), and why (`Refusal`). */
  onSupplyRefused: ((kind: number, pair: boolean, reason: number) => void) | null = null;
  /** The player's supply keys (br-supplies). */
  private readonly supplyKeys = new SupplyKeys();
  /** Fighters left at which the HUD calls it out (once each). */
  onMilestone: ((alive: number) => void) | null = null;
  private bots: RoyaleBots | null = null;
  private skyWait: SkyWait | null = null;
  /**
   * Each bot's skill at a talent floor (bots-tougher, src/bot/talent.ts): as fighters go out,
   * the floor rises and the bots left play better. Null: their skill stays.
   */
  skillFor: ((entity: number, floor: number) => BotDifficulty) | null = null;
  private floor = -1;
  private config: GameConfig = defaultConfig;
  /** Per fighter: the use key (F) was down last tick; its buttons last tick (supplies). */
  private readonly usePrev: boolean[] = [];
  private readonly buttonsPrev: number[] = [];
  /** Per entity: its bot broke line of sight to heal (it may start a supply sooner). */
  private readonly wantHeal: boolean[] = [];
  private dropsDone = 0;
  private readonly leaveAt: number[] = [];
  private readonly targetX: number[] = [];
  private readonly targetZ: number[] = [];
  /** Per fighter: the horizontal velocity of its throw off the sky island. */
  private readonly launchX: number[] = [];
  private readonly launchZ: number[] = [];
  private startTick = 0;
  /** What the secrets see of the match (one object, set up on reset). */
  private readonly host: SecretsHost & { fighters: number[] };

  constructor(arena: DuelDef, seed: number, rules: RulesConfig) {
    super(arena, seed);
    this.zone = new RoyaleZone(rules);
    this.host = {
      human: true,
      loot: this.loot,
      waypoints: arena.waypoints,
      boxes: [],
      fighters: [],
      noise: (x, z, tick) => this.bots?.noise(x, z, tick),
      grounded: (e) => this.stage[e] === Stage.ground && this.place[e] === 0,
      glide: (e, ent) => this.throwIntoGlide(e, ent),
    };
  }

  override ticksLeft(): number {
    return this.zone.ticksToNext < 0 ? 0 : this.zone.ticksToNext;
  }

  /** Standings: those still in first, then by place; kills break ties. */
  override ranking(): BrawlScore[] {
    const key = (s: BrawlScore): number => this.place[s.entity] || 0;
    return [...this.scores].sort(
      (a, b) => key(a) - key(b) || b.kills - a.kills || a.entity - b.entity,
    );
  }

  /** Ticks left on the sky island (0 once everyone is thrown off). */
  dropTicksLeft(now: number): number {
    return Math.max(0, this.startTick + secondsToTicks(this.zone.rules.royaleDropTime) - now);
  }

  override reset(session: Session): void {
    const { world, level } = session;
    this.config = world.config;
    this.finished = false;
    this.endTick = world.tick + secondsToTicks(3600);
    this.startTick = world.tick;
    this.scores.length = 0;
    this.supplyKeys.reset();
    this.version++;
    const fighters = this.fighters(session);
    this.alive = fighters.length;
    const sky = level.sky ?? { x: level.spawn.x, y: level.spawn.y, z: level.spawn.z, half: 8 };
    const places = level.places ?? [];
    const drop = secondsToTicks(world.config.rules.royaleDropTime);
    const cols = Math.ceil(Math.sqrt(fighters.length));
    const starts = dealSkySpots(level, fighters.length, this.seed);
    fighters.forEach((e, i) => {
      this.scores.push({ entity: e, kills: 0, deaths: 0 });
      this.lastHitBy[e] = -1;
      this.lastHitAt[e] = -1e9;
      this.place[e] = 0;
      this.stage[e] = Stage.sky;
      // Spread over the island's top, dealt out anew each match (a grid on levels without
      // free spots up there), everyone facing outward from its middle.
      const start = starts[i];
      const gx = (i % cols) / Math.max(1, cols - 1) - 0.5;
      const gz = Math.floor(i / cols) / Math.max(1, cols - 1) - 0.5;
      const span = (sky.half - 3) * 2;
      const x = start ? start.x : sky.x + gx * span;
      const z = start ? start.z : sky.z + gz * span;
      const yaw = Math.atan2(-(x - sky.x), -(z - sky.z));
      session.respawnAt(e, { x, y: sky.y, z }, Number.isFinite(yaw) ? yaw : 0);
      const ent = world.entities[e] as EntityState;
      // A grey pistol, a magazine and a little reserve: everything else is found (v4 M36).
      startInventory(ent, world.config, world.config.rules.royaleStartReserve);
      ent.invulnerable = true;
      this.usePrev[e] = false;
      this.buttonsPrev[e] = 0;
      // Bots jump at rolled times toward a rolled place; the player when it walks off.
      const place = places[Math.floor(hash01(this.seed, e, 21) * places.length)];
      const a = hash01(this.seed, e, 22) * Math.PI * 2;
      const d = (place?.radius ?? 0) * 0.6 * hash01(this.seed, e, 23);
      this.targetX[e] = (place?.pos.x ?? 0) + Math.cos(a) * d;
      this.targetZ[e] = (place?.pos.z ?? 0) + Math.sin(a) * d;
      this.leaveAt[e] =
        e === 0
          ? -1
          : world.tick +
            secondsToTicks(2) +
            Math.floor(hash01(this.seed, e, 24) * Math.max(1, drop - secondsToTicks(4)));
      this.onRespawn?.(e, ent.yaw);
    });
    // Medkits and shield cells heal here: no health back for a kill (the Brawl's rule).
    world.config.rules.killHeal = 0;
    this.loot.reset(
      level.loot ?? [],
      this.seed,
      level.lootRank ?? [],
      world.config.rules,
      world.config,
    );
    this.dropsDone = 0;
    // Snipers want spots up high, campers spots in houses (the indoor loot spots).
    const houses = (level.loot ?? []).filter((_, i) => (level.lootRank?.[i] ?? 0) >= 1);
    this.bots = new RoyaleBots(
      this.loot,
      this.zone,
      this.arena.waypoints,
      this.seed,
      world.config,
      houses,
    );
    this.skyWait = new SkyWait(skySpots(level), this.seed, sky);
    this.zone.reset(
      world.tick,
      { x: sky.x, z: sky.z, r: ZONE_RADIUS },
      this.arena.waypoints,
      this.seed,
      level.ground,
    );
    this.host.human = this.humanSeat;
    this.host.boxes = level.boxes;
    this.host.fighters.length = 0;
    this.host.fighters.push(...fighters);
    this.secrets.reset(level.id === 'royale', this.seed, world.tick);
  }

  override afterTick(session: Session): void {
    if (this.finished) return;
    const { world, level } = session;
    const config = world.config;
    const sky = level.sky ?? { x: 0, y: 0, z: 0, half: 8 };
    this.zone.update(world.tick);

    for (let i = 0; i < world.eventCount; i++) {
      const ev = world.events[i] as SimEvent;
      if (ev.kind === SimEventKind.damage && ev.other >= 0 && ev.other !== ev.entity) {
        this.lastHitBy[ev.entity] = ev.other;
        this.lastHitAt[ev.entity] = world.tick;
      }
      if (ev.kind !== SimEventKind.kill || !this.isFighter(ev.entity)) continue;
      const killer = this.isFighter(ev.other) && ev.other !== ev.entity ? ev.other : -1;
      this.out(session, ev.entity, killer, killer >= 0 ? 'kill' : 'zone');
    }

    this.supplyDrops(world.tick);
    const throwAll = world.tick >= this.startTick + secondsToTicks(config.rules.royaleDropTime);
    const zoneTick = world.tick % secondsToTicks(ZONE_EVERY) === 0;
    for (const s of this.scores) {
      const e = s.entity;
      const ent = world.entities[e] as EntityState;
      if (!ent.alive) continue;
      if (ent.pos.y < level.killY) {
        ent.alive = false;
        const by = this.lastHitBy[e] as number;
        const recent =
          world.tick - (this.lastHitAt[e] as number) <= secondsToTicks(RING_OUT_CREDIT);
        this.out(session, e, recent && by >= 0 ? by : -1, recent && by >= 0 ? 'ringOut' : 'fall');
        continue;
      }
      const stage = this.stage[e] as number;
      if (stage === Stage.sky) {
        const leave = this.leaveAt[e] as number;
        if ((leave >= 0 && world.tick >= leave) || throwAll) this.leap(ent, e, sky);
        else if (!ent.onGround && ent.pos.y < sky.y - 3) this.stage[e] = Stage.drop;
      } else if (stage === Stage.drop) {
        const onMap = ent.pos.y < sky.y - SKY_DEPTH;
        if (ent.onGround && !onMap) {
          // Back on the sky island (a recoil jump off and on again): still waiting there.
          this.stage[e] = Stage.sky;
        } else if (onMap && (ent.onGround || ent.vel.y > 0)) {
          // Landed, or a pad on the map threw it (no more steering: it would miss the ledge).
          this.stage[e] = Stage.ground;
          ent.invulnerable = false;
        } else this.glide(session, ent, e);
      } else {
        const item = this.loot.walkOver(ent, config, world.tick);
        if (item) this.onLoot?.(e, item);
        this.useKey(session, ent, e);
        this.useSupplies(session, ent, e);
        if (zoneTick && this.zone.outside(ent.pos.x, ent.pos.z)) {
          ent.pendingDamage += Math.round(this.zone.damage() * ZONE_EVERY);
          ent.pendingDamageFrom = -1;
        }
      }
    }
    this.secrets.afterTick(world, this.host);
    if (this.alive <= 1 || (this.endOnPlayerDeath && this.place[0] !== 0)) this.finish();
  }

  /**
   * F (the player) picks up or swaps the nearest gun; a bot swaps by itself when it stands
   * on a gun better than its worst (it cannot press keys for that).
   */
  private useKey(session: Session, ent: EntityState, e: number): void {
    const { world } = session;
    const human = e === 0 && this.humanSeat;
    const cmd = session.command(e);
    const use = human && cmd !== null && (cmd.buttons & Buttons.use) !== 0;
    const pressed = use && !this.usePrev[e];
    this.usePrev[e] = use;
    const gun = pressed || !human ? this.loot.nearestUse(ent, world.tick) : null;
    if (!gun) return;
    if (gun.kind === 'chest') {
      const near = human || Math.hypot(gun.pos.x - ent.pos.x, gun.pos.z - ent.pos.z) < 1.4;
      if (near) this.loot.open(gun, this.seed + world.tick, world.config);
      return;
    }
    if (!human) {
      const near = Math.hypot(gun.pos.x - ent.pos.x, gun.pos.z - ent.pos.z) < 1.2;
      if (!near || !this.loot.wants(ent, gun, world.config.rules, world.config.weapon.maxHp))
        return;
      this.loot.swap(ent, gun, world.config, this.loot.worstSlot(ent));
    } else this.loot.swap(ent, gun, world.config);
    this.onLoot?.(e, gun);
  }

  /**
   * Bandages, medkits, shield cells and batteries (v4 M37 playtest): the player's keys start
   * one (br-supplies: one key per supply plus quick heal / quick shield, see SupplyKeys); a bot
   * uses one once nobody has hit it for a while and it has not fired. Firing or switching
   * weapons cancels a use.
   */
  private useSupplies(session: Session, ent: EntityState, e: number): void {
    const { world } = session;
    const config = world.config;
    const maxHp = config.weapon.maxHp;
    const cmd = session.command(e);
    const buttons = cmd ? cmd.buttons : 0;
    const before = this.buttonsPrev[e] ?? 0;
    const pressed = buttons & ~before;
    this.buttonsPrev[e] = buttons;
    const human = e === 0 && this.humanSeat;
    if (ent.useItem >= 0) {
      // The weapon bits ride on every command: a new choice is a change of them.
      const asked = ((buttons & WEAPON_SELECT_MASK) >> 6) - 1;
      const switched = (buttons & WEAPON_SELECT_MASK) !== (before & WEAPON_SELECT_MASK);
      const cancel =
        (buttons & Buttons.fire) !== 0 ||
        (!human && (pressed & (Buttons.heal | Buttons.shieldUp)) !== 0) ||
        (switched && asked >= 0 && asked !== ent.slot);
      if (cancel) {
        cancelUse(ent, config);
        if (human) this.supplyKeys.cancelled();
        return;
      }
      if (human && this.playerKeys(ent, e, this.supplyKeys.during(ent, buttons, before, config)))
        return;
      const done = tickUse(ent, config);
      if (done >= 0) {
        if (human) this.supplyKeys.finished();
        this.onSupplyDone?.(e, done);
      }
      return;
    }
    if (human) {
      this.playerKeys(ent, e, this.supplyKeys.idle(ent, buttons, before, config));
      return;
    }
    let k = -1;
    if (
      (buttons & Buttons.fire) === 0 &&
      // Not outside the zone: it runs in first (bot milestone: healing out there cost lives).
      !this.zone.outside(ent.pos.x, ent.pos.z) &&
      // In cover to heal (bot milestone), or nobody has hit it for a while.
      ((this.wantHeal[e] === true &&
        world.tick - (this.lastHitAt[e] ?? -1e9) > secondsToTicks(BOT_COVER_SAFE)) ||
        (world.tick - (this.lastHitAt[e] ?? -1e9) > secondsToTicks(BOT_SAFE) &&
          ent.ticksSinceShot > secondsToTicks(BOT_SAFE) / 2))
    ) {
      k = ent.hp < maxHp * HEAL_BELOW ? pickSupply(ent, false, config.rules, maxHp) : -1;
      if (k < 0) k = pickSupply(ent, true, config.rules, maxHp);
    }
    if (startUse(ent, k, config.rules, maxHp)) this.onSupplyStart?.(e, k);
  }

  /** Reports what the player's supply keys did; true when the use running changed. */
  private playerKeys(ent: EntityState, e: number, outcome: number): boolean {
    const keys = this.supplyKeys;
    if (outcome === KeyOutcome.start) this.onSupplyStart?.(e, keys.kind);
    else if (outcome === KeyOutcome.refuse)
      this.onSupplyRefused?.(keys.kind, keys.group, keys.reason);
    return outcome === KeyOutcome.start || outcome === KeyOutcome.cancel || ent.useItem < 0;
  }

  /**
   * Thrown off the sky island (bots at their time; everyone at the end): from where it
   * stands, out and up, fast enough to clear the edge (v4 M37 playtest: the old jump to the
   * edge in one tick looked like lag). Outward from the middle, so nobody flies into the
   * beacon; from the middle itself toward the landing spot (the player: where it looks).
   */
  private leap(
    ent: EntityState,
    e: number,
    sky: { x: number; y: number; z: number; half: number },
  ): void {
    let dx = ent.pos.x - sky.x;
    let dz = ent.pos.z - sky.z;
    const r = Math.hypot(dx, dz);
    if (r < 1.5) {
      dx = (this.targetX[e] as number) - sky.x;
      dz = (this.targetZ[e] as number) - sky.z;
      if ((e === 0 && this.humanSeat) || Math.hypot(dx, dz) < 1) {
        dx = -Math.sin(ent.yaw);
        dz = -Math.cos(ent.yaw);
      }
    }
    const len = Math.hypot(dx, dz) || 1;
    // Up at LAUNCH_UP, out fast enough to pass the boards' tips before it is down again.
    const air = (2 * LAUNCH_UP) / this.config.movement.gravity;
    const out = Math.max(LAUNCH_MIN, (sky.half + LAUNCH_CLEAR - r) / air);
    ent.vel.x = this.launchX[e] = (dx / len) * out;
    ent.vel.z = this.launchZ[e] = (dz / len) * out;
    ent.vel.y = LAUNCH_UP;
    ent.onGround = false;
    this.stage[e] = Stage.drop;
    if (e === 0) {
      this.targetX[e] = ent.pos.x;
      this.targetZ[e] = ent.pos.z;
    }
  }

  /** Gliding: the keys (bots: their landing spot) steer across, crouch dives. */
  private glide(session: Session, ent: EntityState, e: number): void {
    const rules = session.world.config.rules;
    // Still flying clear of the sky island after the throw: carried out, no steering yet (air
    // control would turn a bot back toward its waypoint up there).
    const sky = session.level.sky;
    if (
      sky &&
      ent.pos.y > sky.y - SKY_DEPTH &&
      Math.hypot(ent.pos.x - sky.x, ent.pos.z - sky.z) < sky.half + LAUNCH_CLEAR
    ) {
      ent.vel.x = this.launchX[e] ?? ent.vel.x;
      ent.vel.z = this.launchZ[e] ?? ent.vel.z;
      return;
    }
    let wx = 0;
    let wz = 0;
    let dive = false;
    const human = e === 0 && this.humanSeat;
    if (human || !session.command(e)) {
      const cmd = session.command(e);
      if (cmd) {
        const fx = -Math.sin(ent.yaw);
        const fz = -Math.cos(ent.yaw);
        wx = fx * cmd.moveZ + -fz * cmd.moveX;
        wz = fz * cmd.moveZ + fx * cmd.moveX;
        dive = (cmd.buttons & Buttons.crouch) !== 0;
      }
    } else {
      wx = (this.targetX[e] as number) - ent.pos.x;
      wz = (this.targetZ[e] as number) - ent.pos.z;
      dive = Math.hypot(wx, wz) < DIVE_NEAR;
      if (dive) wx = wz = 0;
    }
    const len = Math.hypot(wx, wz);
    const speed = len > 1e-6 ? rules.royaleGlideSpeed / len : 0;
    // Bots fly straight to their spot (their own keys still fight on); the player steers softly.
    const k = human ? GLIDE_STEER : 1;
    ent.vel.x += (wx * speed - ent.vel.x) * k;
    ent.vel.z += (wz * speed - ent.vel.z) * k;
    const fall = dive ? rules.royaleDiveFall : rules.royaleGlideFall;
    if (ent.vel.y < -fall) ent.vel.y = -fall;
  }

  /**
   * The saucer's beam let go of a fighter (island life): it glides down like off the sky
   * island; a bot steers on the way it was thrown and dives near the end of it.
   */
  private throwIntoGlide(e: number, ent: EntityState): void {
    this.stage[e] = Stage.drop;
    this.targetX[e] = ent.pos.x + ent.vel.x * 3;
    this.targetZ[e] = ent.pos.z + ent.vel.z * 3;
  }

  /** Battle Royale bots: an errand each, on the ground (see royaleBots.ts). */
  override steerBots(session: Session, botFor: (entity: number) => Bot | null): void {
    if (!this.bots || this.finished) return;
    const { world } = session;
    for (let i = 0; i < world.shotCount; i++) {
      const shot = world.shots[i];
      if (shot && !shot.pierced) this.bots.noise(shot.origin.x, shot.origin.z, world.tick);
    }
    this.bots.alive = this.alive;
    // A new skill only when the floor moves (a few times per match, never per tick; back
    // down on a restart).
    const floor = endgameFloor(this.alive);
    if (this.skillFor && floor !== this.floor) {
      this.floor = floor;
      for (const s of this.scores) botFor(s.entity)?.setSkill(this.skillFor(s.entity, floor));
    }
    for (const s of this.scores) {
      const bot = botFor(s.entity);
      if (!bot) continue;
      const me = world.entities[s.entity] as EntityState;
      // Each style sees and opens fire from its own range; none holds fire while it closes in.
      bot.sightRange = STYLE_SIGHT[this.bots.styleOf(s.entity)];
      bot.holdFireRushing = false;
      bot.alertWhenHit = true;
      bot.caution = STYLE_CAUTION[this.bots.styleOf(s.entity)];
      this.wantHeal[s.entity] = bot.wantsHeal;
      if (this.stage[s.entity] === Stage.sky && this.skyWait) {
        // Waiting for its jump: strolls over the sky island (nobody fights up there).
        const leave = this.leaveAt[s.entity] as number;
        this.skyWait.steer(
          bot,
          s.entity,
          me,
          world.tick,
          leave >= 0 ? leave - world.tick : -1,
          this.targetX[s.entity] as number,
          this.targetZ[s.entity] as number,
        );
        continue;
      }
      this.bots.steer(bot, s.entity, me, this.stage[s.entity] === Stage.ground, world.tick);
    }
  }

  /**
   * A supply drop as each shrink starts (v4 M35, "more fun"): a gold SMG or sniper falls for
   * `DROP_FALL` s onto a ground waypoint inside the next circle. Everyone sees it coming.
   */
  private supplyDrops(tick: number): void {
    const zone = this.zone;
    if (!zone.shrinking || zone.phase <= this.dropsDone || zone.phase >= zone.circles.length - 1)
      return;
    this.dropsDone = zone.phase;
    const next = zone.next();
    const ground = this.arena.waypoints;
    // The end spot lies inside every circle and on dry land: the fallback.
    let spot = { x: zone.end.x, y: 0, z: zone.end.z };
    for (let k = 0; k < 40; k++) {
      const w = ground[Math.floor(hash01(this.seed, zone.phase, 40 + k) * ground.length)];
      if (!w || w.pos.y > 0.5 || w.links.length < 3) continue;
      if (Math.hypot(w.pos.x - next.x, w.pos.z - next.z) > next.r * 0.7) continue;
      spot = { ...w.pos };
      break;
    }
    const weapon = hash01(this.seed, zone.phase, 39) < 0.5 ? WeaponId.smg : WeaponId.sniper;
    const item = this.loot.drop(spot, weapon, tick + secondsToTicks(DROP_FALL), this.config);
    this.onDrop?.(item);
  }

  private out(
    session: Session,
    e: number,
    killer: number,
    reason: 'kill' | 'ringOut' | 'fall' | 'zone',
  ): void {
    if (this.place[e] !== 0) return;
    // Everything it carried falls where it fell (onto the floor under it).
    const ent = session.world.entities[e] as EntityState;
    if (ent.pos.y > session.level.killY + 1) {
      down.x = 0;
      down.y = -1;
      down.z = 0;
      from.x = ent.pos.x;
      from.y = ent.pos.y + 0.5;
      from.z = ent.pos.z;
      const floor = raycastLevel(from, down, session.level.boxes, 60)
        ? from.y - rayHit.t
        : ent.pos.y;
      this.loot.dropAll(ent, { x: ent.pos.x, y: floor, z: ent.pos.z }, session.world.config.rules);
    }
    this.place[e] = this.alive;
    this.alive--;
    this.score(session.world, killer, e, reason);
    if (this.alive === 10 || this.alive === 5 || this.alive === 3 || this.alive === 2) {
      this.onMilestone?.(this.alive);
    }
  }

  private finish(): void {
    // The last one standing wins; if the player fell first, the others are still in (0).
    if (this.alive <= 1)
      for (const s of this.scores) if (this.place[s.entity] === 0) this.place[s.entity] = 1;
    this.finished = true;
    this.version++;
    this.onFinish?.(this.ranking());
  }
}
