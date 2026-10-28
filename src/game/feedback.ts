import { Vector3, type Camera } from 'three';
import type { ShotEvent, SimEvent } from '../sim/types';
import type { GameAudio } from '../audio/gameAudio';
import type { Effects } from '../render/effects';
import type { EntityView } from '../render/entities';
import type { HitBurst } from '../render/hitBurst';
import type { WeaponView } from '../render/weaponView';
import type { Hud } from '../ui/hud';
import type { Session } from './session';

export interface FeedbackDeps {
  session: Session;
  camera: Camera;
  audio: GameAudio;
  effects: Effects;
  sparks: HitBurst;
  entities: EntityView;
  weapon: WeaponView;
  hud: Hud;
}

/**
 * Turns shots and sim events into everything the player sees and hears: tracers,
 * impact markers, the weapon kick, hit markers, dummy flashes, sparks and sounds.
 */
export class FeedbackController {
  private readonly muzzle = new Vector3();
  private readonly dir = new Vector3();

  constructor(private readonly d: FeedbackDeps) {
    d.session.onShot = (shot) => this.onShot(shot);
    d.session.onEvent = (event) => this.onEvent(event);
  }

  private onShot(shot: Readonly<ShotEvent>): void {
    const { d } = this;
    const own = shot.shooter === 0;
    // The ray starts at the eye; the player's tracer starts visibly at the muzzle.
    d.effects.spawnTracer(
      own ? d.weapon.muzzleWorld(d.camera, this.muzzle) : shot.origin,
      shot.end,
    );
    // World markers only on level surfaces: on a dummy they would hang in the air once
    // it flies off. Entity hits get sparks, a flash and the HUD marker instead.
    if (shot.hitSomething && shot.hitEntity < 0) d.effects.spawnMarker(shot.end, shot.normal);
    if (shot.hitEntity >= 0) {
      this.dir.set(
        shot.end.x - shot.origin.x,
        shot.end.y - shot.origin.y,
        shot.end.z - shot.origin.z,
      );
      this.dir.normalize();
      d.sparks.spawn(shot.end, this.dir, shot.headshot);
      d.entities.flash(shot.hitEntity, shot.headshot);
    }
    if (own) {
      d.weapon.onFire();
      if (shot.hitEntity >= 0) d.hud.flashHit(shot.headshot);
    }
    d.audio.onShot(shot);
  }

  private onEvent(event: Readonly<SimEvent>): void {
    this.d.audio.onSimEvent(event);
  }
}
