import { Vector3, type Camera } from 'three';
import { SimEventKind, type EntityState, type ShotEvent, type SimEvent } from '../sim/types';
import type { GameAudio } from '../audio/gameAudio';
import type { Effects } from '../render/effects';
import type { EntityView } from '../render/entities';
import type { HitBurst } from '../render/hitBurst';
import type { WeaponView } from '../render/weaponView';
import type { Hud } from '../ui/hud';
import type { LandingDip } from '../render/landingDip';
import type { ViewSession } from './viewSession';

export interface FeedbackDeps {
  session: ViewSession;
  camera: Camera;
  audio: GameAudio;
  effects: Effects;
  sparks: HitBurst;
  entities: EntityView;
  weapon: WeaponView;
  hud: Hud;
  landing: LandingDip;
}

/**
 * Turns shots and sim events into everything the player sees and hears: tracers,
 * impact markers, the weapon kick, hit markers, dummy flashes, sparks and sounds.
 */
export class FeedbackController {
  private readonly muzzle = new Vector3();
  private readonly dir = new Vector3();
  private lastOwnHead = false;

  constructor(private readonly d: FeedbackDeps) {
    d.session.onShot = (shot) => this.onShot(shot);
    d.session.onEvent = (event) => this.onEvent(event);
    d.session.onConfirmedHit = (shot) => this.onConfirmedHit(shot);
  }

  /** Online: the server confirmed one of our shots as a hit. */
  private onConfirmedHit(shot: Readonly<ShotEvent>): void {
    const { d } = this;
    this.dir.set(
      shot.end.x - shot.origin.x,
      shot.end.y - shot.origin.y,
      shot.end.z - shot.origin.z,
    );
    this.dir.normalize();
    d.sparks.spawn(shot.end, this.dir, shot.headshot);
    d.entities.flash(shot.hitEntity, shot.headshot);
    d.hud.flashHit(shot.headshot);
    this.lastOwnHead = shot.headshot;
    d.audio.confirmedHit(shot.headshot);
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
      this.lastOwnHead = shot.headshot;
      d.audio.onShot(shot);
    } else {
      const { side, distance } = this.relative(shot.origin.x, shot.origin.z);
      d.audio.onShot(shot, Math.sin(side), distance);
    }
  }

  private onEvent(event: Readonly<SimEvent>): void {
    const { d } = this;
    d.audio.onSimEvent(event);
    if (event.kind === SimEventKind.land && event.entity === 0) d.landing.kick(event.value);
    if (event.kind === SimEventKind.damage && event.entity === 0 && event.other >= 0) {
      const attacker = d.session.world.entities[event.other] as EntityState;
      d.hud.damageFrom(this.relative(attacker.pos.x, attacker.pos.z).side);
    } else if (event.kind === SimEventKind.kill && event.other === 0 && event.entity !== 0) {
      d.hud.flashKill(this.lastOwnHead);
    }
  }

  /** Angle of a world point relative to the view (0 ahead, + right) and its distance. */
  private relative(x: number, z: number): { side: number; distance: number } {
    const cam = this.d.camera.position;
    const dx = x - cam.x;
    const dz = z - cam.z;
    const yaw = this.d.camera.rotation.y;
    const ahead = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
    const right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
    return { side: Math.atan2(right, ahead), distance: Math.hypot(dx, dz) };
  }
}
