import { levels } from '../../levels';
import {
  cloneConfig,
  defaultConfig,
  TICK_RATE,
  type BotLevel,
  type GameConfig,
} from '../../sim/config';
import { EMPTY_CMD } from '../../sim/input';
import { ENTITY_FIELDS, readEntity } from '../../sim/serialize';
import { stepWorld } from '../../sim/step';
import {
  ONLINE_BUTTONS,
  SimEventKind,
  type EntityState,
  type InputCmd,
  type LevelDef,
  type ShotEvent,
  type SimEvent,
  type Vec3,
} from '../../sim/types';
import { vec3 } from '../../sim/vec';
import { addEntity, createWorld, type World } from '../../sim/world';
import {
  PROTOCOL_VERSION,
  type ClientMsg,
  type ServerMsg,
  type SnapshotMsg,
  type WireCmd,
} from '../protocol';
import { OpponentBuffer } from './opponentBuffer';
import { ServerClock } from './serverClock';

/** Local entity indices: the client always sees itself as 0 and the opponent as 1. */
export const ME = 0;
/** Server ticks (0.5 s) after a hit, life change or late input that explain a correction. */
const CAUSE_WINDOW = 30;
export const OPP = 1;
/** The opponent is shown this many ticks in the past (100 ms, SPEC M8). */
const INTERP_TICKS = 6;
/** Extra lead so inputs arrive before their tick despite jitter: base + k x jitter (ms). */
const LEAD_MARGIN_MS = 15;
const LEAD_JITTER_FACTOR = 2;
/** Corrections above this are shown at once instead of smoothed (m); so are deaths/respawns. */
const SNAP_DISTANCE = 6;
/** Visual smoothing of a correction (s, time constant). */
const SMOOTH_TAU = 0.12;
const MAX_TICKS_PER_FRAME = 5;
/** Own events the client predicts (and therefore ignores in snapshots). */
const PREDICTED_EVENTS = new Set<number>([
  SimEventKind.jump,
  SimEventKind.land,
  SimEventKind.slideStart,
]);

/** Why the server's state differed from the prediction. */
export type CorrectionCause = 'hit' | 'life' | 'late' | 'other';

export interface Correction {
  atMs: number;
  /** m between predicted and server-corrected position. */
  distance: number;
  /** hit: an impact shortly before; life: death, ring-out or respawn; late: an input
   * reached the server after its tick; other: unexplained (should not happen). */
  cause: CorrectionCause;
}

/**
 * Online client (SPEC M8): predicts its own player with the same sim, reconciles with
 * every server snapshot (adopt the server state, replay unacknowledged inputs), shows the
 * opponent interpolated in the past and smooths visible corrections. Locally the player is
 * always entity 0 and the opponent entity 1, whatever seat the server assigned (`you`), so
 * the offline rendering, HUD and feedback code works unchanged.
 */
export class NetClient {
  code = '';
  /** Seat (entity index) on the server. */
  you = -1;
  readonly level: LevelDef;
  readonly config: GameConfig;
  readonly world: World;
  started = false;
  /** [own score, opponent score]. */
  scores: [number, number] = [0, 0];
  ticksLeft = 0;
  finished = false;
  readonly clock = new ServerClock();
  /** Added to the drawn own position; decays to zero. */
  readonly renderOffset = vec3();
  readonly corrections: Correction[] = [];

  onWelcome: (() => void) | null = null;
  onStart: (() => void) | null = null;
  /** The server placed us at a spawn (round start, respawn): face `yaw` from now on. */
  onSpawn: ((yaw: number) => void) | null = null;
  onOpponentLeft: (() => void) | null = null;
  onError: ((message: string) => void) | null = null;
  /** Own predicted shots (no hit info) and the opponent's shots from the server. */
  onShot: ((shot: Readonly<ShotEvent>) => void) | null = null;
  /** Own shots the server confirmed as hits. */
  onConfirmedHit: ((shot: Readonly<ShotEvent>) => void) | null = null;
  onEvent: ((event: Readonly<SimEvent>) => void) | null = null;

  private nextTick = -1;
  private readonly pending = new Map<number, InputCmd>();
  private outbox: WireCmd[] = [];
  private readonly opponentBuffer = new OpponentBuffer();
  private readonly prevPos = vec3();
  private readonly cmds: InputCmd[] = [];
  private readonly pingSent = new Map<number, number>();
  private pingId = 0;
  // Server ticks of the last hit, life change and late input: corrections within
  // CAUSE_WINDOW ticks after them are explained. Game time, not wall-clock time, so a
  // stalled tab does not let the window run out before the correction shows.
  private lastHitTick = -Infinity;
  private lastLifeTick = -Infinity;
  private serverLate = 0;
  private lastLateTick = -Infinity;
  private readonly shot: ShotEvent = {
    shooter: 0,
    origin: vec3(),
    end: vec3(),
    normal: vec3(),
    hitEntity: -1,
    hitSomething: false,
    headshot: false,
    recoil: false,
    weapon: 0,
    pierced: false,
  };
  private readonly event: SimEvent = { kind: 0, entity: 0, value: 0, other: -1 };

