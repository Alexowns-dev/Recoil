import { cloneConfig, type GameConfig } from '../sim/config';
import { hashWorld } from '../sim/hash';
import { createInputCmd } from '../sim/input';
import type { LevelDef } from '../sim/types';
import { TimeTrialMode } from './modes/timeTrial';
import { Session } from './session';

export const REPLAY_FORMAT = 'kickflip-replay';
export const REPLAY_VERSION = 1;
const FIELDS = 6;

export interface ReplayResult {
  finished: boolean;
  /** Run time in ticks (start gate to finish), 0 if not finished. */
  ticks: number;
  splits: number[];
  /** State hash after the last input; bit-exact on the same JS engine only. */
  hash: number;
}

/**
 * A run as data (SPEC 5 M5): every InputCmd since the restart plus the config and level
 * version it was played with. Re-simulating it reproduces the run exactly.
 */
export interface ReplayFile {
  format: typeof REPLAY_FORMAT;
  version: number;
  levelId: string;
  levelVersion: number;
  config: GameConfig;
  /** Flat [tick, moveX, moveZ, yaw, pitch, buttons] per tick. */
  inputs: number[];
  result: ReplayResult;
}

export function createReplay(session: Session, mode: TimeTrialMode): ReplayFile {
  const cmd = createInputCmd();
  const inputs: number[] = [];
  for (let i = 0; i < session.recorder.length; i++) {
    session.recorder.read(i, cmd);
    inputs.push(cmd.tick, cmd.moveX, cmd.moveZ, cmd.yaw, cmd.pitch, cmd.buttons);
  }
  return {
    format: REPLAY_FORMAT,
    version: REPLAY_VERSION,
    levelId: session.level.id,
    levelVersion: session.level.version,
    config: cloneConfig(session.world.config),
    inputs,
    result: resultOf(session, mode),
  };
}

function resultOf(session: Session, mode: TimeTrialMode): ReplayResult {
  return {
    finished: mode.finished,
    ticks: mode.finished ? mode.elapsedTicks(session.world.tick) : 0,
    splits: [...mode.splits],
    hash: hashWorld(session.world),
  };
}

/** Parses and sanity-checks a replay file; throws with a readable message. */
export function parseReplay(json: string): ReplayFile {
  const data = JSON.parse(json) as Partial<ReplayFile>;
  if (data.format !== REPLAY_FORMAT) throw new Error('not a kickflip replay');
  if (data.version !== REPLAY_VERSION)
    throw new Error(`unsupported replay version ${data.version}`);
  if (!Array.isArray(data.inputs) || data.inputs.length % FIELDS !== 0) {
    throw new Error('replay inputs are malformed');
  }
  if (!data.config || !data.result || typeof data.levelId !== 'string') {
    throw new Error('replay is incomplete');
  }
  return data as ReplayFile;
}

/**
 * Runs recorded before M10 lack the sprint values: their ground speed was also the air
 * speed and slides had no boost. Filling them in this way keeps old runs exact.
 */
export function withLegacyDefaults(config: GameConfig): GameConfig {
  const c = cloneConfig(config);
  const m = c.movement as Partial<GameConfig['movement']> & GameConfig['movement'];
  if (m.airMaxSpeed === undefined) m.airMaxSpeed = m.groundMaxSpeed;
  if (m.sprintMaxSpeed === undefined) m.sprintMaxSpeed = m.groundMaxSpeed;
  if (m.slideBoost === undefined) m.slideBoost = 0;
  // Before M11: no sprint ramp (ground accel), no coasting (normal friction), no steering.
  if (m.sprintAccel === undefined) m.sprintAccel = m.groundAccel;
  if (m.coastFriction === undefined) m.coastFriction = m.friction;
  if (m.slideSteerRate === undefined) m.slideSteerRate = 0;
  // Before M15: no knockback stagger.
  if (m.knockbackFriction === undefined) m.knockbackFriction = m.friction;
  if (m.knockbackTime === undefined) m.knockbackTime = 0;
  return c;
}

/** Plays the recorded inputs through a fresh session on `level` and reports the result. */
export function simulateReplay(replay: ReplayFile, level: LevelDef): ReplayResult {
  if (level.id !== replay.levelId || level.version !== replay.levelVersion) {
    throw new Error(
      `replay is for ${replay.levelId} v${replay.levelVersion}, not ${level.id} v${level.version}`,
    );
  }
  if (!level.course) throw new Error(`${level.id} is not a time-trial level`);
  const mode = new TimeTrialMode(level.course);
  const session = new Session(level, withLegacyDefaults(replay.config), mode);
  const cmd = createInputCmd();
  const d = replay.inputs;
  for (let o = 0; o < d.length; o += FIELDS) {
    cmd.moveX = d[o + 1] as number;
    cmd.moveZ = d[o + 2] as number;
    cmd.yaw = d[o + 3] as number;
    cmd.pitch = d[o + 4] as number;
    cmd.buttons = d[o + 5] as number;
    session.tick(cmd);
  }
  return resultOf(session, mode);
}
