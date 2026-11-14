import { warmKillSounds } from './killSound';

/** s of the room tail; the impulse response is generated (no audio files). */
const ROOM_SECONDS = 0.7;

/** Decaying stereo noise, darker toward the end: a small stone court as a convolution reverb. */
export function roomImpulse(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * ROOM_SECONDS);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // A one-pole lowpass that closes over time: early reflections bright, the tail dull.
      const k = 0.9 - 0.75 * t;
      smooth = smooth * (1 - k) + (Math.random() * 2 - 1) * k;
      data[i] = smooth * Math.pow(1 - t, 3.2);
    }
  }
  return buffer;
}

/**
 * Owns the AudioContext and the mix: sfx (dry) and a reverb send -> high-pass -> glue
 * compressor -> brick-wall limiter -> master -> speakers (M15: cleaner, louder, no
 * clipping). Browsers only allow audio after a user gesture, so the context is created on
 * `unlock()`.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private reverb: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterVolume = 0.8;
  private sfxVolume = 1;
  private failed = false;

  /** Call from a click or key handler. Safe to call repeatedly. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        this.failed = true;
        return; // no audio support
      }
      this.master = this.ctx.createGain();
      this.sfx = this.ctx.createGain();
      // Sounds send part of themselves into a short room: shots get a tail, the mix depth.
      this.reverb = this.ctx.createGain();
      const room = this.ctx.createConvolver();
      room.buffer = roomImpulse(this.ctx);
      const wet = this.ctx.createGain();
      // v2 M26 playtest: less room (the tails summed up to a constant hiss).
      wet.gain.value = 0.32;
      this.reverb.connect(room);
      room.connect(wet);
      // Rumble below 35 Hz only muddies small speakers.
      const highpass = this.ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 35;
      wet.connect(this.sfx); // the tail follows the effects volume too
      this.sfx.connect(highpass);
      // Glue: layered hits stay punchy; then a fast limiter so nothing clips.
      const glue = this.ctx.createDynamicsCompressor();
      glue.threshold.value = -18;
      glue.knee.value = 8;
      glue.ratio.value = 4;
      glue.attack.value = 0.006;
      glue.release.value = 0.12;
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -3;
      this.limiter.knee.value = 0;
      this.limiter.ratio.value = 20;
      this.limiter.attack.value = 0.001;
      this.limiter.release.value = 0.08;
      highpass.connect(glue);
      glue.connect(this.limiter);
      this.limiter.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.applyVolumes();
      warmKillSounds();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Sound can play now; false while the browser holds it back (no click yet, interrupted). */
  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** This browser has no audio at all (nothing to wait for). */
  get unsupported(): boolean {
    return this.failed;
  }

  /**
   * Unlocks and waits until sound really runs: true once it does, false if the browser
   * still holds it back after `ms` (it needs a click first).
   */
  async ready(ms = 400): Promise<boolean> {
    this.unlock();
    if (!this.ctx) return false;
    if (this.ctx.state === 'running') return true;
    const resumed = this.ctx.resume().then(() => true);
    const late = new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), ms));
    return Promise.race([resumed, late]);
  }

  /**
   * The listener for spatial sounds (v2 M26): the camera's position and facing, per
   * frame. Positions are in world meters, like the game.
   */
  listen(x: number, y: number, z: number, fx: number, fy: number, fz: number): void {
    this.ear.x = x;
    this.ear.y = y;
    this.ear.z = z;
    this.ear.fx = fx;
    this.ear.fy = fy;
    this.ear.fz = fz;
    const l = this.ctx?.listener;
    if (!l || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setValueAtTime(x, t);
      l.positionY.setValueAtTime(y, t);
      l.positionZ.setValueAtTime(z, t);
      l.forwardX.setValueAtTime(fx, t);
      l.forwardY.setValueAtTime(fy, t);
      l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(0, t);
      l.upY.setValueAtTime(1, t);
      l.upZ.setValueAtTime(0, t);
    } else {
      // Older browsers (Firefox before 125).
      l.setPosition(x, y, z);
      l.setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /**
   * Where the listener is (the camera) and where it looks, for the distance, direction and
   * occlusion of placed sounds.
   */
  readonly ear = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1 };

  private capture: MediaStreamAudioDestinationNode | null = null;

  /** Everything you hear as a stream (clip videos record it); null before `unlock()`. */
  captureStream(): MediaStream | null {
    if (!this.ctx || !this.master) return null;
    if (!this.capture) {
      this.capture = this.ctx.createMediaStreamDestination();
      this.master.connect(this.capture);
    }
    return this.capture.stream;
  }

  setVolumes(master: number, sfx: number): void {
    this.masterVolume = master;
    this.sfxVolume = sfx;
    this.applyVolumes();
  }

  /** Context and the node sounds connect to, or null while locked. */
  get output(): {
    ctx: AudioContext;
    destination: AudioNode;
    reverb: AudioNode | undefined;
  } | null {
    if (!this.ctx || !this.sfx || this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, destination: this.sfx, reverb: this.reverb ?? undefined };
  }

  private applyVolumes(): void {
    if (this.master) this.master.gain.value = this.masterVolume;
    if (this.sfx) this.sfx.gain.value = this.sfxVolume;
  }
}
