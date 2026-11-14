import { boom, crunch, hiss, tone, type Out } from './voices';

/** The shield's sounds (Battle Royale HUD milestone), all synthesized. */
export type ShieldSound = 'shieldHit' | 'shieldBreak' | 'shieldHurt' | 'ownShieldBreak';

/**
 * Shield sounds: glass rather than flesh, so a hit on a shield never sounds like a body hit
 * (`hit` is a dry "tsk" with a low thump; these ring high and thin, with no thump).
 * `intensity` (0..1) scales the hit on someone's shield (a head hit rings louder).
 */
export function playShieldSound(o: Out, t: number, name: ShieldSound, intensity: number): void {
  switch (name) {
    case 'shieldHit': {
      // A crisp, glassy "tink": a short bright tick and three inharmonic glass partials.
      const k = 0.6 + 0.4 * intensity;
      hiss(o, t, 'highpass', 9500, 6500, 0.32 * k, 0.014);
      tone(o, t, 'sine', 2730, 2700, 0.2 * k, 0.09);
      tone(o, t + 0.002, 'sine', 4310, 4290, 0.11 * k, 0.07);
      tone(o, t + 0.003, 'sine', 6170, 6150, 0.05 * k, 0.05);
      tone(o, t, 'triangle', 1365, 1350, 0.08 * k, 0.05);
      break;
    }
    case 'shieldBreak':
      // Glass cracks: a sharp crack, a falling ring, shards tinkling down, a low pulse.
      crunch(o, t, 5200, 0.42, 0.05);
      hiss(o, t, 'highpass', 8000, 3500, 0.26, 0.2, 0.2);
      tone(o, t, 'sine', 3000, 1700, 0.16, 0.28, 0.25);
      tone(o, t, 'triangle', 1500, 850, 0.08, 0.22);
      boom(o, t, 220, 60, 0.38, 0.16);
      for (let i = 0; i < 7; i++) {
        const at = t + 0.03 + i * 0.035 + Math.random() * 0.03;
        const f = 2600 + Math.random() * 3800;
        tone(o, at, 'sine', f, f * 0.97, 0.04 + Math.random() * 0.03, 0.06, 0.3);
      }
      break;
    case 'shieldHurt':
      // Your own shield takes a hit: a muffled glass knock, close and low.
      boom(o, t, 130, 60, 0.36, 0.08);
      tone(o, t, 'sine', 1560, 1480, 0.1, 0.08);
      hiss(o, t, 'bandpass', 3200, 1800, 0.14, 0.04);
      break;
    case 'ownShieldBreak':
      // Your shield is gone: a crack and a falling two-note warning you cannot miss.
      crunch(o, t, 2800, 0.34, 0.08);
      hiss(o, t, 'highpass', 6000, 2500, 0.14, 0.16, 0.2);
      tone(o, t + 0.02, 'square', 1180, 1150, 0.05, 0.1);
      tone(o, t + 0.13, 'square', 790, 760, 0.05, 0.16);
      tone(o, t + 0.02, 'sine', 1180, 590, 0.12, 0.3, 0.2);
      boom(o, t, 140, 45, 0.4, 0.14);
      break;
  }
}
