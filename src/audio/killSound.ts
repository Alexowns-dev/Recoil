import { KILL_TONE_RATE, renderKillTone, type KillStage, type KillToneSamples } from './killTone';

let warming = false;
let prepared: (KillToneSamples | undefined)[] = [];
const buffers: (AudioBuffer | undefined)[] = [];

/** Prepare the five synthetic cues off the main thread when audio unlocks. */
export function warmKillSounds(): void {
  if (warming || typeof Worker === 'undefined') return;
  warming = true;
  try {
    const worker = new Worker(new URL('./killTone.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<KillToneSamples[]>) => {
      prepared = data.map((samples, stage) => (buffers[stage] ? undefined : samples));
      worker.terminate();
    };
    worker.onerror = () => worker.terminate();
  } catch {
    // Playback can still synthesize a stage on demand if workers are blocked.
  }
}

export function playKillSound(
  ctx: BaseAudioContext,
  destination: AudioNode,
  stage: KillStage,
): void {
  let buffer = buffers[stage];
  if (!buffer) {
    const [left, right] = prepared[stage] ?? renderKillTone(stage);
    buffer = ctx.createBuffer(2, left.length, KILL_TONE_RATE);
    buffer.copyToChannel(left, 0);
    buffer.copyToChannel(right, 1);
    buffers[stage] = buffer;
    prepared[stage] = undefined;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(destination);
  source.start();
}
