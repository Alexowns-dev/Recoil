import type { GameConfig } from '../sim/config';
import { stepWorld } from '../sim/step';
import type { EntityState, InputCmd, LevelDef, Vec3 } from '../sim/types';
import { addEntity, createWorld, resetEntity, type World } from '../sim/world';
import { InputRecorder } from './inputRecorder';

/**
 * One run: the world, the local player, the input recording and the previous
 * positions needed for render interpolation.
 */
export class Session {
  readonly world: World;
  readonly player: EntityState;
  readonly recorder = new InputRecorder();
  private readonly prevPos: Float64Array;
  private readonly cmds: InputCmd[] = [];

  constructor(
    readonly level: LevelDef,
    config: GameConfig,
  ) {
    this.world = createWorld(level, config);
    this.player = addEntity(this.world, level.spawn, level.spawnYaw);
    this.prevPos = new Float64Array(64 * 3);
    this.syncPrev();
  }

  /** Runs one tick with the player's command (stamped with the current tick). */
  tick(cmd: InputCmd): void {
    this.syncPrev();
    cmd.tick = this.world.tick;
    this.recorder.push(cmd);
    this.cmds[0] = cmd;
    stepWorld(this.world, this.cmds);
  }

  /** Full restart of the run: player at spawn, tick 0, empty recording. */
  restart(): void {
    resetEntity(
      this.player,
      this.level.spawn,
      this.level.spawnYaw,
      this.world.config.movement.maxCharges,
    );
    this.world.tick = 0;
    this.recorder.clear();
    this.syncPrev();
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
