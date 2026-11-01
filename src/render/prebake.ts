import type { LevelDef, Vec3 } from '../sim/types';
import type { BakeRequest } from './bakeWorker';
import { levelTrims } from './decor';
import { lightTexture, type LightBake } from './lightmap';
import { themedStyle, type StyleDef } from './style';

/**
 * Light bakes per level, sun and texel size. The menu builds an arena again each time it
 * is picked, and the bake is the slowest part of that (Foundry: ~0.4 s); a bake texture is
 * plain data, so renderers can share it.
 */
export const bakeCache = new Map<string, LightBake>();

const DEFAULT_SUN: [number, number, number] = [0.45, 1.0, 0.3];

export function bakeKey(level: LevelDef, texel: number, style: StyleDef, decor: number): string {
  return `${level.id}:${texel}:${(style.world?.sunDir ?? DEFAULT_SUN).join()}:${decor}`;
}

let worker: Worker | null = null;
const pending = new Map<string, Promise<void>>();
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
  const style = themedStyle(level);
  if (texel <= 0 || !style.world || typeof Worker === 'undefined') return Promise.resolve();
  const trims = levelTrims(level, style);
  const key = bakeKey(level, texel, style, trims.length);
  if (bakeCache.has(key)) return Promise.resolve();
  const running = pending.get(key);
  if (running) return running;
  if (!worker) {
    worker = new Worker(new URL('./bakeWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<BakeReply>) => {
      const { key: done, data, rects, texelSize, width, height } = e.data;
      const texture = lightTexture(data, width, height);
      bakeCache.set(done, { texture, rects, texelSize, width, height });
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
    boxes: [...level.boxes, ...trims].map(plain),
    occluders: level.boxes.map((b) => ({ ...b, min: { ...b.min }, max: { ...b.max } })),
    sun: style.world.sunDir,
    texel,
  };
  const promise = new Promise<void>((resolve) => resolvers.set(key, resolve));
  pending.set(key, promise);
  worker.postMessage(request);
  return promise;
}
