import { stepText } from './contractsTab';
import { t } from '../../i18n/i18n';
import type { WeaponId } from '../../sim/config';
import { GUN_SKINS, fitsGun, gunSkin, type GunSkin } from '../../game/economy/catalog';
import { ECONOMY, RARITIES } from '../../game/economy/config';
import { stepGiving } from '../../game/economy/contracts';
import {
  lineStage,
  stepValue,
  type ContractState,
  type Derived,
} from '../../game/economy/contractProgress';
import { equippedSkin, GUNS, ownsGunSkin, type Loadout } from '../../game/economy/loadout';
import type { DailyShop } from '../../game/economy/shop';
import { activeStyle } from '../../render/style';
import { LOCK_ICON } from '../icons';
import { GUN_NAMES } from '../weaponHud';
import type { GunStage, ThumbSize } from './gunStage';
import { bar, bolts, rarityClass, rarityTag, skinSwatch } from './parts';

export type SkinFilter = 'all' | 'owned' | 'contract';

export interface WeaponsView {
  gun: WeaponId;
  /** The skin shown in the preview, per gun (may be one the player does not own). */
  shown: string[];
  filter: SkinFilter;
}

export interface LockerData {
  loadout: Loadout;
  shop: DailyShop;
  contracts: ContractState;
  derived: Derived;
}

const order = (s: GunSkin): number =>
  s.source === 'free' ? -2 : s.source === 'contract' ? -1 : RARITIES.indexOf(s.rarity ?? 'common');

/** The skins a gun can wear, in grid order (standard, contract, then by rarity). */
export function skinsFor(gun: WeaponId): GunSkin[] {
  return GUN_SKINS.filter((s) => fitsGun(s, gun)).sort((a, b) => order(a) - order(b));
}

/** The thumbnail element of a skin: its 3D picture, or a flat swatch until it is rendered. */
export function thumbHtml(
  stage: GunStage,
  skin: GunSkin,
  gun: WeaponId,
  size: ThumbSize = 'sm',
): string {
  const url = stage.thumb(skin, gun, size);
  const bg = url
    ? `background-image:url(${url})`
    : `background:${skinSwatch(skin, activeStyle().weapon)}`;
  return `<span class="lk-thumb${url ? ' ready' : ''}" data-thumb="${stage.thumbKey(skin, gun, size)}" style="${bg}"></span>`;
}

/** Where an unowned skin comes from, as one line (and a bar for contracts). */
function source(skin: GunSkin, gun: WeaponId, d: LockerData): string {
  if (skin.source === 'contract') {
    const giver = stepGiving(skin.id);
    if (!giver) return '';
    const value = stepValue(d.contracts, d.derived, giver.step);
    const n = giver.line.steps.length;
    const before = lineStage(d.contracts, giver.line) < n - 1;
    const wait = before
      ? `<small>${t('Pays after steps 1-{n} (see Contracts)', { n: n - 1 })}</small>`
      : '';
    return `<div class="lk-source"><span>${t('{line} contract, last step', { line: t(giver.line.title) })}</span>
      <p>${stepText(giver.step)}</p><div class="lk-progress">${bar(value / giver.step.goal)}<small>${Math.min(value, giver.step.goal)} / ${giver.step.goal}</small></div>${wait}</div>`;
  }
  const offers = [d.shop.featured, ...d.shop.offers];
  const here = offers.find((o) => o.kind === 'gun' && o.skin === skin.id && o.gun === gun);
  if (here) {
    return `<div class="lk-source"><span>${t("In today's shop")}</span><button class="menu-button primary" data-goshop="${skin.id}@${gun}">${t('Buy')} · ${bolts(here.price)}</button></div>`;
  }
  const other = offers.find((o) => o.kind === 'gun' && o.skin === skin.id);
  if (other && other.kind === 'gun') {
    return `<div class="lk-source"><span>${t('Today in the shop for the {gun}', { gun: t(GUN_NAMES[other.gun] ?? '') })}</span></div>`;
  }
  const price = skin.rarity ? ECONOMY.gunPrice[skin.rarity] : 0;
  const luck =
    skin.rarity === 'legendary' ? t('Legendaries show up only as the featured offer.') : '';
  return `<div class="lk-source"><span>${t('Comes by in the daily shop')} · ${bolts(price)}</span><small>${luck}</small></div>`;
}

export function weaponsHtml(v: WeaponsView, d: LockerData, stage: GunStage): string {
  const gun = v.gun;
  const l = d.loadout;
  const equipped = equippedSkin(l, gun);
  const shown = gunSkin(v.shown[gun] ?? '') ?? equipped;
  const owned = ownsGunSkin(l, shown, gun);
  const guns = GUNS.map((g) => {
    const s = equippedSkin(l, g);
    return `<button class="lk-gun${g === gun ? ' active' : ''}" data-gun="${g}">
      ${thumbHtml(stage, s, g)}<b>${t(GUN_NAMES[g] ?? '')}</b><small>${t(s.name)}</small></button>`;
  }).join('');
  const all = skinsFor(gun);
  const list = all.filter((s) =>
    v.filter === 'owned'
      ? ownsGunSkin(l, s, gun)
      : v.filter === 'contract'
        ? s.source === 'contract'
        : true,
  );
  const tiles = list
    .map((s) => {
      const own = ownsGunSkin(l, s, gun);
      const on = s.id === equipped.id;
      const cls = `lk-tile rar-${rarityClass(s.rarity, s.source === 'contract')}${own ? '' : ' locked'}${on ? ' on' : ''}${s.id === shown.id ? ' sel' : ''}`;
      const note = on
        ? t('Equipped')
        : own
          ? ''
          : s.source === 'contract'
            ? `${LOCK_ICON} ${t('Contract')}`
            : LOCK_ICON;
      return `<button class="${cls}" data-skin="${s.id}" title="${t(s.name)}">${thumbHtml(stage, s, gun)}<b>${t(s.name)}</b><small>${note}</small></button>`;
    })
    .join('');
  const ownedCount = all.filter((s) => ownsGunSkin(l, s, gun)).length;
  const action = owned
    ? shown.id === equipped.id
      ? `<span class="lk-status">${t('Equipped on the {gun}', { gun: t(GUN_NAMES[gun] ?? '') })}</span>`
      : `<button class="menu-button primary" data-equip="${shown.id}">${t('Equip on the {gun}', { gun: t(GUN_NAMES[gun] ?? '') })}</button>`
    : source(shown, gun, d);
  const chip = (f: SkinFilter, label: string): string =>
    `<button class="lk-filter${v.filter === f ? ' active' : ''}" data-filter="${f}">${label}</button>`;
  return `<div class="lk-weapons">
    <nav class="lk-guns">${guns}</nav>
    <section class="lk-stage">
      <div class="lk-canvas-slot"></div>
      <div class="lk-stage-info">
        <div class="lk-stage-title"><h3>${t(shown.name)}</h3>${rarityTag(shown.rarity, shown.source === 'contract')}</div>
        <p>${t(shown.blurb)}</p>
        <div class="lk-stage-action">${action}</div>
      </div>
    </section>
    <aside class="lk-skins">
      <div class="lk-filters">${chip('all', t('All'))}${chip('owned', `${t('Owned')} ${ownedCount}/${all.length}`)}${chip('contract', t('Contract'))}</div>
      <div class="lk-grid">${tiles || `<p class="lk-empty">${t('Nothing here yet.')}</p>`}</div>
    </aside>
  </div>`;
}
