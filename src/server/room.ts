import { Bot } from '../bot/bot';
import { DuelMode } from '../game/modes/duel';
import { Session } from '../game/session';
import { botDifficulties, WeaponId, type BotLevel, type GameConfig } from '../sim/config';
import { createInputCmd } from '../sim/input';
import { ENTITY_FIELDS, writeEntity } from '../sim/serialize';
import {
  Buttons,
  WEAPON_SELECT_MASK,
  type EntityState,
  type InputCmd,
  type LevelDef,
  type Vec3,
} from '../sim/types';
import {
  MAX_REWIND_TICKS,
  SNAPSHOT_EVERY,
  type ServerMsg,
  type WireCmd,
  type WireEvent,
  type WireShot,
} from '../net/protocol';
import { isValidCmd, RateLimiter, TickOrder } from '../net/validate';
import { applyArenaRoundTimes } from '../game/arenaRules';

/** A connected client as the room sees it (a WebSocket in production, a fake in tests). */
export interface Peer {
  send(msg: ServerMsg): void;
  close(reason: string): void;
}

/** Rejected inputs (bad values, flooding) a client may send before it is kicked. */
const MAX_REJECTED = 240;
const HISTORY = 32;

interface Slot {
  peer: Peer;
  queue: Map<number, WireCmd>;
  cmd: InputCmd;
  /** Last input tick the server applied for this player. */
  ack: number;
  /** Server tick at which this player saw the opponent when giving the current input. */
  viewTick: number;
  limiter: RateLimiter;
  order: TickOrder;
  rejected: number;
  late: number;
  wantsRematch: boolean;
  /** Weapon for the next round (`WeaponId`, -1 = free choice), M21. */
  loadout: number;
}

/**
 * One private 1v1 room (SPEC M8): an authoritative duel with the same sim as the client.
 * Only InputCmds come in, validated; snapshots with the full state go out at 30 Hz.
 * Player 1 is entity 0, player 2 entity 1 (the duel's "bot" seat). In a practice room a
 * server bot takes entity 1: it only produces InputCmds from the server world, like offline.
 */
export class Room {
  readonly session: Session;
  readonly mode: DuelMode;
  private readonly slots: [Slot | null, Slot | null] = [null, null];
  private started = false;
  /** Rounds started so far (the server bot changes its weapon per round). */
  private rounds = 0;
  private readonly history = new Float64Array(HISTORY * 2 * 3);
  private readonly rewound = { x: 0, y: 0, z: 0 };
  private shots: WireShot[] = [];
  private events: WireEvent[] = [];
  private readonly bot: Bot | null;

  constructor(
    readonly code: string,
    readonly level: LevelDef,
    readonly config: GameConfig,
    readonly botLevel: BotLevel | null = null,
    private readonly botSeed = 1,
  ) {
    applyArenaRoundTimes(config, level.id);
    const duel = level.duel as NonNullable<LevelDef['duel']>;
    this.mode = new DuelMode(duel, this.botSeed);
    config.weapon.infiniteAmmo = false; // duels count rounds and reload (M16)
    config.movement.infiniteSlides = false; // slides cost charges in fights
    config.movement.hopFatigue = true; // endless bunny hops weaken
    this.session = new Session(level, config, this.mode, 1);
    this.bot = botLevel ? new Bot(duel, botDifficulties[botLevel], this.botSeed) : null;
    this.mode.onRespawn = (side, yaw) => {
      if (side === 1) this.bot?.reset(yaw);
    };
    this.session.onShot = (s) =>
      this.shots.push([
        s.shooter,
        s.origin.x,
        s.origin.y,
        s.origin.z,
        s.end.x,
        s.end.y,
        s.end.z,
        s.normal.x,
        s.normal.y,
        s.normal.z,
        s.hitEntity,
        s.headshot ? 1 : 0,
        s.recoil ? 1 : 0,
        s.weapon,
        s.pierced ? 1 : 0,
        s.groundRecoilBlocked ? 1 : 0,
        s.secondary ? 1 : 0,
      ]);
    this.session.onEvent = (e) => this.events.push([e.kind, e.entity, e.value, e.other]);
    this.session.world.hitPosition = (shooter, target) => this.lagCompensated(shooter, target);
  }

  get tick(): number {
    return this.session.world.tick;
  }

