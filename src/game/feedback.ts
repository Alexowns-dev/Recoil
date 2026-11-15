import { Vector3, type Camera } from 'three';
import type { DamageNumbers } from '../ui/damageNumbers';
import { WeaponId } from '../sim/config';
import { SimEventKind, type EntityState, type ShotEvent, type SimEvent } from '../sim/types';
import type { GameAudio } from '../audio/gameAudio';
import type { Effects } from '../render/effects';
import type { EntityView } from '../render/entities';
import type { HitBurst } from '../render/hitBurst';
import type { WeaponView } from '../render/weaponView';
import type { Hud } from '../ui/hud';
import type { LandingDip } from '../render/landingDip';
import { updateProfile } from './profile';
import { XP } from './xp';
import { noteDeath, noteKill } from './economy/rewards';
import { killInfo } from './economy/gameHooks';

/** Tracer size by `WeaponId`: the SMG's many shots stay thin, the sniper's one is fat. */
const TRACER_WEIGHT = [1, 1.6, 0.4, 0];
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
  /** v2 M26: optional numbers over hit targets. */
  damage?: DamageNumbers;
}

/**
 * Turns shots and sim events into everything the player sees and hears: beams, impact
 * dust, movement dust and sparks, kill flashes, the weapon kick, hit markers, figure
 * flashes and sounds.
 */
/** m: size of the bullet mark per `WeaponId` (the knife leaves none). */
const MARK_SIZE = [0.28, 0.42, 0.2, 0];

