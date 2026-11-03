import type { LightBake } from './lightmap';

/** The plain data of a light bake, as IndexedDB keeps it. */
export interface StoredBake {
  data: Uint8Array;
  rects: Int32Array;
  texelSize: Float32Array;
  width: number;
  height: number;
  /** ms since 1970, for dropping the oldest. */
  saved: number;
}

const DB = 'recoil-cache';
const STORE = 'bakes';
/** Entries kept (bakes, surfaces, map pictures); the oldest go. */
const KEEP = 40;

let opening: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (!opening) {
    opening = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        // No IndexedDB (private mode, blocked storage): bake every time, as before.
        resolve(null);
      }
    });
  }
  return opening;
}

/**
 * Light bakes kept across page loads (v3 M29 playtest: "Play takes a while"): a bake is
 * the slowest part of building a map (2-4 s), and Play loads a new page, so the menu's
 * bakes were lost. Every call fails soft: no storage only means baking again.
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
export async function loadEntry<T extends { saved: number }>(key: string): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveEntry<T extends { saved: number }>(key: string, entry: T): Promise<void> {
  const db = await open();
  if (!db) return;
  try {
    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    store.put(entry, key);
    const all = store.getAllKeys();
    all.onsuccess = () => {
      if (all.result.length <= KEEP) return;
      // Drop the oldest beyond KEEP (rarely: a new preset or changed maps).
      const ages = store.getAll();
      ages.onsuccess = () => {
        const order = all.result
          .map((k, i) => ({ k, saved: (ages.result[i] as { saved: number }).saved }))
          .sort((a, b) => a.saved - b.saved);
        for (const old of order.slice(0, order.length - KEEP)) store.delete(old.k);
      };
    };
  } catch {
    // Quota or a closed database: the bake stays in memory only.
  }
}
