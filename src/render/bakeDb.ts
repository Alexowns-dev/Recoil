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
 * The browser storage of light bakes, painted surfaces and map pictures (IndexedDB). Used by
 * `storeWorker.ts` (off the main thread) and, where workers are missing, by `bakeStore.ts`.
 */

/** Any kept entry (bakes, painted surfaces); null when missing or storage is off. */
export async function dbLoad<T extends { saved: number }>(key: string): Promise<T | null> {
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

/** Whether an entry is kept, without reading it. */
export async function dbHas(key: string): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).count(key);
      req.onsuccess = () => resolve(req.result > 0);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function dbSave<T extends { saved: number }>(key: string, entry: T): Promise<void> {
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
