import type { ClipTrack } from './clipTape';

/** What the clips menu shows; small, so the list opens without touching the recordings. */
export interface ClipMeta {
  id: string;
  /** ms since 1970. */
  createdAt: number;
  levelId: string;
  /** The game's URL query when it was recorded (mode, bot), to rebuild the same scene. */
  query: string;
  mapName: string;
  modeName: string;
  seconds: number;
  /** A small JPEG of the moment K was pressed (data URL). */
  thumb: string;
  /** Pinned clips are never dropped to make room. */
  pinned: boolean;
}

const DB = 'recoil-clips';
const META = 'meta';
const DATA = 'data';
/** Clips kept; the oldest unpinned one goes when a new one comes. */
export const MAX_CLIPS = 20;

let opening: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (!opening) {
    opening = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore(META, { keyPath: 'id' });
          req.result.createObjectStore(DATA);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return opening;
}

function request<T>(req: IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

/** Saved clips, newest first (an empty list without browser storage). */
export async function listClips(): Promise<ClipMeta[]> {
  const db = await open();
  if (!db) return [];
  const all = await request(
    db.transaction(META).objectStore(META).getAll() as IDBRequest<ClipMeta[]>,
  );
  return (all ?? []).sort((a, b) => b.createdAt - a.createdAt);
}

export async function loadClip(id: string): Promise<{ meta: ClipMeta; track: ClipTrack } | null> {
  const db = await open();
  if (!db) return null;
  const tx = db.transaction([META, DATA]);
  const [meta, track] = await Promise.all([
    request(tx.objectStore(META).get(id) as IDBRequest<ClipMeta | undefined>),
    request(tx.objectStore(DATA).get(id) as IDBRequest<ClipTrack | undefined>),
  ]);
  return meta && track ? { meta, track } : null;
}

/** Keeps a clip; drops the oldest unpinned ones beyond `MAX_CLIPS`. False: not saved. */
export async function saveClip(meta: ClipMeta, track: ClipTrack): Promise<boolean> {
  const db = await open();
  if (!db) return false;
  const all = await listClips();
  // Newest first: what is beyond the room left for unpinned clips are the oldest.
  const room = Math.max(0, MAX_CLIPS - 1 - all.filter((c) => c.pinned).length);
  const drop = all.filter((c) => !c.pinned).slice(room);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([META, DATA], 'readwrite');
      tx.objectStore(META).put(meta);
      tx.objectStore(DATA).put(track, meta.id);
      for (const old of drop) {
        tx.objectStore(META).delete(old.id);
        tx.objectStore(DATA).delete(old.id);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deleteClip(id: string): Promise<void> {
  const db = await open();
  if (!db) return;
  const tx = db.transaction([META, DATA], 'readwrite');
  tx.objectStore(META).delete(id);
  tx.objectStore(DATA).delete(id);
}

export async function pinClip(id: string, pinned: boolean): Promise<void> {
  const db = await open();
  if (!db) return;
  const store = db.transaction(META, 'readwrite').objectStore(META);
  const meta = await request(store.get(id) as IDBRequest<ClipMeta | undefined>);
  if (meta) store.put({ ...meta, pinned });
}