  /** Connected people (the server bot does not count). */
  get playerCount(): number {
    return (this.slots[0] ? 1 : 0) + (this.slots[1] ? 1 : 0);
  }

  private get seatsForPeople(): number {
    return this.bot ? 1 : 2;
  }

  get isStarted(): boolean {
    return this.started;
  }

  /** Seats a peer; returns its entity index, or null if the room is full. */
  join(peer: Peer): number | null {
    const free = this.slots[0] === null ? 0 : this.slots[1] === null && !this.bot ? 1 : -1;
    if (free < 0) return null;
    const index: 0 | 1 = free === 0 ? 0 : 1;
    this.slots[index] = {
      peer,
      queue: new Map(),
      cmd: createInputCmd(),
      ack: -1,
      viewTick: -1,
      limiter: new RateLimiter(),
      order: new TickOrder(),
      rejected: 0,
      late: 0,
      wantsRematch: false,
      loadout: -1,
    };
    peer.send({
      t: 'welcome',
      code: this.code,
      you: index,
      levelId: this.level.id,
      config: this.config,
      serverTick: this.tick,
      bot: this.botLevel,
    });
    if (this.playerCount === this.seatsForPeople) this.start();
    return index;
  }

  /** With `peer`, a late close of a kicked client cannot remove who took its seat since. */
  leave(index: number, peer?: Peer): void {
    const slot = this.slots[index];
    if (peer && slot?.peer !== peer) return;
    this.slots[index] = null;
    this.started = false;
    this.slots[index === 0 ? 1 : 0]?.peer.send({ t: 'opponentLeft' });
  }

  /** Ends the room for everybody in it, with a message they can read. */
  closeAll(message: string): void {
    for (const slot of this.slots) {
      slot?.peer.send({ t: 'error', message });
      slot?.peer.close('room closed');
    }
  }

  /** Never trusts the client: bad, duplicate, too-far-ahead or flooding inputs are dropped. */
  onInput(index: number, cmds: unknown, nowMs: number): void {
    const slot = this.slots[index];
    if (!slot || !Array.isArray(cmds)) return;
    if (!slot.limiter.allow(nowMs, cmds.length)) {
      this.reject(slot, index, cmds.length);
      return;
    }
    for (const c of cmds) {
      if (!isValidCmd(c)) {
        this.reject(slot, index, 1);
        continue;
      }
      const verdict = slot.order.check(c[0], this.tick);
      if (verdict === 'ok') slot.queue.set(c[0], c);
      else if (verdict === 'old') slot.late++;
    }
  }

  /** A player picks the weapon for the next round; only between rounds. */
  setLoadout(index: number, weapon: number): void {
    const slot = this.slots[index];
    // A class (v3 M29): the sniper or the SMG next to the pistol.
    if (
      !slot ||
      !Number.isInteger(weapon) ||
      (weapon !== WeaponId.sniper && weapon !== WeaponId.smg)
    )
      return;
    if (this.started && !this.mode.finished) return;
    slot.loadout = weapon;
  }

  rematch(index: number): void {
    const slot = this.slots[index];
    if (!slot || !this.mode.finished) return;
    slot.wantsRematch = true;
    if (this.people().every((s) => s?.wantsRematch)) this.start();
  }

  /** One server tick (call at 60 Hz). Does nothing until all seats are taken. */
  step(): void {
    if (!this.started) return;
    const t = this.tick;
    const { entities } = this.session.world;
    // Tick-start positions, for lag compensation of shots in later ticks.
    for (let e = 0; e < 2; e++) {
      const p = (entities[e] as EntityState).pos;
      const o = ((t % HISTORY) * 2 + e) * 3;
      this.history[o] = p.x;
      this.history[o + 1] = p.y;
      this.history[o + 2] = p.z;
    }
    for (const slot of this.slots) if (slot) this.takeInput(slot, t);
    const a = this.slots[0] as Slot;
    // The bot decides on the tick-start state, like offline (DuelMatch).
    const b = this.bot ? this.bot.think(this.session.world, 1, 0) : (this.slots[1] as Slot).cmd;
    this.session.setCommand(1, b);
    this.session.tick(a.cmd);
    if (this.tick % SNAPSHOT_EVERY === 0) this.broadcast();
  }