  constructor(
    private readonly send: (msg: ClientMsg) => void,
    private readonly now: () => number,
    level: LevelDef = levels['duel-1'] as LevelDef,
  ) {
    this.level = level;
    this.config = cloneConfig(defaultConfig);
    this.world = createWorld(level, this.config);
    addEntity(this.world, level.spawn, level.spawnYaw);
    addEntity(this.world, level.spawn, level.spawnYaw);
  }

  /** Server seat -> local index (ME / OPP), -1 stays -1. */
  private local(serverIndex: number): number {
    if (serverIndex < 0) return serverIndex;
    return serverIndex === this.you ? ME : OPP;
  }

  /** `bot`: practice room against a server bot. */
  create(bot?: BotLevel): void {
    this.send(
      bot
        ? { t: 'create', v: PROTOCOL_VERSION, bot, levelId: this.level.id }
        : { t: 'create', v: PROTOCOL_VERSION, levelId: this.level.id },
    );
  }

  join(code: string): void {
    this.send({ t: 'join', v: PROTOCOL_VERSION, code });
  }

  ping(): void {
    const id = ++this.pingId;
    this.pingSent.set(id, this.now());
    this.send({ t: 'ping', id });
  }

  rematch(): void {
    this.send({ t: 'rematch' });
  }

  receive(msg: ServerMsg): void {
    const now = this.now();
    switch (msg.t) {
      case 'welcome':
        this.welcome(msg.code, msg.you, msg.levelId, msg.config);
        this.clock.observe(msg.serverTick, now);
        this.onWelcome?.();
        break;
      case 'start':
        this.started = true;
        this.finished = false;
        this.nextTick = -1; // re-align with the server on the next snapshot
        this.pending.clear();
        this.outbox = [];
        this.opponentBuffer.clear();
        // The server's ticks count from here: a rematch starts over at 0, and while a host
        // waited for an opponent they stood still. Old tick marks mean nothing any more.
        this.clock.resync(msg.serverTick, now);
        this.lastHitTick = -Infinity;
        this.lastLifeTick = -Infinity;
        this.lastLateTick = -Infinity;
        this.onStart?.();
        break;
      case 'pong': {
        const sent = this.pingSent.get(msg.id);
        if (sent !== undefined) {
          this.pingSent.delete(msg.id);
          this.clock.addRtt(now - sent);
        }
        if (this.started) this.clock.observe(msg.serverTick, now);
        break;
      }
      case 'snapshot':
        this.clock.observe(msg.tick, now);
        this.snapshot(msg, now);
        break;
      case 'opponentLeft':
        this.started = false;
        this.onOpponentLeft?.();
        break;
      case 'error':
        this.onError?.(msg.message);
        break;
    }
  }

  /** The tick the client should be predicting now: half a round trip plus a margin ahead. */
  private targetTick(): number {
    const margin = LEAD_MARGIN_MS + LEAD_JITTER_FACTOR * this.clock.rttDevMs;
    const lead = Math.ceil(((this.clock.rttMs / 2 + margin) * TICK_RATE) / 1000) + 1;
    return Math.floor(this.clock.tickAt(this.now())) + lead;
  }

  /** Ticks to predict this frame (the client runs ahead of the server, see targetTick). */
  ticksDue(): number {
    if (!this.started || this.nextTick < 0) return 0;
    return Math.max(0, Math.min(MAX_TICKS_PER_FRAME, this.targetTick() - this.nextTick + 1));
  }

  /** Predicts one tick with the player's command and queues it for the server. */
  predict(cmd: InputCmd): void {
    const world = this.world;
    if (!world || this.nextTick < 0) return;
    const tick = this.nextTick++;
    const me = world.entities[ME] as EntityState;
    this.prevPos.x = me.pos.x;
    this.prevPos.y = me.pos.y;
    this.prevPos.z = me.pos.z;
    // Battle Royale keys (pick up, supplies) mean nothing online and the server refuses them.
    const copy = { ...cmd, tick, buttons: cmd.buttons & ONLINE_BUTTONS };
    this.pending.set(tick, copy);
    const viewTick = Math.max(-1, Math.floor(this.clock.tickAt(this.now()) - INTERP_TICKS));
    this.outbox.push([tick, copy.moveX, copy.moveZ, copy.yaw, copy.pitch, copy.buttons, viewTick]);
    this.step(copy, tick);
    for (let i = 0; i < world.shotCount; i++) {
      const s = world.shots[i] as ShotEvent;
      if (s.shooter !== ME || s.pierced) continue;
      // Hits only count once the server confirms them: no false hit markers.
      this.onShot?.({
        ...s,
        hitEntity: -1,
        hitSomething: s.hitEntity >= 0 ? false : s.hitSomething,
      });
    }
    for (let i = 0; i < world.eventCount; i++) {
      const e = world.events[i] as SimEvent;
      if (e.entity === ME && PREDICTED_EVENTS.has(e.kind)) this.onEvent?.(e);
    }
  }

