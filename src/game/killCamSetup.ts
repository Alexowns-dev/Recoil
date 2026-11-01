import { Vector3, type PerspectiveCamera } from 'three';
import type { GameConfig } from '../sim/config';
import type { EntityView } from '../render/entities';
import type { Effects } from '../render/effects';
import type { HitBurst } from '../render/hitBurst';
import { KillCamHud } from '../ui/killCamHud';
import { GUN_NAMES } from '../ui/weaponHud';
import { KillCam } from './killCam';
import type { ViewSession } from './viewSession';

/** Tracer weight per `WeaponId` (as in feedback.ts; the knife leaves none). */
const TRACER_WEIGHT = [1, 1.6, 0.4, 0];

export interface KillCamControl {
  /** After every live tick. */
  afterTick(): void;
  /** Per frame before drawing: true while the replay owns the camera and the figures. */
  frame(now: number, camera: PerspectiveCamera): boolean;
  /** Blend for the figures this frame (replay or live). */
  alpha(live: number): number;
}

/**
 * Wires the kill cam (v2 M26) into a duel or Brawl: records every tick, and on the
 * player's death swaps the figures to the replay, draws its tracers and shows the frame.
 */
export function createKillCam(
  session: ViewSession,
  config: GameConfig,
  root: HTMLElement,
  view: EntityView,
  effects: Effects,
  sparks: HitBurst,
  names: { name(e: number): string; color(e: number): string },
): KillCamControl {
  const cam = new KillCam(session, config);
  const hud = new KillCamHud(root);
  const dir = new Vector3();
  let replaying = false;
  cam.onReplayShot = (shot) => {
    const weight = TRACER_WEIGHT[shot.weapon] ?? 1;
    if (weight > 0) effects.shot(shot.origin, shot.end, false, weight);
    if (shot.hitEntity >= 0) {
      dir.set(shot.end.x - shot.origin.x, shot.end.y - shot.origin.y, shot.end.z - shot.origin.z);
      sparks.spawn(shot.end, dir.normalize(), shot.headshot);
      view.flash(shot.hitEntity, shot.headshot);
    }
  };
  return {
    afterTick: () => {
      cam.record();
    },
    frame: (now, camera) => {
      const on = cam.active && cam.frame(now, camera);
      if (on !== replaying) {
        replaying = on;
        if (on) {
          view.setView(cam, cam.killer);
          hud.show(
            names.name(cam.killer),
            names.color(cam.killer),
            GUN_NAMES[cam.killerWeapon] ?? '',
          );
        } else {
          view.setView(session, 0);
          hud.hide();
        }
      }
      return on;
    },
    alpha: (live) => (replaying ? cam.alpha : live),
  };
}