  /** Stats for logs and tests. */
  stats(index: number): { ack: number; late: number; rejected: number } | null {
    const s = this.slots[index];
    return s ? { ack: s.ack, late: s.late, rejected: s.rejected } : null;
  }

  /** The seats people play on (one in a practice room). */
  private people(): (Slot | null)[] {
    return this.slots.slice(0, this.seatsForPeople);
  }

  private start(): void {
    const people = this.people();
    if (people.some((s) => s === null)) return;
    for (const slot of people as Slot[]) {
      slot.wantsRematch = false;
      slot.queue.clear();
      // Clients step the first ticks of a round idle; the server must match that.
      Object.assign(slot.cmd, createInputCmd());
      slot.viewTick = -1;
    }
    // Other spawn rolls every round.
    this.mode.reseed(this.botSeed + (this.rounds + 1) * 7919);
    if (this.rounds > 0) this.bot?.newRound();
    this.session.restart();
    // Each side plays the round with its picked weapon; the server bot takes one of its own.
    const { entities } = this.session.world;
    for (let i = 0; i < 2; i++) {
      const e = entities[i] as EntityState;
      const slot = this.slots[i];
      const skill = this.botLevel ? botDifficulties[this.botLevel] : null;
      const botClasses = skill ? skill.weapons.filter((w) => w !== WeaponId.pistol) : [];
      e.loadout = slot
        ? slot.loadout
        : skill
          ? (botClasses[this.rounds % Math.max(1, botClasses.length)] ?? WeaponId.pistol)
          : -1;
      if (e.loadout >= 0) e.weapon = e.loadout;
    }
    this.rounds++;
    const botGun = (entities[1] as EntityState).loadout;
    if (botGun >= 0) this.bot?.setArms([...new Set([WeaponId.pistol, botGun])]);
    this.bot?.reset((entities[1] as EntityState).yaw);
    this.started = true;
    this.shots = [];
    this.events = [];
    for (const slot of this.slots) slot?.peer.send({ t: 'start', serverTick: this.tick });
  }

  private takeInput(slot: Slot, t: number): void {
    const wire = slot.queue.get(t);
    const c = slot.cmd;
    if (wire) {
      slot.queue.delete(t);
      c.moveX = wire[1];
      c.moveZ = wire[2];
      c.yaw = wire[3];
      c.pitch = wire[4];
      c.buttons = wire[5];
      slot.viewTick = wire[6];
      slot.ack = t;
    } else {
      // Missing input: keep moving, looking, crouching, aiming and the weapon choice, but
      // never invent a jump, a shot or a reload.
      c.buttons &= Buttons.crouch | Buttons.aim | WEAPON_SELECT_MASK;
    }
    for (const k of slot.queue.keys()) if (k < t) slot.queue.delete(k);
  }

  private lagCompensated(shooter: number, target: number): Readonly<Vec3> | null {
    const slot = this.slots[shooter];
    if (!slot || slot.viewTick < 0 || target > 1) return null;
    const rewind = Math.min(MAX_REWIND_TICKS, Math.max(0, this.tick - slot.viewTick));
    if (rewind === 0) return null;
    const o = (((this.tick - rewind) % HISTORY) * 2 + target) * 3;
    this.rewound.x = this.history[o] as number;
    this.rewound.y = this.history[o + 1] as number;
    this.rewound.z = this.history[o + 2] as number;
    return this.rewound;
  }

  private broadcast(): void {
    const { entities } = this.session.world;
    const state: number[] = new Array(entities.length * ENTITY_FIELDS);
    entities.forEach((e, i) => writeEntity(e, state, i * ENTITY_FIELDS));
    const base = {
      t: 'snapshot' as const,
      tick: this.tick,
      entities: state,
      scores: [this.mode.scores[0], this.mode.scores[1]] as [number, number],
      ticksLeft: this.mode.ticksLeft(this.tick),
      finished: this.mode.finished,
      shots: this.shots,
      events: this.events,
    };
    for (const slot of this.slots) slot?.peer.send({ ...base, ack: slot.ack, late: slot.late });
    this.shots = [];
    this.events = [];
  }

  private reject(slot: Slot, index: number, count: number): void {
    slot.rejected += count;
    if (slot.rejected > MAX_REJECTED) {
      slot.peer.close('too many invalid or excess inputs');
      this.leave(index);
    }
  }
}