export class FeedbackController {
  private readonly muzzle = new Vector3();
  private readonly dir = new Vector3();
  private readonly head = new Vector3();
  private lastOwnHead = false;
  /** The shield part of the hit being reported (`shieldHit` comes right before `damage`). */
  private shieldEntity = -1;
  private shieldPart = 0;
  /** Own shots and whether they hit (and the head): round stats of the duel flow (M21). */
  onOwnShot: ((hit: boolean, head: boolean) => void) | null = null;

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
    this.countHeadshot(shot);
  }

  /** Profile stats for skin unlocks (M17): head hits on opponents, not on dummies. */
  private countHeadshot(shot: Readonly<ShotEvent>): void {
    if (shot.headshot && shot.hitEntity >= this.d.session.firstBot) {
      updateProfile((p) => {
        p.headshots++;
        p.xp += XP.headshot;
      });
    }
  }

  /** Battle Royale: the hit entity still has shield (its shield takes this hit). */
  private shielded(entity: number): boolean {
    return entity >= 0 && (this.d.session.world.entities[entity]?.shield ?? 0) > 0;
  }

  private onShot(shot: Readonly<ShotEvent>): void {
    const { d } = this;
    const own = shot.shooter === 0;
    if (shot.pierced) {
      this.onPierced(shot, own);
      return;
    }
    // The ray starts at the eye; the player's beam starts visibly at the muzzle.
    const from = own ? d.weapon.muzzleWorld(d.camera, this.muzzle) : shot.origin;
    // The knife leaves no tracer.
    const weight = TRACER_WEIGHT[shot.weapon] ?? 1;
    if (weight > 0) d.effects.shot(from, shot.end, own, weight);
    this.dir.set(
      shot.end.x - shot.origin.x,
      shot.end.y - shot.origin.y,
      shot.end.z - shot.origin.z,
    );
    this.dir.normalize();
    // Own shots: only a blast you can see without it blinding you (shooting down to jump).
    // The SMG's small pushes get no blast (it would cover the screen in a spray).
    const blast = shot.recoil && shot.weapon !== WeaponId.smg;
    if (blast && (!own || this.dir.y < -0.5)) d.effects.recoilBlast(from, this.dir);
    // Dust and sparks only on level surfaces: on a figure they would hang in the air once
    // it flies off. Entity hits get sparks, a flash and the HUD marker instead.
    if (shot.hitSomething && shot.hitEntity < 0) {
      d.effects.impact(shot.end, shot.normal, MARK_SIZE[shot.weapon] ?? 0.14);
    }
    const shield = this.shielded(shot.hitEntity);
    if (shot.hitEntity >= 0) {
      d.sparks.spawn(shot.end, this.dir, shot.headshot, shield);
      d.entities.flash(shot.hitEntity, shot.headshot);
    }
    if (own) {
      d.weapon.onFire(shot.secondary);
      this.onOwnShot?.(shot.hitEntity >= 0, shot.headshot);
      if (shot.hitEntity >= 0) d.hud.flashHit(shot.headshot, shield);
      this.countHeadshot(shot);
      this.lastOwnHead = shot.headshot;
      d.audio.onShot(shot, 0, 0, shield);
    } else {
      const { side, distance } = this.relative(shot.origin.x, shot.origin.z);
      d.audio.onShot(shot, Math.sin(side), distance);
    }
  }

  /** The bullet goes on through a body (v3 M31): its line, its next hit, no new shot. */
  private onPierced(shot: Readonly<ShotEvent>, own: boolean): void {
    const { d } = this;
    const weight = TRACER_WEIGHT[shot.weapon] ?? 1;
    if (weight > 0) d.effects.shot(shot.origin, shot.end, own, weight);
    this.dir.set(
      shot.end.x - shot.origin.x,
      shot.end.y - shot.origin.y,
      shot.end.z - shot.origin.z,
    );
    this.dir.normalize();
    if (shot.hitSomething && shot.hitEntity < 0) {
      d.effects.impact(shot.end, shot.normal, MARK_SIZE[shot.weapon] ?? 0.14);
    }
    const shield = this.shielded(shot.hitEntity);
    if (shot.hitEntity >= 0) {
      d.sparks.spawn(shot.end, this.dir, shot.headshot, shield);
      d.entities.flash(shot.hitEntity, shot.headshot);
      if (own) {
        this.onOwnShot?.(true, shot.headshot);
        d.hud.flashHit(shot.headshot, shield);
        this.countHeadshot(shot);
        this.lastOwnHead = shot.headshot;
      }
    }
    d.audio.onShot(shot, 0, 0, shield);
  }

  private onEvent(event: Readonly<SimEvent>): void {
    const { d } = this;
    if (event.kind === SimEventKind.shieldHit) {
      this.shieldEntity = event.entity;
      this.shieldPart = event.value;
    } else if (event.kind === SimEventKind.shieldBreak && event.other === 0 && event.entity !== 0) {
      d.hud.flashShieldBreak();
    }
    if (event.kind === SimEventKind.damage && event.other === 0 && event.entity !== 0) {
      const e = d.session.world.entities[event.entity] as EntityState;
      this.head.set(e.pos.x, e.pos.y + 2.05, e.pos.z);
      // What the shield took in blue, the rest (into health) as usual.
      const shield = this.shieldEntity === event.entity ? this.shieldPart : 0;
      if (shield > 0) d.damage?.show(this.head, shield, false, d.camera, true);
      d.damage?.show(this.head, event.value - shield, this.lastOwnHead, d.camera);
    }
    if (event.kind === SimEventKind.damage) this.shieldEntity = -1;
    d.audio.onSimEvent(event, d.session.world.tick);
    if (event.kind === SimEventKind.land && event.entity === 0) d.landing.kick(event.value);
    const e = d.session.world.entities[event.entity];
    if (e) {
      if (event.kind === SimEventKind.land) d.effects.landing(e.pos, event.value);
      else if (event.kind === SimEventKind.jump || event.kind === SimEventKind.slideStart) {
        d.effects.jump(e.pos);
      } else if (event.kind === SimEventKind.kill) d.effects.kill(e.pos);
    }
    if (event.kind === SimEventKind.damage && event.entity === 0 && event.other >= 0) {
      const attacker = d.session.world.entities[event.other] as EntityState;
      d.hud.damageFrom(this.relative(attacker.pos.x, attacker.pos.z).side);
    } else if (event.kind === SimEventKind.kill && event.other === 0 && event.entity !== 0) {
      d.hud.flashKill(this.lastOwnHead);
      if (event.entity >= d.session.firstBot) {
        updateProfile((p) => {
          p.kills++;
          p.xp += XP.kill;
        });
        const { entities } = d.session.world;
        const killer = entities[0] as EntityState;
        noteKill(killInfo(killer, entities[event.entity] as EntityState, this.lastOwnHead));
      }
    } else if (event.kind === SimEventKind.kill && event.entity === 0) {
      noteDeath();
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
