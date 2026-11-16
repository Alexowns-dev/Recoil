import { Vector3, type PerspectiveCamera } from 'three';
import type { GameConfig } from '../sim/config';
import type { EntityView } from '../render/entities';
import type { Effects } from '../render/effects';
import type { HitBurst } from '../render/hitBurst';
import { KillCamHud } from '../ui/killCamHud';
import { GUN_NAMES } from '../ui/weaponHud';
import { KillCam, type KillCamShot } from './killCam';
import type { ViewSession } from './viewSession';
import { t } from '../i18n/i18n';

/** Tracer weight per `WeaponId` (as in feedback.ts; the knife leaves none). */
const TRACER_WEIGHT = [1, 1.6, 0.4, 0];

export interface KillCamNames {
  name(e: number): string;
  color(e: number): string;
  /** Under the name on the killer's card ("Level 7", "Insane bot"). */
  detail(e: number): string;
}

export interface KillCamControl {
  readonly cam: KillCam;
  /** Per frame before drawing: true while the final kill cam owns the camera. */
  frame(now: number, camera: PerspectiveCamera): boolean;
  /** Per frame after the live camera is set: what the player saw. */
  record(now: number, alpha: number, camera: PerspectiveCamera): void;
  noteKill(killer: number, victim: number): void;
  /** The round ended: the final kill cam, then `done`. */
  playFinal(done: () => void): void;
  reset(): void;
}

/**
 * Wires the final kill cam (v2 M26) into a duel or Brawl, offline or online: records every
 * frame and shot, swaps the figures to the clip while it plays, draws its tracers and the
 * killer's recoil, and shows the frame around it.
 */
export function createKillCam(
  session: ViewSession,
  config: GameConfig,
  root: HTMLElement,
  view: EntityView,
  effects: Effects,
  sparks: HitBurst,
  names: KillCamNames,
  ownShot: (shot: Readonly<KillCamShot>, weight: number) => void,
  killSound: (stage: number) => void,
): KillCamControl {
  const cam = new KillCam(session, config);
  const hud = new KillCamHud(root);
  const dir = new Vector3();
  let replaying = false;
  const previous = session.onShot;
  session.onShot = (shot) => {
    previous?.(shot);
    if (!cam.playing) cam.noteShot(shot, performance.now());
  };
  cam.onReplayKill = killSound;
  cam.onReplayShot = (shot) => {
    const weight = TRACER_WEIGHT[shot.weapon] ?? 1;
    // The killer's own shots come out of the gun in view, with its kick.
    if (shot.shooter === cam.killer && !shot.pierced) ownShot(shot, weight);
    else if (weight > 0) effects.shot(shot.origin, shot.end, false, weight);
    if (shot.hitEntity >= 0) {
      dir.set(shot.end.x - shot.origin.x, shot.end.y - shot.origin.y, shot.end.z - shot.origin.z);
      sparks.spawn(shot.end, dir.normalize(), shot.headshot);
      view.flash(shot.hitEntity, shot.headshot);
    }
  };
  return {
    cam,
    frame: (now, camera) => {
      const on = cam.frame(now, camera);
      if (on !== replaying) {
        replaying = on;
        if (on) {
          view.setView(cam, cam.killer);
          hud.show({
            killer: names.name(cam.killer),
            color: names.color(cam.killer),
            detail: names.detail(cam.killer),
            victim: names.name(cam.victim),
            weapon: t(GUN_NAMES[cam.weapon] ?? ''),
          });
        } else {
          view.setView(session, 0);
          hud.hide();
        }
      }
      if (on) hud.update(cam.slow, cam.remaining);
      return on;
    },
    record: (now, alpha, camera) => {
      if (!cam.playing) cam.record(now, alpha, camera.rotation.y, camera.rotation.x);
    },
    noteKill: (killer, victim) => cam.noteKill(killer, victim, performance.now()),
    playFinal: (done) => cam.playFinal(performance.now(), done),
    reset: () => cam.reset(),
  };
}
