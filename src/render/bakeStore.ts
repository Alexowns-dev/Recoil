import { dbHas, dbLoad, dbSave, type StoredBake } from './bakeDb';
import type { LightBake } from './lightmap';
import type { StoreRequest } from './storeWorker';

export type { StoredBake } from './bakeDb';

let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, (value: unknown) => void>();

/** The storage worker, started on first use; null where workers are missing (tests). */
function storeWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker =
      typeof Worker === 'undefined'
        ? null
        : new Worker(new URL('./storeWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  if (worker) {
    worker.onmessage = (e: MessageEvent<{ id: number; value: unknown }>) => {
      waiting.get(e.data.id)?.(e.data.value);
      waiting.delete(e.data.id);
    };
    // A broken worker: answer everything still waiting with nothing, go direct from now on.
    worker.onerror = () => {
      for (const done of waiting.values()) done(null);
      waiting.clear();
      worker = null;
    };
  }
  return worker;
}

function call<T>(request: Omit<StoreRequest, 'id'>, direct: () => Promise<T>): Promise<T> {
  const w = storeWorker();
  if (!w) return direct();
  const id = nextId++;
  return new Promise<T>((resolve) => {
    waiting.set(id, (value) => resolve(value as T));
    w.postMessage({ ...request, id });
  });
}

/**
 * Light bakes kept across page loads (v3 M29 playtest: "Play takes a while"): a bake is
 * the slowest part of building a map (2-4 s), and Play loads a new page, so the menu's
 * bakes were lost. Every call fails soft: no storage only means baking again. Reads and
 * writes run in a worker (`storeWorker.ts`).
 */
export function loadBake(key: string): Promise<StoredBake | null> {
  return loadEntry<StoredBake>(key);
}

export function saveBake(key: string, bake: LightBake): Promise<void> {
  return saveEntry<StoredBake>(key, {
    data: bake.texture.image.data as Uint8Array,
    rects: bake.rects,
    texelSize: bake.texelSize,
    width: bake.width,
    height: bake.height,
    saved: Date.now(),
  });
}

/** Any kept entry (bakes, painted surfaces); null when missing or storage is off. */
export function loadEntry<T extends { saved: number }>(key: string): Promise<T | null> {
  return call<T | null>({ op: 'load', key }, () => dbLoad<T>(key));
}

/** Whether an entry is kept, without reading it. */
export function hasEntry(key: string): Promise<boolean> {
  return call<boolean>({ op: 'has', key }, () => dbHas(key));
}

/** Keeps an entry (copied to the worker: the caller's arrays stay usable). */
export function saveEntry<T extends { saved: number }>(key: string, entry: T): Promise<void> {
  return call<unknown>({ op: 'save', key, entry }, () => dbSave(key, entry)).then(() => undefined);
}
