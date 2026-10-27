import type { MovementConfig } from '../sim/config';

const STORAGE_KEY = 'kickflip.presets.v1';

export type PresetMap = Record<string, MovementConfig>;

/** Named tuning presets in localStorage. Storage may be unavailable; then presets live only in memory. */
export class PresetStore {
  private presets: PresetMap = {};

  constructor() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) this.presets = JSON.parse(raw) as PresetMap;
    } catch {
      this.presets = {};
    }
  }

  names(): string[] {
    return Object.keys(this.presets).sort();
  }

  get(name: string): MovementConfig | undefined {
    return this.presets[name];
  }

  save(name: string, movement: MovementConfig): void {
    this.presets[name] = { ...movement };
    this.persist();
  }

  remove(name: string): void {
    this.presets = Object.fromEntries(Object.entries(this.presets).filter(([n]) => n !== name));
    this.persist();
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.presets));
    } catch {
      // Private mode or blocked storage: keep the in-memory copy.
    }
  }
}
