import type { GameConfig, MovementConfig, WeaponConfig } from '../sim/config';

/** Version 1 held only `movement`; version 2 adds `weapon`. Both import. */
export const CONFIG_FORMAT_VERSION = 2;

export interface ConfigFile {
  format: 'kickflip-config';
  version: number;
  movement: MovementConfig;
  weapon: WeaponConfig;
}

/** The tunable parts of the config (body sizes are fixed). */
export interface TunableConfig {
  movement: Partial<MovementConfig>;
  weapon?: Partial<WeaponConfig> | undefined;
}

export function serializeConfig(config: GameConfig): string {
  const file: ConfigFile = {
    format: 'kickflip-config',
    version: CONFIG_FORMAT_VERSION,
    movement: { ...config.movement },
    weapon: { ...config.weapon },
  };
  return JSON.stringify(file, null, 2);
}

/**
 * Copies valid values from `source` into the config section `target`. Unknown keys and
 * values of the wrong type are skipped and reported; missing keys keep their value.
 */
function applySection(section: string, target: object, source: unknown): string[] {
  const problems: string[] = [];
  if (typeof source !== 'object' || source === null) return [`${section}: not an object`];
  const writable = target as Record<string, unknown>;
  for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
    // Own keys only: inherited ones like "__proto__" must never be assignable.
    if (!Object.hasOwn(target, key)) {
      problems.push(`${section}: unknown key "${key}"`);
      continue;
    }
    const expected = typeof writable[key];
    const ok =
      expected === 'number'
        ? typeof value === 'number' && Number.isFinite(value)
        : typeof value === expected;
    if (!ok) {
      problems.push(`${section}: "${key}" must be a ${expected}`);
      continue;
    }
    writable[key] = value;
  }
  return problems;
}

/** Applies movement and (if present) weapon values. Returns problems; empty means success. */
export function applyTunable(target: GameConfig, source: TunableConfig): string[] {
  const problems = applySection('movement', target.movement, source.movement);
  if (source.weapon !== undefined) {
    problems.push(...applySection('weapon', target.weapon, source.weapon));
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
  return applyTunable(target, { movement: file.movement ?? {}, weapon: file.weapon });
}
