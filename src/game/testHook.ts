import type { WebGLRenderer } from 'three';
import { clampMove, createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import type { EntityState, InputCmd } from '../sim/types';
import type { DebugViewKind } from '../render/debugView';
import type { ReplayFile } from './replay';
import type { ViewSession } from './viewSession';

export interface DuelSnapshot {
  scores: number[];
  ticksLeft: number;
  finished: boolean;
  botEntity: number;
}

export interface RunSnapshot {
  started: boolean;
  finished: boolean;
  next: number;
  elapsedTicks: number;
  splits: number[];
  /** Feet positions in the middle of each gate, in order. */
  checkpoints: { x: number; y: number; z: number }[];
}

export interface AimSnapshot {
  mode: string;
  started: boolean;
  finished: boolean;
  ticksLeft: number;
  score: number;
  hits: number;
  shots: number;
  target: { x: number; y: number; z: number; radius: number };
}

export interface OnlineSnapshot {
  code: string;
  started: boolean;
  /** [own, opponent]. */
  scores: number[];
  ticksLeft: number;
  finished: boolean;
  rttMs: number;
  corrections: number;
  /** Corrections without a known cause (should stay 0). */
  unexplained: number;
}

/** Input for `step`: angles in radians for convenience, buttons as bitmask. */
export interface TestInput {
  moveX?: number;
  moveZ?: number;
  yaw?: number;
  pitch?: number;
  buttons?: number;
}

export interface PlayerSnapshot {
  tick: number;
  pos: { x: number; y: number; z: number };
  yaw: number;
  vel: { x: number; y: number; z: number };
  onGround: boolean;
  horizontalSpeed: number;
  crouched: boolean;
  slideTicks: number;
  charges: number;
  hp: number;
  alive: boolean;
  /** M16: held gun, rounds per gun, aim and reload progress in ticks, view kick. */
  weapon: number;
  ammo: number[];
  adsTicks: number;
  reloadTicks: number;
  punchPitch: number;
}

export interface PlayerOverride {
  pos?: { x: number; y: number; z: number };
  vel?: { x: number; y: number; z: number };
  /** Battle Royale tests (v4 M37 playtest): health, shield and supplies carried. */
  hp?: number;
  shield?: number;
  supplies?: number[];
}

function override(e: EntityState, o: PlayerOverride): void {
  if (o.pos) Object.assign(e.pos, o.pos);
  if (o.vel) Object.assign(e.vel, o.vel);
  if (o.hp !== undefined) e.hp = o.hp;
  if (o.shield !== undefined) e.shield = o.shield;
  if (o.supplies) o.supplies.forEach((n, k) => (e.supplies[k] = n));
}

/**
 * Test hook (`window.__kickflip`), only in dev and test builds. Lets Playwright
 * read state and drive the game without a pointer lock. Grows with each milestone.
 */
export interface KickflipTestHook {
  /** Rendered frames since start. */
  frame: number;
  readonly paused: boolean;
  drawCalls: number;
  setLook(yaw: number, pitch: number): void;
  /** Renders a frame and returns the number of distinct colors at a 5x5 sample grid. */
  sampleDistinctColors(): number;
  /** Manual mode stops real-time ticking; the sim then only advances via `step`. */
  setManual(on: boolean): void;
  step(input: TestInput, ticks?: number): PlayerSnapshot;
  getPlayer(): PlayerSnapshot;
  /** Any entity by index (0 = player, then the level's dummies). */
  getEntity(index: number): PlayerSnapshot;
  /** Places the player (tests only). Ground state is re-evaluated on the next tick. */
  setPlayer(override: PlayerOverride): PlayerSnapshot;
  /** Places any entity (tests only, e.g. a bot out of its spawn shelter). */
  setEntity(index: number, override: PlayerOverride): PlayerSnapshot;
  restart(): void;
  setDebugVisible(on: boolean): void;
  /** Level screenshot cameras (null = normal first-person view). */
  setDebugView(view: DebugViewKind | null): void;
  getRingOuts(): number;
  /** Time-trial state (null on other levels). */
  getRun(): RunSnapshot | null;
  exportReplay(): ReplayFile | null;
  /** Duel state (null on other levels; Team Deathmatch reports the team scores). */
  getDuel(): DuelSnapshot | null;
  /** Ends a Team Deathmatch on the next tick, as if time ran out (v3 M28). */
  endMatch(): void;
  /** Online state (null offline); the opponent is entity 1. */
  getOnline(): OnlineSnapshot | null;
  /** Aim training state (null elsewhere). */
  getAim(): AimSnapshot | null;
  /**
   * Holds this input until replaced (null: back to mouse and keyboard). Online games follow
   * the server clock, so they take real-time input instead of `step`.
   */
  holdInput(input: TestInput | null): void;
}

declare global {
  interface Window {
    __kickflip?: KickflipTestHook;
  }
}

export const testHookEnabled = import.meta.env.DEV || import.meta.env.MODE === 'test';

export function isTestMode(): boolean {
  return testHookEnabled && new URLSearchParams(window.location.search).get('test') === '1';
}

export interface TestHookDeps {
  session: ViewSession;
  renderer: WebGLRenderer;
  renderFrame(): void;
  isPaused(): boolean;
  setManual(on: boolean): void;
  setLook(yaw: number, pitch: number): void;
  restart(): void;
  setDebugVisible(on: boolean): void;
  setDebugView(view: DebugViewKind | null): void;
  getRingOuts(): number;
  getRun(): RunSnapshot | null;
  exportReplay(): ReplayFile | null;
  getDuel(): DuelSnapshot | null;
  endMatch(): void;
  getOnline(): OnlineSnapshot | null;
  getAim(): AimSnapshot | null;
  setHeldInput(cmd: InputCmd | null): void;
  /** One tick through the game mode (bots think first in duels). */
  step(cmd: InputCmd): void;
}

export function installTestHook(deps: TestHookDeps): KickflipTestHook {
  const cmd = createInputCmd();
  const held = createInputCmd();
  const toCmd = (input: TestInput, out: InputCmd): InputCmd => {
    out.moveX = clampMove(input.moveX ?? 0);
    out.moveZ = clampMove(input.moveZ ?? 0);
    out.yaw = quantizeYaw(input.yaw ?? deps.session.player.yaw);
    out.pitch = quantizePitch(input.pitch ?? deps.session.player.pitch);
    out.buttons = input.buttons ?? 0;
    return out;
  };
  const pixel = new Uint8Array(4);
  const snapshotOf = (p: EntityState): PlayerSnapshot => {
    return {
      tick: deps.session.world.tick,
      pos: { ...p.pos },
      yaw: p.yaw,
      vel: { ...p.vel },
      onGround: p.onGround,
      horizontalSpeed: Math.hypot(p.vel.x, p.vel.z),
      crouched: p.crouched,
      slideTicks: p.slideTicks,
      charges: p.charges,
      hp: p.hp,
      alive: p.alive,
      weapon: p.weapon,
      ammo: [...p.ammo],
      adsTicks: p.adsTicks,
      reloadTicks: p.reloadTicks,
      punchPitch: p.punchPitch,
    };
  };
  const snapshot = (): PlayerSnapshot => snapshotOf(deps.session.player);

  const hook: KickflipTestHook = {
    frame: 0,
    get paused() {
      return deps.isPaused();
    },
    drawCalls: 0,
    setLook: deps.setLook,
    sampleDistinctColors() {
      // readPixels must follow the render in the same task, before the buffer is cleared.
      deps.renderFrame();
      const gl = deps.renderer.getContext();
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const seen = new Set<number>();
      for (let i = 1; i <= 5; i++) {
        for (let j = 1; j <= 5; j++) {
          const x = Math.floor((w * i) / 6);
          const y = Math.floor((h * j) / 6);
          gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          seen.add(((pixel[0] ?? 0) << 16) | ((pixel[1] ?? 0) << 8) | (pixel[2] ?? 0));
        }
      }
      return seen.size;
    },
    setManual: deps.setManual,
    step(input, ticks = 1) {
      toCmd(input, cmd);
      for (let i = 0; i < ticks; i++) deps.step(cmd);
      return snapshot();
    },
    getPlayer: snapshot,
    getEntity(index) {
      const e = deps.session.world.entities[index];
      if (!e) throw new Error(`no entity ${index}`);
      return snapshotOf(e);
    },
    setPlayer(o) {
      override(deps.session.player, o);
      return snapshot();
    },
    setEntity(index, o) {
      const e = deps.session.world.entities[index] as EntityState;
      override(e, o);
      return snapshotOf(e);
    },
    restart: deps.restart,
    setDebugVisible: deps.setDebugVisible,
    setDebugView: deps.setDebugView,
    getRingOuts: deps.getRingOuts,
    getRun: deps.getRun,
    exportReplay: deps.exportReplay,
    getDuel: deps.getDuel,
    endMatch: deps.endMatch,
    getOnline: deps.getOnline,
    getAim: deps.getAim,
    holdInput(input) {
      deps.setHeldInput(input && toCmd(input, held));
    },
  };
  window.__kickflip = hook;
  return hook;
}
