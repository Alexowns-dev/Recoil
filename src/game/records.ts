import { defaultConfig, type GameConfig } from '../sim/config';
import type { CourseDef, LevelDef } from '../sim/types';

export type Medal = 'gold' | 'silver' | 'bronze';

/** Best run of a level version: time, splits and the ghost positions. */
export interface RunRecord {
  ticks: number;
  splits: number[];
  ghost: Float32Array;
}

interface StoredRecord {
  ticks: number;
  splits: number[];
  /** Float32 positions, base64. */
  ghost: string;
}

/**
 * Bumped when the movement changes so much that old times are not comparable (v2: walking
 * and sprinting, M10; v3: pace pass after M12; v5: grounded movement, M15; v6: air control,
 * soft landings and the Neon slide, v3 M29). Old records stay
 * in storage but are no longer shown.
 */
const PHYSICS_VERSION = 6;

export function recordKey(level: LevelDef): string {
  return `kickflip.record.v1.${level.id}.${level.version}.p${PHYSICS_VERSION}`;
}

export function encodeGhost(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i] as number);
  return btoa(binary);
}

export function decodeGhost(text: string): Float32Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Float32Array(bytes.buffer, 0, Math.floor(bytes.length / 4));
}

export function serializeRecord(r: RunRecord): string {
  const stored: StoredRecord = { ticks: r.ticks, splits: r.splits, ghost: encodeGhost(r.ghost) };
  return JSON.stringify(stored);
}

/** Returns null for anything that is not a valid stored record. */
export function parseRecord(json: string | null): RunRecord | null {
  if (!json) return null;
  try {
    const s = JSON.parse(json) as Partial<StoredRecord>;
    if (typeof s.ticks !== 'number' || !Array.isArray(s.splits) || typeof s.ghost !== 'string') {
      return null;
    }
    return { ticks: s.ticks, splits: s.splits, ghost: decodeGhost(s.ghost) };
  } catch {
    return null;
  }
}

/**
 * True if every tunable value equals the default (only such runs set records). Auto-hop
 * is a player setting, not tuning, so runs with and without it both count.
 */
export function isDefaultConfig(config: GameConfig): boolean {
  const movement = { ...config.movement, autoHop: defaultConfig.movement.autoHop };
  return (
    JSON.stringify(movement) === JSON.stringify(defaultConfig.movement) &&
    JSON.stringify(config.weapon) === JSON.stringify(defaultConfig.weapon) &&
    JSON.stringify(config.guns) === JSON.stringify(defaultConfig.guns) &&
    JSON.stringify(config.rules) === JSON.stringify(defaultConfig.rules) &&
    JSON.stringify(config.body) === JSON.stringify(defaultConfig.body)
  );
}

export function medalFor(seconds: number, medals: CourseDef['medals']): Medal | null {
  if (seconds <= medals.gold) return 'gold';
  if (seconds <= medals.silver) return 'silver';
  if (seconds <= medals.bronze) return 'bronze';
  return null;
}

/** Best runs in localStorage. Storage may be blocked; then records live for the session only. */
export class RecordStore {
  private readonly memory = new Map<string, RunRecord>();

  load(level: LevelDef): RunRecord | null {
    const key = recordKey(level);
    try {
      const stored = parseRecord(localStorage.getItem(key));
      if (stored) return stored;
    } catch {
      // Storage unavailable: fall back to memory.
    }
    return this.memory.get(key) ?? null;
  }

  save(level: LevelDef, record: RunRecord): void {
    const key = recordKey(level);
    this.memory.set(key, record);
    try {
      localStorage.setItem(key, serializeRecord(record));
    } catch {
      // Keep the in-memory copy.
    }
  }

  clear(level: LevelDef): void {
    const key = recordKey(level);
    this.memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      // Nothing stored.
    }
  }
}
