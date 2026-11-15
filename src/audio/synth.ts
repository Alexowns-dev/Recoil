import {
  enemyShotFar,
  enemyShotNear,
  enemySmgFar,
  enemySmgNear,
  enemySniperFar,
  enemySniperNear,
} from './enemyShots';
import { playKillSound } from './killSound';
import { enemySlideSound, enemyStepSound, slideSound, stepSound } from './movementSounds';
import { playIslandSound, type IslandSound } from './islandSounds';
import { playShieldSound, type ShieldSound } from './shieldSounds';
import { boom, crunch, hiss, tone, type Out } from './voices';

/**
 * Sound recipes, all synthesized (no audio files, SPEC 3). Each builds a few short-lived
 * nodes that stop themselves; nothing here runs per frame.
 */
export type SoundName =
  | 'shot'
  | 'sniperShot'
  | 'smgShot'
  | 'enemySniper'
  | 'enemySmg'
  | 'knifeSwing'
  | 'enemyKnife'
  | 'reloadStart'
  | 'reloadEnd'
  | 'switch'
  | 'scopeIn'
  | 'recoil'
  | 'dryFire'
  | 'land'
  | 'hit'
  | 'headshot'
  | 'checkpoint'
  | 'newBest'
  | 'ringOut'
  | 'enemyShot'
  | 'hurt'
  | 'kill'
  | 'shatter'
  | 'slide'
  | 'charge'
  /** v2 M26: own footstep (quiet, centered) and another player's (placed in 3D). */
  | 'step'
  | 'enemyStep'
  /** 2026-11-14: another player's slide, and the far layers of others' shots (3D only). */
  | 'enemySlide'
  | 'enemyShotFar'
  | 'enemySmgFar'
  | 'enemySniperFar'
  /** The kill sound's stages (v3 M31): `kill` is the first, each replaces the one before. */
  | 'kill2'
  | 'kill3'
  | 'kill4'
  | 'kill5'
  | 'heal'
  /** v4 M36: the end of a Battle Royale you won. */
  | 'victory'
  /** v4 M37 playtest: a bandage unrolled, a medkit opened, a shield canister clicked in, done. */
  | 'bandage'
  | 'medkit'
  | 'shieldUse'
  | 'shieldDone'
  /** Battle Royale HUD milestone: hits on shields (`shieldSounds.ts`). */
  | ShieldSound
  /** Island life: animals, the bell, the beacon, the storm, the saucer (`islandSounds.ts`). */
  | IslandSound;

/** Victory jingle (original): [s from start, Hz, s], lead in eighths at about 167 bpm. */
const WIN_LEAD: readonly (readonly [number, number, number])[] = [
  [0, 784, 0.1],
  [0.09, 1047, 0.1],
  [0.18, 1319, 0.16],
  [0.36, 1175, 0.1],
  [0.45, 1319, 0.1],
  [0.54, 1568, 0.24],
  [0.81, 1397, 0.1],
  [0.9, 1319, 0.1],
  [0.99, 1175, 0.1],
  [1.08, 1319, 0.1],
  [1.17, 1568, 0.1],
  [1.26, 1760, 0.1],
  [1.35, 1976, 0.22],
];
const WIN_BASS: readonly (readonly [number, number, number])[] = [
  [0, 131, 0.16],
  [0.18, 196, 0.16],
  [0.36, 165, 0.16],
  [0.54, 175, 0.16],
  [0.72, 220, 0.16],
  [0.9, 196, 0.16],
  [1.08, 175, 0.16],
  [1.26, 196, 0.3],
];

/**
 * Plays `name`; `intensity` (0..1) scales loudness where it matters (landings, distant
 * shots), `pan` (-1 left .. 1 right) places it in stereo.
 */
