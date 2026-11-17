import { dbHas, dbLoad, dbSave } from './bakeDb';

/** A call from `bakeStore.ts`. */
export interface StoreRequest {
  id: number;
  op: 'load' | 'save' | 'has';
  key: string;
  entry?: { saved: number };
}

/** The buffers of every typed array in `value` (one level deep, as the entries are). */
function buffersOf(value: unknown): ArrayBuffer[] {
  const found = new Set<ArrayBuffer>();
  const take = (v: unknown): void => {
    if (ArrayBuffer.isView(v) && v.buffer instanceof ArrayBuffer) found.add(v.buffer);
  };
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) {
      take(v);
      if (Array.isArray(v))
        for (const item of v)
          if (item && typeof item === 'object') Object.values(item).forEach(take);
    }
  }
  return [...found];
}

/**
 * Reads and writes the browser storage off the main thread (load freeze, 2026-11-16: reading
 * a kept bake held the menu 45-50 ms, 170 ms on a 4x slower CPU; writing one 57 ms). What is
 * read comes back with its buffers moved, not copied.
 */
self.onmessage = async (e: MessageEvent<StoreRequest>) => {
  const { id, op, key, entry } = e.data;
  const post = (self as unknown as Worker).postMessage.bind(self);
  if (op === 'load') {
    const value = await dbLoad<{ saved: number }>(key);
    post({ id, value }, buffersOf(value));
  } else if (op === 'has') {
    post({ id, value: await dbHas(key) });
  } else {
    if (entry) await dbSave(key, entry);
    post({ id, value: null });
  }
};
