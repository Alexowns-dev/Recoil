import type { LevelTheme } from '../sim/types';
import { loadEntry, saveEntry } from './bakeStore';
import { gfxMode } from './gfxMode';
import { withPbrSurfaces } from './pbrSurfaces';
import type { SurfaceRequest } from './surfaceWorker';
import {
  providePaintedSurfaces,
  SURFACE_LAYERS,
  SURFACE_VERSION,
  type SurfacePixels,
} from './textures';

interface SurfaceReply {
  from: number;
  detail: Uint8Array;
  normal: Uint8Array;
}

/**
 * Gets the surface textures ready before the level is built (v3 M29 playtest: "Play takes
 * a while"; at 1024 px painting them took ~2 s on the main thread while the page froze):
 * from the browser storage when an earlier page painted them, else painted in workers and
 * kept. Resolves when `surfaceTextures(size)` can use them; when all of that fails they
 * are painted on first use, as before.
 */
export async function prepareSurfaces(size: number, theme: LevelTheme = 'noon'): Promise<void> {
  const pixels = await paintedSurfaces(size);
  if (!pixels) return;
  // New graphics (`?gfx=next`): the map mood's photo-based layers over the painted ones
  // (the menu, which shows several arenas, takes noon's); on any failure the painted ones.
  const next = gfxMode() === 'next' ? await withPbrSurfaces(size, pixels, theme) : null;
  providePaintedSurfaces(size, next ?? pixels);
}

/** The procedural layers: kept in browser storage, else painted in workers and kept. */
async function paintedSurfaces(size: number): Promise<SurfacePixels | null> {
  const key = `surfaces:v${SURFACE_VERSION}:${size}`;
  const stored = await loadEntry<SurfacePixels & { saved: number }>(key);
  if (stored) return stored;
  const pixels = await paintInWorkers(size);
  if (!pixels) return null;
  const saving = saveEntry(key, { ...pixels, saved: Date.now() });
  // The photo layers are written into these very arrays: keep the painted ones first
  // (the store writes after it opened). Only on a first visit.
  if (gfxMode() === 'next') await saving;
  return pixels;
}

function paintInWorkers(size: number): Promise<SurfacePixels | null> {
  if (typeof Worker === 'undefined') return Promise.resolve(null);
  // At most three: more barely helps (six layers) and crowds out the page's own thread.
  const cores = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  const per = Math.ceil(SURFACE_LAYERS / cores);
  const layerBytes = size * size * 4;
  const detail = new Uint8Array(layerBytes * SURFACE_LAYERS);
  const normal = new Uint8Array(layerBytes * SURFACE_LAYERS);
  const jobs: Promise<void>[] = [];
  for (let from = 0; from < SURFACE_LAYERS; from += per) {
    const to = Math.min(SURFACE_LAYERS, from + per);
    jobs.push(
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL('./surfaceWorker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (e: MessageEvent<SurfaceReply>) => {
          detail.set(e.data.detail, e.data.from * layerBytes);
          normal.set(e.data.normal, e.data.from * layerBytes);
          worker.terminate();
          resolve();
        };
        worker.onerror = () => {
          worker.terminate();
          reject(new Error('surface worker failed'));
        };
        const request: SurfaceRequest = { size, from, to };
        worker.postMessage(request);
      }),
    );
  }
  return Promise.all(jobs).then(
    () => ({ detail, normal }),
    // A failed worker: paint on first use instead.
    () => null,
  );
}
