import type { BotLevel, GameConfig } from '../sim/config';

/**
 * Bump when messages change incompatibly or the shared sim changes (both sides must step
 * the same physics); client and server must match. v4: M11 movement; v5: M14 wall-kicks;
 * v6: M15 no wall-kicks, grounded movement; v7: M16 guns (aim, reload, weapon bits in the
 * buttons, longer entity state, weapon per shot); v8: M21 weapon pick before a round;
 * v9: M22 knife (three weapon bits).
 */
export const PROTOCOL_VERSION = 15;

/** [tick, moveX, moveZ, yaw, pitch, buttons, viewTick]: an InputCmd plus lag-comp info. */
export type WireCmd = [number, number, number, number, number, number, number];

/** [shooter, ox, oy, oz, ex, ey, ez, nx, ny, nz, hitEntity, headshot, recoil, weapon, pierced, groundRecoilBlocked, secondary]. */
export type WireShot = number[];

/** [kind, entity, value, other] of a SimEvent. */
export type WireEvent = [number, number, number, number];

export type ClientMsg =
  /** `bot`: a practice room where a server bot takes the second seat (M9). */
  | { t: 'create'; v: number; bot?: BotLevel; levelId?: string }
  | { t: 'inspect'; v: number; code: string }
  | { t: 'join'; v: number; code: string }
  | { t: 'input'; cmds: WireCmd[] }
  | { t: 'ping'; id: number }
  | { t: 'rematch' }
  /** The weapon this player uses next round (`WeaponId`; -1 any), M21. */
  | { t: 'loadout'; weapon: number };

export interface SnapshotMsg {
  t: 'snapshot';
  /** Server tick the state belongs to (after stepping tick - 1). */
  tick: number;
  /** Last input tick of yours the server has applied (-1 if none yet). */
  ack: number;
  /** Your inputs that arrived too late so far (the server used a stand-in for them). */
  late: number;
  /** All entities, ENTITY_FIELDS numbers each (see sim/serialize.ts). */
  entities: number[];
  scores: [number, number];
  ticksLeft: number;
  finished: boolean;
  /** Shots and events since the previous snapshot. */
  shots: WireShot[];
  events: WireEvent[];
}

export type ServerMsg =
  | { t: 'roomInfo'; levelId: string }
  | {
      t: 'welcome';
      code: string;
      you: number;
      levelId: string;
      config: GameConfig;
      serverTick: number;
      /** Difficulty of the server bot in a practice room, else null. */
      bot: BotLevel | null;
    }
  | { t: 'start'; serverTick: number }
  | SnapshotMsg
  | { t: 'pong'; id: number; serverTick: number }
  | { t: 'opponentLeft' }
  | { t: 'error'; message: string };

/** Ticks between snapshots (60 Hz sim, 30 Hz snapshots). */
export const SNAPSHOT_EVERY = 2;
/** Furthest the server rewinds a target for lag compensation: 200 ms. */
export const MAX_REWIND_TICKS = 12;
