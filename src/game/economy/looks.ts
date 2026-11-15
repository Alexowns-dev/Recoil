import type { GunLook } from '../../render/gunModels';
import { activeStyle } from '../../render/style';
import type { GunSkin } from './catalog';
import { equippedFinish, equippedSkin, GUNS, loadLoadout } from './loadout';

/** A skin's look; the default skin takes the active style's own weapon colors. */
export function lookOf(skin: GunSkin): GunLook {
  return { colors: skin.colors ?? activeStyle().weapon, pattern: skin.pattern };
}

/** The equipped look of every gun, and which of them animate on the CPU (Aurora). */
export function equippedLooks(): { looks: GunLook[]; animated: boolean[] } {
  const l = loadLoadout();
  const skins = GUNS.map((g) => equippedSkin(l, g));
  return { looks: skins.map(lookOf), animated: skins.map((s) => s.pattern === 'aurora') };
}

export { equippedFinish };
