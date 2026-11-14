import type { Box } from '../sim/types';
import type { AudioEngine } from './engine';
import {
  behindness,
  lateral,
  loudness,
  muffle,
  nearMix,
  reachOf,
  shade,
  shadeGain,
  wetness,
} from './hearing';
import { occlusion } from './occlusion';
import { playSound, type SoundName } from './synth';
import type { Out } from './voices';

/** Spatial voices at once: a Battle Royale fight of many must not pile up panners. */
export const SPATIAL_VOICES = 32;
/** Quieter than this (0..1) a placed sound is not played. */
const SILENT = 0.002;
/** A sound takes a busy voice only when this much louder than the quietest one playing. */
const STEAL_MARGIN = 1.5;
/**
 * Stereo pan after the HRTF for a sound straight to one side: the HRTF alone gives bass-heavy
 * shots only 2-3 dB between the ears at 20 m (measured), too little to tell left from right
 * in a fight; this adds a level difference at all frequencies.
 */
const WIDEN = 0.4;

/**
 * Which of a fixed set of voices a new sound gets (pure, so it is testable): a free one,
 * else the quietest playing one if the new sound is clearly louder, else none (it is
 * dropped: the quietest sounds of a big fight are the ones nobody would miss).
 */
export class VoiceBook {
  private readonly until: Float64Array;
  private readonly level: Float32Array;

  constructor(readonly size: number) {
    this.until = new Float64Array(size);
    this.level = new Float32Array(size);
  }

  /** Index of the voice for a sound of `level` at `now` (s) held `hold` s, or -1. */
  take(now: number, level: number, hold: number): number {
    let quietest = -1;
    for (let i = 0; i < this.size; i++) {
      if ((this.until[i] ?? 0) <= now) return this.claim(i, now, level, hold);
      if (quietest < 0 || (this.level[i] ?? 0) < (this.level[quietest] ?? 0)) quietest = i;
    }
    if (quietest >= 0 && level > (this.level[quietest] ?? 0) * STEAL_MARGIN) {
      return this.claim(quietest, now, level, hold);
    }
    return -1;
  }

  /** Voices playing at `now`. */
  busy(now: number): number {
    let n = 0;
    for (let i = 0; i < this.size; i++) if ((this.until[i] ?? 0) > now) n++;
    return n;
  }

  private claim(i: number, now: number, level: number, hold: number): number {
    this.until[i] = now + hold;
    this.level[i] = level;
    return i;
  }
}

interface Voice {
  air: BiquadFilterNode;
  panner: PannerNode;
  widen: StereoPannerNode;
  wet: GainNode;
  /** The room send's own low-pass: a far echo is as dull as the far bang. */
  wetAir: BiquadFilterNode;
  out: Out;
}

/**
 * Other players' sounds placed in the world (v2 M26, reworked 2026-11-14: "hear the
 * enemies better, better 3D audio, more real by distance"). A fixed pool of voices, each a
 * low-pass (air, the head's shadow, walls) into an HRTF panner (left, right, front, behind,
 * above) and a slight stereo widening, with its own room send that grows with distance. Per sound: loudness by our own
 * curve (silent beyond the sound's reach), a near layer fading into a far one for shots,
 * darker behind you, muffled and quieter behind walls. Nothing is created per sound but
 * the recipe's own short-lived sources.
 */
export class SpatialMix {
  /** The level's static boxes, for occlusion (none: everything is heard in the open). */
  boxes: readonly Box[] | null = null;
  private ctx: AudioContext | null = null;
  private readonly voices: Voice[] = [];
  readonly book = new VoiceBook(SPATIAL_VOICES);

  constructor(private readonly engine: AudioEngine) {}

  /** Plays `name` at world (x, y, z), heard from the engine's ear. */
  play(name: SoundName, intensity: number, x: number, y: number, z: number): void {
    const out = this.engine.output;
    if (!out) return;
    if (out.ctx !== this.ctx) this.build(out.ctx, out.destination, out.reverb);
    const ear = this.engine.ear;
    const r = reachOf(name);
    const dx = x - ear.x;
    const dz = z - ear.z;
    const d = Math.hypot(dx, y - ear.y, dz);
    let level = loudness(d, r) * intensity;
    if (level <= SILENT) return;
    const behind = behindness(dx, dz, ear.fx, ear.fz);
    const walls = this.boxes && d > 1.5 ? occlusion(this.boxes, ear, x, y + (r.lift ?? 0), z) : 0;
    level *= shadeGain(walls);
    const now = out.ctx.currentTime;
    const i = this.book.take(now, level, r.hold);
    const v = this.voices[i];
    if (!v) return;
    const cutoff = shade(muffle(d, r), behind, walls);
    v.air.frequency.value = cutoff;
    v.wetAir.frequency.value = cutoff;
    v.wet.gain.value = wetness(d, r) * (1 + 0.6 * walls);
    const p = v.panner;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else p.setPosition(x, y, z);
    v.widen.pan.value = WIDEN * lateral(dx, dz, ear.fx, ear.fz);
    const near = r.layer ? nearMix(d, r) : 1;
    if (near > 0.01) playSound(v.out, name, level * near);
    if (r.layer && near < 0.99) playSound(v.out, r.layer, level * (1 - near));
  }

  private build(ctx: AudioContext, destination: AudioNode, reverb: AudioNode | undefined): void {
    for (const v of this.voices) {
      v.air.disconnect();
      v.panner.disconnect();
      v.widen.disconnect();
      v.wet.disconnect();
      v.wetAir.disconnect();
    }
    this.voices.length = 0;
    this.ctx = ctx;
    for (let i = 0; i < SPATIAL_VOICES; i++) {
      const air = ctx.createBiquadFilter();
      air.type = 'lowpass';
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      // Loudness comes from our own curve; the panner only places the sound.
      panner.distanceModel = 'linear';
      panner.rolloffFactor = 0;
      const widen = ctx.createStereoPanner();
      air.connect(panner);
      panner.connect(widen);
      widen.connect(destination);
      const wet = ctx.createGain();
      const wetAir = ctx.createBiquadFilter();
      wetAir.type = 'lowpass';
      wet.connect(wetAir);
      if (reverb) wetAir.connect(reverb);
      this.voices.push({
        air,
        panner,
        widen,
        wet,
        wetAir,
        out: { ctx, destination: air, reverb: wet },
      });
    }
  }
}
