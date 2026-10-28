import type { EntityState, LevelDef, ShotEvent, SimEvent, Vec3 } from '../sim/types';
import type { World } from '../sim/world';

/**
 * What rendering, HUD and feedback need from a running game: the offline Session and the
 * online NetClient both provide it. The local player is always entity 0.
 */
export interface ViewSession {
  readonly world: World;
  readonly player: EntityState;
  readonly level: LevelDef;
  /** Index of the first opponent figure (dummies come before it). */
  readonly firstBot: number;
  interpolatedPosition(index: number, alpha: number, out: Vec3): Vec3;
  onShot: ((shot: Readonly<ShotEvent>) => void) | null;
  onEvent: ((event: Readonly<SimEvent>) => void) | null;
  /** Online only: own shots the server confirmed as hits (offline, onShot carries hits). */
  onConfirmedHit?: ((shot: Readonly<ShotEvent>) => void) | null;
}
