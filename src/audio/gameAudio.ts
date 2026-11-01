import { WeaponId } from '../sim/config';
import { SimEventKind, type ShotEvent, type SimEvent } from '../sim/types';
import type { SoundName } from './synth';

/** Anything that can play a named sound (the synth, or a fake in tests). */
export interface SoundPlayer {
  play(name: SoundName, intensity?: number, pan?: number): void;
}

/** Own and enemy shot sounds by `WeaponId` (M16). */
const OWN_SHOT: SoundName[] = ['shot', 'sniperShot', 'smgShot', 'knifeSwing'];
const ENEMY_SHOT: SoundName[] = ['enemyShot', 'enemySniper', 'enemySmg', 'enemyKnife'];

/** Landings slower than this stay silent (stepping off a curb). */
const QUIET_LANDING = 3;
/** Landings at this speed or faster play at full intensity. */
const HARD_LANDING = 18;

/**
 * Decides which sounds game events make (SPEC M6). Only the local player's own actions
 * and hits are audible for now; positional sound for other players comes with bots (M7).
 */
export class GameAudio {
  constructor(
    private readonly player: SoundPlayer,
    private readonly localEntity = 0,
  ) {}

  onSimEvent(e: Readonly<SimEvent>): void {
    if (e.kind === SimEventKind.kill && e.other === this.localEntity && e.entity !== e.other) {
      this.player.play('kill');
      this.player.play('shatter');
      return;
    }
    // v2 M25: a gate's target was hit (anyone's shot opens it for everyone).
    if (e.kind === SimEventKind.gateOpen) {
      this.player.play('checkpoint');
      return;
    }
    if (e.entity !== this.localEntity) return;
    if (e.kind === SimEventKind.pad) {
      this.player.play('recoil', 1);
      return;
    }
    if (e.kind === SimEventKind.damage) {
      this.player.play('hurt');
      return;
    }
    if (e.kind === SimEventKind.slideStart) this.player.play('slide');
    else if (e.kind === SimEventKind.land && e.value >= QUIET_LANDING) {
      const intensity = Math.min(1, (e.value - QUIET_LANDING) / (HARD_LANDING - QUIET_LANDING));
      this.player.play('land', intensity);
    }
  }

  /** `pan` and `distance` (m) place other players' shots; own shots ignore them. */
  onShot(shot: Readonly<ShotEvent>, pan = 0, distance = 0): void {
    if (shot.shooter !== this.localEntity) {
      const name = ENEMY_SHOT[shot.weapon] ?? 'enemyShot';
      this.player.play(name, Math.max(0.25, 1 - distance / 40), pan);
      return;
    }
    this.player.play(OWN_SHOT[shot.weapon] ?? 'shot');
    // The whoosh of a spent kick charge (the SMG's small pushes make none).
    if (shot.recoil && shot.weapon !== WeaponId.smg) this.player.play('recoil');
    if (shot.hitEntity >= 0) this.player.play(shot.headshot ? 'headshot' : 'hit');
  }

  /** Online: hit sound once the server confirms an own hit. */
  confirmedHit(head: boolean): void {
    this.player.play(head ? 'headshot' : 'hit');
  }

  /** Reload started / finished, a new weapon is drawn, the sniper scope is up (M16). */
  reloadStart(): void {
    this.player.play('reloadStart');
  }

  reloadEnd(): void {
    this.player.play('reloadEnd');
  }

  weaponSwitch(): void {
    this.player.play('switch');
  }

  scopeIn(): void {
    this.player.play('scopeIn');
  }

  /** A spent charge is back (the crystal on the weapon lights up). */
  chargeReady(): void {
    this.player.play('charge');
  }

  checkpoint(): void {
    this.player.play('checkpoint');
  }

  newBest(): void {
    this.player.play('newBest');
  }

  ringOut(): void {
    this.player.play('ringOut');
  }
}
