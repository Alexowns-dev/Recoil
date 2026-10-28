import type { GameConfig } from '../sim/config';
import type { TunableConfig } from './configIO';

const STORAGE_KEY = 'kickflip.presets.v1';

type PresetMap = Record<string, TunableConfig>;

/** Presets saved before M3 held only the movement values at the top level. */
function normalize(entry: unknown): TunableConfig {
  if (typeof entry === 'object' && entry !== null && 'movement' in entry) {
    return entry as TunableConfig;
  }
  return { movement: (entry ?? {}) as TunableConfig['movement'] };
}

/** Named tuning presets in localStorage. Storage may be unavailable; then presets live only in memory. */
export class PresetStore {
  private presets: PresetMap = {};

  constructor() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        for (const [name, entry] of Object.entries(parsed)) this.presets[name] = normalize(entry);
      }
    } catch {
      this.presets = {};
    }
  }

  names(): string[] {
    return Object.keys(this.presets).sort();
  }

  get(name: string): TunableConfig | undefined {
    return this.presets[name];
  }

  save(name: string, config: GameConfig): void {
    this.presets[name] = { movement: { ...config.movement }, weapon: { ...config.weapon } };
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
