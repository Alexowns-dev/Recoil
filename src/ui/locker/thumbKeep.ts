import { loadEntry, saveEntry } from '../../render/bakeStore';

/** One browser-storage entry holds every kept picture (the store keeps few entries). */
const KEY = 'locker-thumbs';
/** Pictures kept (the oldest go): about 15 KB each. */
const MAX = 400;
/** ms after the last new picture before the set is written. */
const SAVE_AFTER = 3000;

interface Entry {
  saved: number;
  build: string;
  pics: [string, Blob][];
}

/**
 * The locker's skin pictures, kept across page loads (stutter fix 2026-11-17). Every picture
 * of a skin pattern not yet compiled needs its shader program, and Firefox builds programs on
 * the main thread: opening the locker after a reload compiled about 30 of them, 80-350 ms
 * each (5 s of stutter). The pictures are the same files the locker rendered before, kept per
 * build (any code change starts afresh) and per look of the menu (arena, quality, size).
 */
export class ThumbKeep {
  private readonly pics = new Map<string, Blob>();
  private timer = 0;
  readonly loaded: Promise<void>;

  /** `build` names the game build; empty keeps nothing (dev server, tests). */
  constructor(private readonly build: string) {
    this.loaded = build
      ? loadEntry<Entry>(KEY)
          .then((e) => {
            if (e?.build !== build || !Array.isArray(e.pics)) return;
            for (const [k, b] of e.pics) if (!this.pics.has(k)) this.pics.set(k, b);
          })
          .catch(() => undefined)
      : Promise.resolve();
  }

  get(key: string): Blob | undefined {
    return this.pics.get(key);
  }

  put(key: string, blob: Blob): void {
    if (!this.build) return;
    this.pics.delete(key);
    this.pics.set(key, blob);
    while (this.pics.size > MAX) {
      const first = this.pics.keys().next().value as string;
      this.pics.delete(first);
    }
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      void saveEntry<Entry>(KEY, {
        saved: Date.now(),
        build: this.build,
        pics: [...this.pics],
      }).catch(() => undefined);
    }, SAVE_AFTER);
  }
}

/** The running build: the bundle's own hashed file name (empty on the dev server). */
export function buildName(): string {
  if (import.meta.env.DEV) return '';
  try {
    return new URL(import.meta.url).pathname;
  } catch {
    return '';
  }
}
