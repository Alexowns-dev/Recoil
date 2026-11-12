import { TICK_RATE, WeaponId, type GameConfig } from '../sim/config';
import { resetDynamicState } from '../sim/dynamicState';
import { stepWorld } from '../sim/step';
import type { EntityState, InputCmd, LevelDef, ShotEvent, SimEvent, Vec3 } from '../sim/types';
import { addEntity, createWorld, resetEntity, type World } from '../sim/world';
import { InputRecorder } from './inputRecorder';

/** Rules of a game mode, run after every world tick (tick-based, deterministic). */
export interface GameMode {
  afterTick(session: Session): void;
  reset(session: Session): void;
}

/**
 * One run: the world (player first, then the level's dummies), the input recording
 * and the previous positions needed for render interpolation.
 */
export class Session {
  readonly world: World;
  readonly player: EntityState;
  readonly recorder = new InputRecorder();
  private readonly prevPos: Float64Array;
  private readonly cmds: InputCmd[] = [];
  /** Called for every shot right after its tick (effects, hit markers). */
  onShot: ((shot: Readonly<ShotEvent>) => void) | null = null;
  /** Called for every sim event right after its tick (sounds, effects). */
  onEvent: ((event: Readonly<SimEvent>) => void) | null = null;

  constructor(
    readonly level: LevelDef,
    config: GameConfig,
    readonly mode: GameMode | null = null,
    /** Extra players after the dummies (duel bots); the mode places them on reset. */
    readonly botCount = 0,
  ) {
    this.world = createWorld(level, config);
    this.player = addEntity(this.world, level.spawn, level.spawnYaw);
    // Practice and parkour: the pistol only, the gun made for jumping (v3 M29 playtest).
    if (!level.duel && !level.aim) this.player.loadout = WeaponId.pistol;
    for (const d of level.dummies) addEntity(this.world, d).invulnerable = true;
    for (let i = 0; i < botCount; i++) addEntity(this.world, level.spawn);
    this.prevPos = new Float64Array(64 * 3);
    this.syncPrev();
    mode?.reset(this);
  }

  /** Input for a non-player entity (bots) for the following ticks; set before `tick`. */
  setCommand(index: number, cmd: InputCmd): void {
    this.cmds[index] = cmd;
  }

  /** The command entity `index` ran in the last tick (null before its first). */
  command(index: number): InputCmd | null {
    return this.cmds[index] ?? null;
  }

  /** Runs one tick with the player's command (stamped with the current tick). */
  tick(cmd: InputCmd): void {
    this.syncPrev();
    cmd.tick = this.world.tick;
    this.recorder.push(cmd);
    this.cmds[0] = cmd;
    stepWorld(this.world, this.cmds);
    if (this.onShot) {
      for (let i = 0; i < this.world.shotCount; i++) this.onShot(this.world.shots[i] as ShotEvent);
    }
    if (this.onEvent) {
      for (let i = 0; i < this.world.eventCount; i++) {
        this.onEvent(this.world.events[i] as SimEvent);
      }
    }
    this.mode?.afterTick(this);
  }

  /** Full restart of the run: everyone back at their spawn, tick 0, empty recording. */
  restart(): void {
    for (let i = 0; i < this.world.entities.length; i++) this.respawn(i);
    this.world.tick = 0;
    resetDynamicState(this.world.dynamic, this.level, TICK_RATE);
    this.recorder.clear();
    this.mode?.reset(this);
  }

  /** Index of the first bot entity. */
  get firstBot(): number {
    return 1 + this.level.dummies.length;
  }

  /** Puts entity `index` back at its spawn (player: level spawn, dummies: their spot). */
  respawn(index: number): void {
    if (index === 0 || index >= this.firstBot) {
      this.respawnAt(index, this.level.spawn, this.level.spawnYaw);
    } else this.respawnAt(index, this.level.dummies[index - 1] as Vec3, 0);
  }

  /** Resets entity `index` to a fresh state at `pos` facing `yaw`. */
  respawnAt(index: number, pos: Readonly<Vec3>, yaw: number): void {
    const e = this.world.entities[index] as EntityState;
    const w = this.world.config.weapon;
    resetEntity(e, pos, yaw, w.maxCharges, w.maxHp, this.world.config.guns);
    // No interpolation streak across the teleport.
    this.prevPos[index * 3] = e.pos.x;
    this.prevPos[index * 3 + 1] = e.pos.y;
    this.prevPos[index * 3 + 2] = e.pos.z;
  }

  /** Writes the entity position blended between the last two ticks into `out`. */
  interpolatedPosition(index: number, alpha: number, out: Vec3): Vec3 {
    const e = this.world.entities[index] as EntityState;
    const o = index * 3;
    const p = this.prevPos;
    out.x = (p[o] as number) + (e.pos.x - (p[o] as number)) * alpha;
    out.y = (p[o + 1] as number) + (e.pos.y - (p[o + 1] as number)) * alpha;
    out.z = (p[o + 2] as number) + (e.pos.z - (p[o + 2] as number)) * alpha;
    return out;
  }

  private syncPrev(): void {
    const { entities } = this.world;
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i] as EntityState;
      this.prevPos[i * 3] = e.pos.x;
      this.prevPos[i * 3 + 1] = e.pos.y;
      this.prevPos[i * 3 + 2] = e.pos.z;
    }
  }
}
