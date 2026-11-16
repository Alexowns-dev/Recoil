import { WeaponId } from '../sim/config';
import { equippedFinish, equippedSkin, GUNS, loadLoadout } from '../game/economy/loadout';
import { lookOf } from '../game/economy/looks';
import { readStore, writeStore } from '../game/economy/store';
import { loadProfile } from '../game/profile';
import type { LobbyLook } from '../render/lobbyFigure';
import { wornFrame } from './locker/robotTab';

/** The gun last looked at in the locker (the lobby robot holds it). */
const GUN_KEY = 'kickflip.lobby.gun';

export function lobbyGun(): WeaponId {
  const g = readStore(GUN_KEY);
  return typeof g === 'number' && GUNS.includes(g as WeaponId) ? (g as WeaponId) : WeaponId.smg;
}

/**
 * Remembers each gun the player picks in the locker's weapon list (listens from outside,
 * the locker stays untouched).
 */
export function watchLockerGun(): void {
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('.locker-menu [data-gun]');
      const g = Number(el?.dataset.gun);
      if (el && GUNS.includes(g as WeaponId)) writeStore(GUN_KEY, g);
      // Capture: the locker redraws its list on the click, the button is gone after it.
    },
    true,
  );
}

/** What the lobby robot wears and holds now: worn frame, finish, the gun in its skin. */
export function lobbyLook(): LobbyLook {
  const loadout = loadLoadout();
  const gun = lobbyGun();
  const skin = equippedSkin(loadout, gun);
  return {
    robot: wornFrame(loadProfile()),
    finish: equippedFinish(loadout),
    gun,
    skin: lookOf(skin),
    animatedSkin: skin.pattern === 'aurora',
  };
}
