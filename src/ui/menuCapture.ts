import { PerspectiveCamera, Vector3, type Material, type Mesh } from 'three';
import type { LevelDef } from '../sim/types';
import { updateLevelMaterial } from '../render/levelMaterial';
import type { WorldScene } from '../render/scene';
import type { MenuPreview } from './menuPreview';
import { writeWebm, type WebmFrame } from './webmWriter';

/**
 * The Battle Royale backdrop of the main menu, made by the game itself for `npm run thumbs`
 * (dev only): a picture and a seamless video loop of the island. The menu shows them instead
 * of building the island (its build stalls the main thread for 0.3-1.3 s, menuIsland.ts).
 */

type Vec3 = readonly [number, number, number];

/** Where the camera looks from and at, the point it swings around, and the haze. */
export interface IslandView {
  from: Vec3;
  at: Vec3;
  pivot: Vec3;
  fog: readonly [number, number];
}

/**
 * How the loop moves: a rest on the picture's view, then a slow swing out and back with
 * eased ends, so the seam is a moment of rest (the encoder sharpens the first frames there).
 */
export interface LoopShape {
  /** s of the swing out and back. */
  seconds: number;
  /** s of rest on the picture's view at the start. */
  hold: number;
  fps: number;
  /** rad the camera turns around the pivot at the far end of the swing. */
  swing: number;
  /** m the camera rises at the far end. */
  lift: number;
  /** bits per second of the video (the encoder's target, quality mode). */
  bitrate: number;
}

/** m beyond which nothing is drawn: past it a fog-colored plane crossed the sky. */
const FAR = 1300;

/** Every chunk shown (as from high above) and a thinner haze than in the game; undoes it. */
function openIsland(world: WorldScene, fog: readonly [number, number]): () => void {
  world.chunks?.update(new Vector3(0, 2000, 0));
  const fogged: { near: { value: number }; far: { value: number }; was: [number, number] }[] = [];
  world.scene.traverse((o) => {
    const m = (o as Mesh).material as Material | Material[] | undefined;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
      const u = (mat as { uniforms?: Record<string, { value: number }> }).uniforms;
      if (!u?.uFogNear || !u.uFogFar || fogged.some((f) => f.near === u.uFogNear)) continue;
      fogged.push({ near: u.uFogNear, far: u.uFogFar, was: [u.uFogNear.value, u.uFogFar.value] });
      u.uFogNear.value = fog[0];
      u.uFogFar.value = fog[1];
    }
  });
  return () => {
    for (const f of fogged) [f.near.value, f.far.value] = f.was;
  };
}

/** Puts `cam` at the view turned by `angle` around the pivot's vertical axis, `lift` higher. */
function aim(cam: PerspectiveCamera, view: IslandView, angle: number, lift = 0): void {
  const [px, , pz] = view.pivot;
  const turn = (p: Vec3): [number, number, number] => {
    const dx = p[0] - px;
    const dz = p[2] - pz;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [px + dx * c + dz * s, p[1], pz - dx * s + dz * c];
  };
  cam.position.set(...turn(view.from));
  cam.position.y += lift;
  cam.lookAt(...turn(view.at));
}

function draw(preview: MenuPreview, world: WorldScene, cam: PerspectiveCamera): void {
  world.scenery?.update(cam, 0);
  updateLevelMaterial(world.levelMaterial, cam.position);
  preview.renderer.render(world.scene, cam);
}

/** The island from `view` as a `w`×`h` JPEG data URL (the canvas must be 16:9). */
export async function islandPicture(
  preview: MenuPreview,
  level: LevelDef,
  view: IslandView,
  w: number,
  h: number,
): Promise<string> {
  const world = await preview.world(level);
  const restore = openIsland(world, view.fog);
  const cam = new PerspectiveCamera(42, w / h, 0.5, FAR);
  aim(cam, view, 0);
  draw(preview, world, cam);
  // Read in the task that drew it: the canvas is still there.
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingQuality = 'high';
  g.drawImage(preview.renderer.domElement, 0, 0, w, h);
  restore();
  return out.toDataURL('image/jpeg', 0.93);
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** VP9 profile 0, level 4.1 (1080p30), 8 bit (AV1 from Chrome's encoder was blurrier per MB). */
const CODEC = 'vp09.00.41.08';

/**
 * A seamless loop of the island as a WebM data URL. Rendered frame by frame, not in real time:
 * each frame is posed at its own time, drawn and handed to the browser's video encoder
 * (WebCodecs) in quality mode, so the file is as sharp as its bitrate allows (Chrome's
 * real-time recorder blurred it to half the picture's edge detail). It rests on the picture's
 * view, then swings out and back with eased ends (position and speed meet at the seam). The
 * live menu rests meanwhile.
 */
export async function islandLoop(
  preview: MenuPreview,
  level: LevelDef,
  view: IslandView,
  shape: LoopShape,
): Promise<string> {
  const world = await preview.world(level);
  const restore = openIsland(world, view.fog);
  const canvas = preview.renderer.domElement;
  const { width, height } = canvas;
  const cam = new PerspectiveCamera(42, width / height, 0.5, FAR);
  // 0 during the rest, then up to 1 and back down with eased ends.
  const ease = (t: number): number =>
    t < shape.hold ? 0 : (1 - Math.cos((2 * Math.PI * (t - shape.hold)) / shape.seconds)) / 2;
  const wasPaused = preview.paused;
  preview.paused = true;
  const count = Math.round((shape.hold + shape.seconds) * shape.fps);
  const step = 1e6 / shape.fps;
  // Frames of the first view encoded before the file starts: the encoder settles its quality on
  // them, so the first key frame (shown at every loop start) is sharp too.
  const warmup = Math.round(shape.fps);
  const frames: WebmFrame[] = [];
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      // The warm-up frames are dropped: the file starts on the key frame after them.
      const time = (chunk.timestamp - Math.round(warmup * step)) / 1000;
      if (time >= 0) frames.push({ time, key: chunk.type === 'key', data });
    },
    error: (e) => (failure = e),
  });
  encoder.configure({
    codec: CODEC,
    width,
    height,
    bitrate: shape.bitrate,
    bitrateMode: 'variable',
    framerate: shape.fps,
    latencyMode: 'quality',
  });
  for (let i = -warmup; i < count && !failure; i++) {
    const t = Math.max(0, i) / shape.fps;
    aim(cam, view, shape.swing * ease(t), shape.lift * ease(t));
    draw(preview, world, cam);
    // Taken in the task that drew it: the canvas still holds the frame.
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round((i + warmup) * step),
      duration: step,
    });
    // One key frame, where the file (and every loop) starts: the rest spends its bits on detail.
    encoder.encode(frame, { keyFrame: i === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 4) await wait(5);
  }
  await encoder.flush();
  encoder.close();
  restore();
  preview.paused = wasPaused;
  if (failure) throw failure;
  frames.sort((a, b) => a.time - b.time);
  const file = writeWebm({ codec: 'V_VP9', width, height }, frames, (count * step) / 1000);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(new Blob([file as BlobPart], { type: 'video/webm' }));
  });
}
