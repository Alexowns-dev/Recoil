import type { GameConfig, MovementConfig } from '../sim/config';

export const CONFIG_FORMAT_VERSION = 1;

export interface ConfigFile {
  format: 'kickflip-config';
  version: number;
  movement: MovementConfig;
}

export function serializeConfig(config: GameConfig): string {
  const file: ConfigFile = {
    format: 'kickflip-config',
    version: CONFIG_FORMAT_VERSION,
    movement: { ...config.movement },
  };
  return JSON.stringify(file, null, 2);
}

/**
 * Copies valid movement values from `source` into `target`. Unknown keys and values
 * of the wrong type are skipped and reported; missing keys keep their current value.
 */
export function applyMovement(target: MovementConfig, source: unknown): string[] {
  const problems: string[] = [];
  if (typeof source !== 'object' || source === null) return ['movement is not an object'];
  const record = source as Record<string, unknown>;
  const writable = target as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(record)) {
    // Own keys only: inherited ones like "__proto__" must never be assignable.
    if (!Object.hasOwn(target, key)) {
      problems.push(`unknown key "${key}"`);
      continue;
    }
    const expected = typeof writable[key];
    const ok =
      expected === 'number'
        ? typeof value === 'number' && Number.isFinite(value)
        : typeof value === expected;
    if (!ok) {
      problems.push(`"${key}" must be a ${expected}`);
      continue;
    }
    writable[key] = value;
  }
  return problems;
}

/** Parses an exported config file and applies it. Returns problems; empty means success. */
export function importConfig(target: GameConfig, json: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return ['not valid JSON'];
  }
  if (typeof parsed !== 'object' || parsed === null) return ['not a config file'];
  const file = parsed as Partial<ConfigFile>;
  if (file.format !== 'kickflip-config') return ['not a kickflip config file'];
  return applyMovement(target.movement, file.movement);
}