  /** Sends the queued inputs (once per frame). */
  flush(): void {
    if (this.outbox.length === 0) return;
    this.send({ t: 'input', cmds: this.outbox });
    this.outbox = [];
  }

  /** Per frame: opponent interpolation and decay of the correction offset. */
  update(dtSeconds: number): void {
    const renderTick = this.clock.tickAt(this.now()) - INTERP_TICKS;
    this.opponentBuffer.sample(renderTick, this.world.entities[OPP] as EntityState);
    const k = Math.exp(-dtSeconds / SMOOTH_TAU);
    this.renderOffset.x *= k;
    this.renderOffset.y *= k;
    this.renderOffset.z *= k;
  }

  /** ViewSession: the opponent is entity 1. */
  readonly firstBot = OPP;

  get player(): EntityState {
    return this.world.entities[ME] as EntityState;
  }

  /** ViewSession: own position predicted and smoothed; the opponent is already interpolated. */
  interpolatedPosition(index: number, alpha: number, out: Vec3): Vec3 {
    if (index === ME) this.ownPosition(alpha, out);
    else {
      const e = this.world.entities[index] as EntityState;
      out.x = e.pos.x;
      out.y = e.pos.y;
      out.z = e.pos.z;
    }
    return out;
  }

  /** Own position blended between the last two predicted ticks, plus the smoothing offset. */
  ownPosition(alpha: number, out: { x: number; y: number; z: number }): void {
    const me = this.world.entities[ME] as EntityState;
    out.x = this.prevPos.x + (me.pos.x - this.prevPos.x) * alpha + this.renderOffset.x;
    out.y = this.prevPos.y + (me.pos.y - this.prevPos.y) * alpha + this.renderOffset.y;
    out.z = this.prevPos.z + (me.pos.z - this.prevPos.z) * alpha + this.renderOffset.z;
  }

  private welcome(code: string, you: number, levelId: string, config: GameConfig): void {
    if (levelId !== this.level.id) {
      this.onError?.(`server plays ${levelId}, this client ${this.level.id}`);
      return;
    }
    this.code = code;
    this.you = you;
    // The server's values are the truth (same object the world reads).
    Object.assign(this.config.body, config.body);
    Object.assign(this.config.movement, config.movement);
    Object.assign(this.config.weapon, config.weapon);
    config.guns.forEach((g, i) => Object.assign(this.config.guns[i] ?? {}, g));
    Object.assign(this.config.rules, config.rules);
  }

  /** Steps the prediction as server tick `tick` (spread and kick noise depend on the tick). */
  private step(cmd: Readonly<InputCmd>, tick: number): void {
    this.world.tick = tick;
    this.cmds[ME] = cmd;
    this.cmds[OPP] = EMPTY_CMD; // the opponent is not predicted
    stepWorld(this.world, this.cmds, true);
  }