export function playSound(target: Out, name: SoundName, intensity = 1, pan = 0): void {
  let o = target;
  if (pan !== 0) {
    const panner = target.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(target.destination);
    o = { ctx: target.ctx, destination: panner, reverb: target.reverb };
  }
  const t = o.ctx.currentTime;
  switch (name) {
    case 'shot': // v2 M26: harder: a sharp click, a fat crack, a body thump, sub, a tail
      hiss(o, t, 'highpass', 7500, 5000, 0.6, 0.012);
      crunch(o, t, 3800, 0.7, 0.09, 0.35);
      crunch(o, t, 1200, 0.45, 0.06);
      boom(o, t, 160, 45, 0.85, 0.17, 0.2);
      tone(o, t, 'sine', 70, 38, 0.5, 0.22); // sub you feel more than hear
      hiss(o, t + 0.015, 'lowpass', 2600, 260, 0.26, 0.38, 0.9);
      break;
    case 'sniperShot': // a huge crack, a deep slam, sub, and a long tail across the islands
      hiss(o, t, 'highpass', 6500, 3500, 0.85, 0.022);
      crunch(o, t, 5000, 0.9, 0.16, 0.45);
      crunch(o, t, 1400, 0.55, 0.1);
      boom(o, t, 125, 28, 1, 0.36, 0.35);
      tone(o, t, 'sine', 60, 30, 0.6, 0.4);
      hiss(o, t + 0.02, 'lowpass', 3200, 140, 0.34, 1.0, 1);
      tone(o, t + 0.25, 'square', 900, 700, 0.05, 0.04); // the bolt
      tone(o, t + 0.36, 'square', 650, 500, 0.05, 0.05);
      break;
    case 'smgShot': // short, tight and punchy: many in a row must not turn to mush
      hiss(o, t, 'highpass', 8000, 5000, 0.4, 0.008);
      crunch(o, t, 3000, 0.48, 0.045, 0.15);
      boom(o, t, 180, 60, 0.55, 0.065);
      tone(o, t, 'sine', 80, 50, 0.25, 0.08);
      hiss(o, t + 0.008, 'lowpass', 2200, 400, 0.1, 0.12, 0.5);
      break;
    case 'enemySniper':
      enemySniperNear(o, t, intensity);
      break;
    case 'enemySniperFar':
      enemySniperFar(o, t, intensity);
      break;
    case 'enemySmg':
      enemySmgNear(o, t, intensity);
      break;
    case 'enemySmgFar':
      enemySmgFar(o, t, intensity);
      break;
    case 'knifeSwing': // a fast, sharp swish of air and a thin metallic ring
      hiss(o, t, 'bandpass', 1800, 5200, 0.32, 0.13);
      hiss(o, t + 0.04, 'highpass', 6000, 3000, 0.12, 0.08);
      tone(o, t + 0.02, 'sine', 4200, 3900, 0.04, 0.18);
      break;
    case 'enemyKnife':
      hiss(o, t, 'bandpass', 1500, 4200, 0.2 * intensity, 0.12);
      break;
    case 'reloadStart': // magazine out: a metal click and a slide
      tone(o, t, 'square', 1500, 1200, 0.07, 0.03);
      hiss(o, t + 0.04, 'bandpass', 2500, 1200, 0.12, 0.12);
      break;
    case 'reloadEnd': // magazine in and the slide racked: two hard clacks
      tone(o, t, 'square', 1100, 900, 0.09, 0.03);
      crunch(o, t, 3000, 0.15, 0.03);
      tone(o, t + 0.09, 'square', 1700, 1400, 0.1, 0.03);
      crunch(o, t + 0.09, 3500, 0.18, 0.035);
      break;
    case 'switch': // a quick cloth swish and a click
      hiss(o, t, 'bandpass', 1200, 2600, 0.12, 0.1);
      tone(o, t + 0.08, 'square', 1300, 1100, 0.06, 0.03);
      break;
    case 'scopeIn': // glass and brass: a soft high ring
      tone(o, t, 'sine', 2400, 2600, 0.05, 0.12);
      hiss(o, t, 'highpass', 5000, 3000, 0.05, 0.06);
      break;
    case 'recoil': // a whoosh of air pushed away when a charge is spent
      hiss(o, t + 0.01, 'bandpass', 500, 2200, 0.28, 0.12);
      hiss(o, t + 0.08, 'lowpass', 1800, 160, 0.3, 0.3);
      break;
    case 'dryFire': // no charge left: thin click
      tone(o, t, 'square', 2200, 1800, 0.08, 0.025);
      break;
    case 'land': // a firm boot on stone, a grainy scrape on hard landings
      boom(o, t, 95, 40, 0.25 + 0.5 * intensity, 0.09 + 0.08 * intensity);
      hiss(o, t, 'lowpass', 900, 150, 0.12 + 0.22 * intensity, 0.08);
      if (intensity > 0.4) hiss(o, t + 0.015, 'bandpass', 2200, 800, 0.14 * intensity, 0.14);
      break;
    case 'hit': // hit marker (v2 M26): a crisp, dry "tsk" with a little body, never a shot
      hiss(o, t, 'highpass', 7000, 5000, 0.42, 0.018);
      tone(o, t, 'triangle', 1900, 1850, 0.26, 0.045);
      tone(o, t, 'sine', 950, 930, 0.18, 0.05);
      boom(o, t, 150, 80, 0.28, 0.05);
      break;
    case 'headshot': // the reward: a crack, a metal "ping" that rings out, a heavy punch
      hiss(o, t, 'highpass', 8000, 5500, 0.6, 0.03);
      crunch(o, t, 4200, 0.45, 0.07);
      tone(o, t + 0.004, 'sine', 3520, 3510, 0.4, 0.55, 0.25);
      tone(o, t + 0.006, 'sine', 5280, 5270, 0.16, 0.35);
      tone(o, t + 0.004, 'triangle', 1760, 1750, 0.16, 0.25);
      boom(o, t, 160, 45, 0.6, 0.16);
      break;
    case 'checkpoint': // a singing bowl: inharmonic partials with a long ring
      tone(o, t, 'sine', 528, 526, 0.28, 1.3);
      tone(o, t, 'sine', 1342, 1338, 0.12, 0.9);
      tone(o, t, 'sine', 2214, 2210, 0.06, 0.6);
      tone(o, t + 0.07, 'sine', 792, 790, 0.14, 1.0);
      break;
    case 'newBest':
      [523, 659, 784, 1047].forEach((f, i) => tone(o, t + i * 0.08, 'triangle', f, f, 0.3, 0.25));
      break;
    case 'ringOut':
      tone(o, t, 'sine', 420, 110, 0.35, 0.45);
      break;
    case 'enemyShot': // the opponent's shot close by (`enemyShots.ts`)
      enemyShotNear(o, t, intensity);
      break;
    case 'enemyShotFar':
      enemyShotFar(o, t, intensity);
      break;
    case 'hurt': // you got hit: a dull, close thud and a crunch
      boom(o, t, 90, 40, 0.55, 0.12);
      crunch(o, t, 1100, 0.3, 0.09);
      break;
    case 'kill':
      playKillSound(o.ctx, o.destination, 0);
      break;
    case 'kill2':
      playKillSound(o.ctx, o.destination, 1);
      break;
    case 'kill3':
      playKillSound(o.ctx, o.destination, 2);
      break;
    case 'kill4':
      playKillSound(o.ctx, o.destination, 3);
      break;
    case 'kill5':
      playKillSound(o.ctx, o.destination, 4);
      break;
    case 'shatter': // a robot breaks apart, under the kill sound: stone cracks, rattling pieces
      hiss(o, t, 'highpass', 3500, 1200, 0.16, 0.1);
      tone(o, t, 'sine', 120, 40, 0.18, 0.2);
      for (let i = 0; i < 6; i++) {
        const at = t + 0.04 + Math.random() * 0.35;
        tone(o, at, 'square', 900 + Math.random() * 1400, 600, 0.025, 0.04);
      }
      break;
    case 'slide': // a soft rush of air and cloth (`movementSounds.ts`)
      slideSound(o, t, intensity);
      break;
    case 'enemySlide':
      enemySlideSound(o, t, intensity);
      break;
    case 'step':
      stepSound(o, t, intensity);
      break;
    case 'enemyStep':
      enemyStepSound(o, t, intensity);
      break;
    case 'charge': // a charge is back: a short rising hum
      tone(o, t, 'sine', 220, 330, 0.09, 0.16);
      tone(o, t + 0.03, 'sine', 660, 880, 0.04, 0.14);
      break;
    case 'victory': {
      // An original 8-bit "course clear" jingle (v4 M37 playtest: "more like a jump-and-run"):
      // a square-wave lead that hops up, turns, and lands on a held high C over a bouncing
      // triangle bass, with noise ticks for drums and a last bright chord.
      for (const [at, f, len] of WIN_LEAD) tone(o, t + at, 'square', f, f, 0.05, len, 0.08);
      for (const [at, f, len] of WIN_BASS) tone(o, t + at, 'triangle', f, f, 0.16, len);
      for (let i = 0; i < 8; i++) hiss(o, t + i * 0.18, 'highpass', 7000, 9000, 0.03, 0.04);
      for (const f of [1047, 1319, 1568])
        tone(o, t + 1.62, 'square', f, f * 1.004, 0.028, 1.1, 0.15);
      tone(o, t + 1.62, 'triangle', 131, 131, 0.18, 1.2);
      tone(o, t + 1.62, 'sine', 2093, 2637, 0.02, 0.9, 0.3);
      break;
    }
    case 'bandage': // cloth: three soft tearing pulls
      for (let i = 0; i < 3; i++) hiss(o, t + i * 0.22, 'bandpass', 2400, 1400, 0.09, 0.16);
      break;
    case 'medkit': // a case's latches, then the hiss of a spray
      tone(o, t, 'square', 1800, 1200, 0.04, 0.03);
      tone(o, t + 0.07, 'square', 1700, 1100, 0.04, 0.03);
      hiss(o, t + 0.35, 'highpass', 5000, 3000, 0.05, 0.5);
      break;
    case 'shieldUse': // a canister clicks in, then a charge winding up
      tone(o, t, 'square', 900, 600, 0.05, 0.04);
      tone(o, t + 0.05, 'sawtooth', 160, 640, 0.035, 0.9, 0.2);
      tone(o, t + 0.05, 'sine', 320, 1280, 0.04, 0.9, 0.2);
      break;
    case 'shieldDone': // the shield up: a bright, glassy chime
      tone(o, t, 'sine', 1320, 1980, 0.06, 0.35, 0.35);
      tone(o, t + 0.04, 'triangle', 660, 990, 0.05, 0.4, 0.3);
      break;
    case 'shieldHit':
    case 'shieldBreak':
    case 'shieldHurt':
    case 'ownShieldBreak':
      playShieldSound(o, t, name, intensity);
      break;
    case 'heal': // health back after a kill (v3 M31): a soft, low rise, under everything else
      tone(o, t + 0.12, 'sine', 330, 495, 0.1, 0.32, 0.25);
      tone(o, t + 0.12, 'triangle', 660, 990, 0.035, 0.28, 0.25);
      break;
    default:
      playIslandSound(o, t, name, intensity);
  }
}
