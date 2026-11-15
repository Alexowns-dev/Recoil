import { num, t } from '../../i18n/i18n';
import type { GunSkin, RobotFinish } from '../../game/economy/catalog';
import type { Rarity } from '../../game/economy/config';
import { BOLT_ICON } from '../icons';

export const RARITY_NAMES: Record<Rarity, string> = {
  common: 'Common',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
};

export function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`;
}

/** Bolts with the nut icon, thousands grouped. */
export function bolts(n: number): string {
  return `<span class="lk-bolts">${BOLT_ICON}${num(n)}</span>`;
}

export function rarityTag(r: Rarity | null, contract = false): string {
  if (contract) return `<em class="lk-tag contract">${t('Contract')}</em>`;
  if (!r) return `<em class="lk-tag free">${t('Standard')}</em>`;
  return `<em class="lk-tag ${r}">${t(RARITY_NAMES[r])}</em>`;
}

export function rarityClass(r: Rarity | null, contract = false): string {
  return contract ? 'contract' : (r ?? 'free');
}

/** A flat stand-in picture of a skin (until its 3D picture is rendered). */
export function skinSwatch(
  skin: GunSkin,
  fallback: { light: number; dark: number; metal: number; core: number },
): string {
  const c = skin.colors ?? fallback;
  return `linear-gradient(135deg, ${hex(c.light)} 0 46%, ${hex(c.dark)} 46% 70%, ${hex(c.metal)} 70% 88%, ${hex(c.core)} 88%)`;
}

/** A robot finish as a round paint chip with its glow. */
export function finishChip(f: RobotFinish, figure: string, glow: number): string {
  const body = f.body !== null ? hex(f.body) : figure;
  const g = hex(f.glow ?? glow);
  return `<span class="lk-chip-paint" style="--paint:${body};--glow:${g}"></span>`;
}

/** A progress bar (0..1). */
export function bar(fraction: number): string {
  const f = Math.max(0, Math.min(1, fraction));
  return `<span class="lk-bar"><i style="transform:scaleX(${f})"></i></span>`;
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}
