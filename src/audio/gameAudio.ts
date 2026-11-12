import { WeaponId } from '../sim/config';
import { SimEventKind, type ShotEvent, type SimEvent } from '../sim/types';
import { KillStreak } from '../game/killStreak';
import type { SoundName } from './synth';

/** Anything that can play a named sound (the synth, or a fake in tests). */
export interface SoundPlayer {
  play(name: SoundName, intensity?: number, pan?: number): void;
  /** v2 M26: a sound at a world position (3D: left, right, front, behind, distance). */
  playAt?(name: SoundName, intensity: number, x: number, y: number, z: number): void;
}

/** Own and enemy shot sounds by `WeaponId` (M16). */
const OWN_SHOT: SoundName[] = ['shot', 'sniperShot', 'smgShot', 'knifeSwing'];
const ENEMY_SHOT: SoundName[] = ['enemyShot', 'enemySniper', 'enemySmg', 'enemyKnife'];

/** The kill sound by multi-kill count (v3 M31): 1, 2, 3, 4, then 5 and more. */
const KILL_STAGES: SoundName[] = ['kill', 'kill2', 'kill3', 'kill4', 'kill5'];

/** Landings slower than this stay silent (stepping off a curb). */
const QUIET_LANDING = 3;
/** Landings at this speed or faster play at full intensity. */
const HARD_LANDING = 18;

/**
 * Decides which sounds game events make (SPEC M6). Own actions play in the middle; other
 * players' shots and steps play where they happen, in 3D (v2 M26).
 */
export class GameAudio {
  /** The local player's multi-kills and spree (the HUD reads it too). */
  readonly streak = new KillStreak();

  constructor(
    private readonly player: SoundPlayer,
    private readonly localEntity = 0,
  ) {}

  /** `tick`: the sim tick of the event (multi-kills count by it). */
  onSimEvent(e: Readonly<SimEvent>, tick = 0): void {
    if (e.kind === SimEventKind.kill && e.other === this.localEntity && e.entity !== e.other) {
      this.ownKill(tick);
      this.player.play('shatter');
      return;
    }
    if (e.kind === SimEventKind.kill && e.entity === this.localEntity) this.streak.death();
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

  /** A kill of ours (ring-outs come here directly): the next stage of the kill sound. */
  ownKill(tick: number): void {
    const multi = this.streak.kill(tick);
    this.player.play(KILL_STAGES[Math.min(multi, KILL_STAGES.length) - 1] as SoundName);
  }

  /** The kill sound of a stage (1-5, more stays 5) without counting a kill: the kill cam. */
  killStage(stage: number): void {
    this.player.play(KILL_STAGES[Math.min(stage, KILL_STAGES.length) - 1] as SoundName);
  }

  /** We are dead, by whatever (a fall leaves no kill event): the stages start over. */
  ownDeath(): void {
    this.streak.death();
  }

  /** `pan` and `distance` (m) place other players' shots; own shots ignore them. */
  onShot(shot: Readonly<ShotEvent>, pan = 0, distance = 0): void {
    // The bullet going on through a body: only your hit marker's sound.
    if (shot.pierced) {
      if (shot.shooter === this.localEntity && shot.hitEntity >= 0) {
        this.player.play(shot.headshot ? 'headshot' : 'hit');
      }
      return;
    }
    if (shot.shooter !== this.localEntity) {
      const name = ENEMY_SHOT[shot.weapon] ?? 'enemyShot';
      // Placed where it was fired: the distance falloff happens in 3D.
      if (this.player.playAt) {
        this.player.playAt(name, 1, shot.origin.x, shot.origin.y, shot.origin.z);
      } else this.player.play(name, Math.max(0.25, 1 - distance / 40), pan);
      return;
    }
    this.player.play(OWN_SHOT[shot.weapon] ?? 'shot');
    // The whoosh of a spent kick charge (the SMG's small pushes make none).
    if (shot.recoil && shot.weapon !== WeaponId.smg) this.player.play('recoil');
    if (shot.hitEntity >= 0) this.player.play(shot.headshot ? 'headshot' : 'hit');
  }

  /** A footstep (v2 M26): own ones quiet in the middle, others' placed where they run. */
  step(entity: number, x: number, y: number, z: number, intensity: number): void {
    if (entity === this.localEntity) this.player.play('step', intensity);
    else if (this.player.playAt) this.player.playAt('enemyStep', intensity, x, y + 0.1, z);
  }

  /** Using a supply (v4 M37 playtest): its start, and the end that heals or shields. */
  supplyStart(kind: number): void {
    this.player.play(kind === 0 ? 'bandage' : kind === 1 ? 'medkit' : 'shieldUse');
  }

  supplyDone(kind: number): void {
    this.player.play(kind < 2 ? 'heal' : 'shieldDone');
  }

  /** You won a Battle Royale (v4 M36). */
  victory(): void {
    this.player.play('victory');
  }

  /** Health came back after a kill (v3 M31). */
  heal(): void {
    this.player.play('heal');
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
