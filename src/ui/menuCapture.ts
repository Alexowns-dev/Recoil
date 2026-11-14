import { PerspectiveCamera, Vector3, type Material, type Mesh } from 'three';
import type { LevelDef } from '../sim/types';
import { updateLevelMaterial } from '../render/levelMaterial';
import type { WorldScene } from '../render/scene';
import type { MenuPreview } from './menuPreview';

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
  /** bits per second of the video. */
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
  return out.toDataURL('image/jpeg', 0.84);
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * A seamless loop of the island as a WebM data URL (VP9, recorded from the canvas in real
 * time). The camera follows the clock, not the frame count, so the motion matches the
 * recording's timestamps; it rests on the picture's view, then swings out and back with eased
 * ends (position and speed meet at the seam). The live menu rests meanwhile.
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
  const cam = new PerspectiveCamera(42, canvas.width / canvas.height, 0.5, FAR);
  // 0 during the rest, then up to 1 and back down with eased ends.
  const ease = (t: number): number =>
    t < shape.hold ? 0 : (1 - Math.cos((2 * Math.PI * (t - shape.hold)) / shape.seconds)) / 2;
  const pose = (t: number): void => aim(cam, view, shape.swing * ease(t), shape.lift * ease(t));
  const wasPaused = preview.paused;
  preview.paused = true;
  pose(0);
  draw(preview, world, cam);
  const stream = canvas.captureStream(shape.fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: shape.bitrate,
  });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  const done = new Promise<void>((r) => (recorder.onstop = () => r()));
  recorder.start();
  // One frame per tick at the video's rate, posed by the clock of the recording.
  const step = 1000 / shape.fps;
  const total = (shape.hold + shape.seconds) * 1000;
  const start = performance.now();
  for (let i = 1; start + i * step < start + total; i++) {
    pose((performance.now() - start) / 1000);
    draw(preview, world, cam);
    await wait(Math.max(0, start + i * step - performance.now()));
  }
  recorder.stop();
  await done;
  for (const track of stream.getTracks()) track.stop();
  restore();
  preview.paused = wasPaused;
  const blob = new Blob(parts, { type: 'video/webm' });
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(blob);
  });
}
