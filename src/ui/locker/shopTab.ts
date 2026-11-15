import { gunSkin, robotFinish } from '../../game/economy/catalog';
import { offerKey, offerOwned, type Offer } from '../../game/economy/shop';
import type { Wallet } from '../../game/economy/wallet';
import { activeStyle } from '../../render/style';
import { GUN_NAMES } from '../weaponHud';
import type { GunStage } from './gunStage';
import { bolts, escapeHtml, finishChip, rarityTag } from './parts';
import { thumbHtml, type LockerData } from './weaponsTab';

export interface ShopView {
  /** Key of the selected offer. */
  selected: string;
  /** The Buy button was pressed once: the next press buys. */
  confirming: boolean;
  /** Last purchase result shown under the button. */
  note: string;
}

export function offerName(o: Offer): string {
  if (o.kind === 'gun') return gunSkin(o.skin)?.name ?? o.skin;
  return robotFinish(o.finish)?.name ?? o.finish;
}

export function offerWhat(o: Offer): string {
  return o.kind === 'gun' ? (GUN_NAMES[o.gun] ?? '') : 'Robot finish';
}

export function allOffers(d: LockerData): Offer[] {
  return [d.shop.featured, ...d.shop.offers];
}

/** h:mm:ss until the shop turns over. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function picture(o: Offer, stage: GunStage): string {
  if (o.kind === 'gun') {
    const skin = gunSkin(o.skin);
    return skin ? thumbHtml(stage, skin, o.gun) : '';
  }
  const f = robotFinish(o.finish);
  const style = activeStyle();
  return f
    ? `<span class="lk-thumb paint">${finishChip(f, style.accent, style.figureGlow)}</span>`
    : '';
}

export function shopHtml(
  v: ShopView,
  d: LockerData,
  w: Wallet,
  stage: GunStage,
  left: string,
): string {
  const offers = allOffers(d);
  const sel = offers.find((o) => offerKey(o) === v.selected) ?? (offers[0] as Offer);
  const owned = offerOwned(sel);
  const tiles = offers
    .map((o, i) => {
      const own = offerOwned(o);
      const cls = `lk-offer rar-${o.rarity}${i === 0 ? ' featured' : ''}${offerKey(o) === offerKey(sel) ? ' sel' : ''}${own ? ' owned' : ''}`;
      return `<button class="${cls}" data-offer="${offerKey(o)}">
        ${i === 0 ? '<em class="lk-flag">Featured</em>' : ''}${picture(o, stage)}
        <b>${offerName(o)}</b><small>${offerWhat(o)}</small>
        <span class="lk-price">${own ? 'Owned' : bolts(o.price)}</span></button>`;
    })
    .join('');
  const after = w.balance - sel.price;
  let action: string;
  if (owned) {
    action =
      sel.kind === 'gun'
        ? `<span class="lk-status">Owned</span><button class="menu-button" data-wear="${offerKey(sel)}">Equip on the ${GUN_NAMES[sel.gun]}</button>`
        : `<span class="lk-status">Owned</span><button class="menu-button" data-wear="${offerKey(sel)}">Equip finish</button>`;
  } else if (v.confirming) {
    action = `<button class="menu-button primary" data-buy="${offerKey(sel)}">Confirm: ${bolts(sel.price)}</button>
      <button class="menu-button" data-cancel="1">Cancel</button><small>Balance after: ${bolts(after)}</small>`;
  } else if (w.balance < sel.price) {
    action = `<button class="menu-button" disabled>Buy for ${bolts(sel.price)}</button><small>You need ${bolts(sel.price - w.balance)} more. Play matches and contracts to earn Bolts.</small>`;
  } else {
    action = `<button class="menu-button primary" data-ask="${offerKey(sel)}">Buy for ${bolts(sel.price)}</button>`;
  }
  const ledger = w.ledger
    .slice(0, 6)
    .map(
      (e) =>
        `<li><span>${escapeHtml(e.reason)}</span><b class="${e.amount < 0 ? 'neg' : ''}">${e.amount > 0 ? '+' : ''}${e.amount.toLocaleString('en-US')}</b></li>`,
    )
    .join('');
  const blurb =
    sel.kind === 'gun' ? (gunSkin(sel.skin)?.blurb ?? '') : 'Paint and glow for your robot.';
  return `<div class="lk-shop">
    <section class="lk-stage">
      <div class="lk-canvas-slot"></div>
      <div class="lk-stage-info">
        <div class="lk-stage-title"><h3>${offerName(sel)}</h3>${rarityTag(sel.rarity)}<span class="lk-what">${offerWhat(sel)}</span></div>
        <p>${blurb}</p>
        <div class="lk-stage-action">${action}${v.note ? `<small class="lk-note">${v.note}</small>` : ''}</div>
      </div>
    </section>
    <aside class="lk-shop-side">
      <header><h4>Daily shop</h4><small>New offers in <b class="lk-countdown">${left}</b></small></header>
      <div class="lk-offers">${tiles}</div>
      <h4>Recent Bolts</h4>
      <ul class="lk-ledger">${ledger || '<li><span>Nothing yet: finish a match.</span></li>'}</ul>
    </aside>
  </div>`;
}
