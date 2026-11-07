import type { Box, LevelDef, Vec3 } from '../sim/types';
import type { BakeRequest } from './bakeWorker';
import { levelTrims } from './decor';
import { loadBake, saveBake } from './bakeStore';
import { lightTexture, type LightBake } from './lightmap';
import { themedStyle, type StyleDef } from './style';

/**
 * Light bakes per level, sun and texel size. The menu builds an arena again each time it
 * is picked, and the bake is the slowest part of that (Foundry: ~0.4 s); a bake texture is
 * plain data, so renderers can share it.
 */
export const bakeCache = new Map<string, LightBake>();

const DEFAULT_SUN: [number, number, number] = [0.45, 1.0, 0.3];

/** The level's boxes that are drawn as boxes (the others look like their scenery). */
export function drawnBoxes(level: LevelDef): Box[] {
  return level.boxes.filter((b) => !b.hidden);
}

/** The boxes that shade the level: hidden tree crowns and roofs do, the outer wall not. */
export function shadowBoxes(level: LevelDef): Box[] {
  return level.boxes.filter((b) => !b.noShadow);
}

/** Bump when the bake itself changes: stored bakes of an older version are not used. */
const BAKE_VERSION = 1;

/**
 * Names a bake. Bakes are kept across page loads, so the key also hashes the geometry:
 * a moved box must not pick up an old bake whose atlas no longer fits.
 */
export function bakeKey(level: LevelDef, texel: number, style: StyleDef, decor: number): string {
  let hash = 2166136261;
  for (const b of level.boxes) {
    for (const v of [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]) {
      hash = Math.imul(hash ^ Math.round(v * 1000), 16777619);
    }
  }
  const sun = (style.world?.sunDir ?? DEFAULT_SUN).join();
  return `v${BAKE_VERSION}:${level.id}:${texel}:${sun}:${decor}:${(hash >>> 0).toString(36)}`;
}

/** The key `createLevelMesh` will look up for `level` at `texel` (null: no bake). */
function levelKey(level: LevelDef, texel: number): string | null {
  const style = themedStyle(level);
  if (texel <= 0 || !style.world) return null;
  return bakeKey(level, texel, style, levelTrims(level, style).length);
}

/** Keeps a new bake for the next page load too (see bakeStore.ts). */
export function rememberBake(key: string, bake: LightBake): void {
  bakeCache.set(key, bake);
  void saveBake(key, bake);
}

/**
 * Loads `level`'s bake from the browser storage into the cache, if an earlier visit kept
 * it. Resolves true when the level needs no bake now.
 */
export async function restoreBake(level: LevelDef, texel: number): Promise<boolean> {
  const key = levelKey(level, texel);
  if (key === null || bakeCache.has(key)) return true;
  const stored = await loadBake(key);
  if (!stored) return false;
  const { data, rects, texelSize, width, height } = stored;
  bakeCache.set(key, {
    texture: lightTexture(data, width, height),
    rects,
    texelSize,
    width,
    height,
  });
  return true;
}

let worker: Worker | null = null;
const pending = new Map<string, Promise<void>>();
const preparing = new Map<string, Promise<void>>();
const resolvers = new Map<string, () => void>();

interface BakeReply {
  key: string;
  data: Uint8Array;
  rects: Int32Array;
  texelSize: Float32Array;
  width: number;
  height: number;
}

/**
 * Bakes `level`'s light in a worker (v2 M24 playtest: the menu switched to Foundry with a
 * hitch), so building it later only reuses the cache. Resolves when done; without worker
 * support it resolves at once and the bake happens when the level is built.
 */
export function prebakeLevel(level: LevelDef, texel: number): Promise<void> {
  const key = levelKey(level, texel);
  if (key === null || bakeCache.has(key)) return Promise.resolve();
  const known = preparing.get(key);
  if (known) return known;
  // The menu used to bypass persistent storage and bake every map again on every visit.
  const task = restoreBake(level, texel)
    .then((restored) => (restored ? undefined : bakeInWorker(level, texel)))
    .finally(() => preparing.delete(key));
  preparing.set(key, task);
  return task;
}

function bakeInWorker(level: LevelDef, texel: number): Promise<void> {
  const key = levelKey(level, texel);
  if (key === null || typeof Worker === 'undefined') return Promise.resolve();
  const style = themedStyle(level);
  const trims = levelTrims(level, style);
  if (bakeCache.has(key)) return Promise.resolve();
  const running = pending.get(key);
  if (running) return running;
  if (!worker) {
    worker = new Worker(new URL('./bakeWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<BakeReply>) => {
      const { key: done, data, rects, texelSize, width, height } = e.data;
      const texture = lightTexture(data, width, height);
      rememberBake(done, { texture, rects, texelSize, width, height });
      pending.delete(done);
      resolvers.get(done)?.();
      resolvers.delete(done);
    };
  }
  const plain = (b: { min: Vec3; max: Vec3 }): { min: Vec3; max: Vec3 } => ({
    min: { ...b.min },
    max: { ...b.max },
  });
  const request: BakeRequest = {
    key,
    boxes: [...drawnBoxes(level), ...trims].map(plain),
    occluders: shadowBoxes(level).map((b) => ({ ...b, min: { ...b.min }, max: { ...b.max } })),
    sun: style.world?.sunDir ?? DEFAULT_SUN,
    texel,
  };
  const promise = new Promise<void>((resolve) => resolvers.set(key, resolve));
  pending.set(key, promise);
  worker.postMessage(request);
  return promise;
}