  private snapshot(msg: SnapshotMsg, now: number): void {
    const [s0, s1] = msg.scores;
    this.scores = this.you === 0 ? [s0, s1] : [s1, s0];
    this.ticksLeft = msg.ticksLeft;
    this.finished = msg.finished;
    this.opponentBuffer.push(msg.tick, msg.entities, this.you === 0 ? 1 : 0);
    const me = this.world.entities[ME] as EntityState;
    for (const [kind, serverEntity, value, other] of msg.events) {
      const entity = this.local(serverEntity);
      if (entity === ME && kind === SimEventKind.damage) this.lastHitTick = msg.tick;
      if (entity === ME && PREDICTED_EVENTS.has(kind)) continue;
      this.event.kind = kind;
      this.event.entity = entity;
      this.event.value = value;
      this.event.other = this.local(other);
      this.onEvent?.(this.event);
    }
    for (const w of msg.shots) {
      // Prediction sees the floor, but the server can confirm a target intercepted the shot.
      if (w[0] === this.you && w[15] === 1) this.lastHitTick = msg.tick;
      this.emitServerShot(w);
    }

    if (this.nextTick < 0) {
      // First snapshot after the start: adopt it and jump ahead to the lead tick. The ticks
      // in between get no input from us, so step them the way the server will: idle.
      readEntity(msg.entities, this.you * ENTITY_FIELDS, me);
      this.onSpawn?.(this.spawnYaw(me));
      const start = Math.max(msg.tick, this.targetTick());
      for (let t = msg.tick; t < start; t++) this.step(EMPTY_CMD, t);
      this.prevPos.x = me.pos.x;
      this.prevPos.y = me.pos.y;
      this.prevPos.z = me.pos.z;
      this.nextTick = start;
      return;
    }

    // Reconcile: the server state is the truth at msg.tick; replay our inputs from there.
    const oldX = me.pos.x;
    const oldY = me.pos.y;
    const oldZ = me.pos.z;
    const wasAlive = me.alive;
    readEntity(msg.entities, this.you * ENTITY_FIELDS, me);
    if (me.alive !== wasAlive) this.lastLifeTick = msg.tick;
    // Respawned: the inputs replayed below still look the old way, new ones should not.
    if (me.alive && !wasAlive) this.onSpawn?.(this.spawnYaw(me));
    // A hit is collected in one tick and applied in the next: a snapshot in between already
    // carries it, the damage event only comes with the next one.
    const p = me.pendingImpulse;
    if (me.pendingDamage > 0 || p.x !== 0 || p.y !== 0 || p.z !== 0) this.lastHitTick = msg.tick;
    // The server applied a stand-in for any of our inputs between ack and its tick, or for
    // inputs it got too late (a stalled tab sends a burst of old ticks).
    if (msg.late > this.serverLate) {
      this.serverLate = msg.late;
      this.lastLateTick = msg.tick;
    }
    const late = msg.ack < msg.tick - 1 || msg.tick - this.lastLateTick < CAUSE_WINDOW;
    for (const t of this.pending.keys()) if (t <= msg.ack || t < msg.tick) this.pending.delete(t);
    for (let t = msg.tick; t < this.nextTick; t++) this.step(this.pending.get(t) ?? EMPTY_CMD, t);
    const dx = me.pos.x - oldX;
    const dy = me.pos.y - oldY;
    const dz = me.pos.z - oldZ;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance > 1e-6) {
      let cause: CorrectionCause = 'other';
      if (msg.tick - this.lastHitTick < CAUSE_WINDOW) cause = 'hit';
      else if (msg.tick - this.lastLifeTick < CAUSE_WINDOW || distance > SNAP_DISTANCE)
        cause = 'life';
      else if (late) cause = 'late';
      this.corrections.push({ atMs: now, distance, cause });
      // Knockback is smoothed; teleports (death, ring-out, respawn) are not.
      if (cause === 'life') {
        this.renderOffset.x = 0;
        this.renderOffset.y = 0;
        this.renderOffset.z = 0;
      } else {
        this.renderOffset.x -= dx;
        this.renderOffset.y -= dy;
        this.renderOffset.z -= dz;
      }
    }
  }

  /**
   * Facing of the spawn we were just placed at. The snapshot's yaw does not tell: the server
   * already stepped us with our last (or an empty) input, which turns us the old way.
   */
  private spawnYaw(me: EntityState): number {
    let best = me.yaw;
    let bestDist = Infinity;
    for (const s of this.level.duel?.spawns ?? []) {
      const d = (s.pos.x - me.pos.x) ** 2 + (s.pos.z - me.pos.z) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = s.yaw;
      }
    }
    return best;
  }

  private emitServerShot(w: readonly number[]): void {
    const s = this.shot;
    s.shooter = this.local(w[0] ?? -1);
    s.origin.x = w[1] ?? 0;
    s.origin.y = w[2] ?? 0;
    s.origin.z = w[3] ?? 0;
    s.end.x = w[4] ?? 0;
    s.end.y = w[5] ?? 0;
    s.end.z = w[6] ?? 0;
    s.normal.x = w[7] ?? 0;
    s.normal.y = w[8] ?? 0;
    s.normal.z = w[9] ?? 0;
    s.hitEntity = this.local(w[10] ?? -1);
    s.headshot = w[11] === 1;
    s.recoil = w[12] === 1;
    s.weapon = w[13] ?? 0;
    s.pierced = w[14] === 1;
    s.groundRecoilBlocked = w[15] === 1;
    s.secondary = w[16] === 1;
    s.hitSomething = s.hitEntity >= 0 || s.normal.x !== 0 || s.normal.y !== 0 || s.normal.z !== 0;
    if (s.shooter === ME) {
      if (s.hitEntity >= 0) this.onConfirmedHit?.(s);
    } else this.onShot?.(s);
  }
}
