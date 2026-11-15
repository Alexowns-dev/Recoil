import { WeaponId } from '../../sim/config';
import {
  DEFAULT_GUN_SKIN,
  DEFAULT_ROBOT_FINISH,
  fitsGun,
  GUN_SKINS,
  gunKey,
  gunSkin,
  robotFinish,
  robotKey,
  type GunSkin,
  type RobotFinish,
} from './catalog';
import { legacyLoadout } from '../skins';
import { readStore, writeStore } from './store';

export const GUNS: readonly WeaponId[] = [
  WeaponId.pistol,
  WeaponId.sniper,
  WeaponId.smg,
  WeaponId.knife,
];

/** What the player owns and wears (locker milestone 2026-11-15). */
export interface Loadout {
  /** Ownership keys (`gunKey`, `robotKey`); free items are owned without a key. */
  owned: string[];
  /** Equipped skin id per `WeaponId`. */
  guns: string[];
  /** Equipped robot finish id. */
  robot: string;
}

const KEY = 'kickflip.locker.v1';

export function emptyLoadout(): Loadout {
  return {
    owned: [],
    guns: GUNS.map(() => DEFAULT_GUN_SKIN),
    robot: DEFAULT_ROBOT_FINISH,
  };
}

export function sanitizeLoadout(raw: unknown): Loadout {
  const l = emptyLoadout();
  if (typeof raw !== 'object' || raw === null) return l;
  const r = raw as Record<string, unknown>;
  if (Array.isArray(r.owned)) {
    l.owned = [...new Set(r.owned.filter((v): v is string => typeof v === 'string'))];
  }
  if (Array.isArray(r.guns)) {
    GUNS.forEach((g) => {
      const id = (r.guns as unknown[])[g];
      if (typeof id === 'string') l.guns[g] = id;
    });
  }
  if (typeof r.robot === 'string') l.robot = r.robot;
  return l;
}

/**
 * Before the locker milestone a skin, once unlocked, went on every gun: it stays yours on
 * every gun, and the skin you wore goes on all four.
 */
export function migrateLoadout(unlocked: readonly string[], equipped: string): Loadout {
  const l = emptyLoadout();
  for (const id of unlocked) {
    const skin = gunSkin(id);
    if (!skin || skin.source === 'free') continue;
    for (const g of GUNS) if (fitsGun(skin, g)) l.owned.push(gunKey(id, g));
  }
  if (gunSkin(equipped) && (equipped === DEFAULT_GUN_SKIN || unlocked.includes(equipped))) {
    l.guns = GUNS.map(() => equipped);
  }
  return l;
}

export function loadLoadout(): Loadout {
  const raw = readStore(KEY);
  if (raw !== null) return sanitizeLoadout(raw);
  // The old unlock rules, once: what was unlocked before stays yours.
  const old = legacyLoadout();
  const l = migrateLoadout(old.unlocked, old.equipped);
  writeStore(KEY, l);
  return l;
}

export function saveLoadout(l: Loadout): void {
  writeStore(KEY, l);
}

export function updateLoadout(change: (l: Loadout) => void): Loadout {
  const l = loadLoadout();
  change(l);
  saveLoadout(l);
  return l;
}

export function ownsGunSkin(l: Loadout, skin: GunSkin, gun: WeaponId): boolean {
  if (!fitsGun(skin, gun)) return false;
  return skin.source === 'free' || l.owned.includes(gunKey(skin.id, gun));
}

export function ownsRobotFinish(l: Loadout, finish: RobotFinish): boolean {
  return finish.source === 'free' || l.owned.includes(robotKey(finish.id));
}

export function grant(l: Loadout, key: string): void {
  if (!l.owned.includes(key)) l.owned.push(key);
}

/** The skin on a gun: the equipped one if it is owned and fits, else the default. */
export function equippedSkin(l: Loadout, gun: WeaponId): GunSkin {
  const skin = gunSkin(l.guns[gun] ?? '');
  return skin && ownsGunSkin(l, skin, gun) ? skin : (GUN_SKINS[0] as GunSkin);
}

export function equippedFinish(l: Loadout): RobotFinish {
  const f = robotFinish(l.robot);
  return f && ownsRobotFinish(l, f) ? f : (robotFinish(DEFAULT_ROBOT_FINISH) as RobotFinish);
}

/** Equips a skin on a gun if it is owned; false otherwise. */
export function equipGunSkin(l: Loadout, gun: WeaponId, id: string): boolean {
  const skin = gunSkin(id);
  if (!skin || !ownsGunSkin(l, skin, gun)) return false;
  l.guns[gun] = id;
  return true;
}

export function equipRobotFinish(l: Loadout, id: string): boolean {
  const f = robotFinish(id);
  if (!f || !ownsRobotFinish(l, f)) return false;
  l.robot = id;
  return true;
}
