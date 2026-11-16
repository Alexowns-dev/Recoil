import { gunSkin, robotFinish } from '../../game/economy/catalog';
import { ECONOMY } from '../../game/economy/config';
import { offerKey, offerOwned, type Offer } from '../../game/economy/shop';
import type { Wallet } from '../../game/economy/wallet';
import { num, t } from '../../i18n/i18n';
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
  /** Offer keys not looked at yet today. */
  fresh: Set<string>;
  /** Bolts the first visit today paid (shown once). */
  visit: number;
}

export function offerName(o: Offer): string {
  if (o.kind === 'gun') return t(gunSkin(o.skin)?.name ?? o.skin);
  return t(robotFinish(o.finish)?.name ?? o.finish);
}

export function offerWhat(o: Offer): string {
  return o.kind === 'gun' ? t(GUN_NAMES[o.gun] ?? '') : t('Robot finish');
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

/** A ledger line in the player's language (stored in English, some with a name in them). */
export function ledgerText(reason: string): string {
  const contract = /^Contract: (.+) (\d+)$/.exec(reason);
  if (contract)
    return t('Contract: {line} {n}', { line: t(contract[1] ?? ''), n: contract[2] ?? '' });
  const bought = /^Bought (.+)$/.exec(reason);
  if (bought) return t('Bought {name}', { name: t(bought[1] ?? '') });
  return t(reason);
}

function picture(o: Offer, stage: GunStage): string {
  if (o.kind === 'gun') {
    const skin = gunSkin(o.skin);
    return skin ? thumbHtml(stage, skin, o.gun, 'lg') : '';
  }
  const f = robotFinish(o.finish);
  const style = activeStyle();
  return f
    ? `<span class="lk-thumb paint">${finishChip(f, style.accent, style.figureGlow)}</span>`
    : '';
}

/**
 * The daily shop (polished 2026-11-15): the chosen offer large in 3D with its rarity's glow
 * behind it, the six offers as even cards beside it, a countdown, "New today" on what the
 * player has not looked at, and the daily visit's Bolts. Fits 1280 x 720 without scrolling.
 */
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
  const cards = offers
    .map((o, i) => {
      const key = offerKey(o);
      const own = offerOwned(o);
      const cls = `lk-offer rar-${o.rarity}${key === offerKey(sel) ? ' sel' : ''}${own ? ' owned' : ''}`;
      const flag = i === 0 ? `<em class="lk-flag">${t('Featured')}</em>` : '';
      const fresh = v.fresh.has(key) && !own ? `<em class="lk-new">${t('New')}</em>` : '';
      const price = own
        ? `<span class="lk-price owned">${t('Owned')}</span>`
        : `<span class="lk-price">${bolts(o.price)}</span>`;
      return `<button class="${cls}" data-offer="${key}">${flag}${fresh}${picture(o, stage)}
        <span class="lk-offer-text"><b>${offerName(o)}</b><small>${offerWhat(o)}</small></span>${price}</button>`;
    })
    .join('');
  let action: string;
  if (owned) {
    const label =
      sel.kind === 'gun'
        ? t('Equip on the {gun}', { gun: t(GUN_NAMES[sel.gun] ?? '') })
        : t('Wear finish');
    action = `<span class="lk-status">${t('Owned')}</span><button class="menu-button" data-wear="${offerKey(sel)}">${label}</button>`;
  } else if (v.confirming) {
    action = `<button class="menu-button primary" data-buy="${offerKey(sel)}">${t('Confirm')} · ${bolts(sel.price)}</button>
      <button class="menu-button" data-cancel="1">${t('Cancel')}</button>
      <small>${t('Balance after')}: ${bolts(w.balance - sel.price)}</small>`;
  } else if (w.balance < sel.price) {
    action = `<button class="menu-button" disabled>${t('Buy')} · ${bolts(sel.price)}</button>
      <small>${t('{n} Bolts to go. Matches and contracts earn them.', { n: num(sel.price - w.balance) })}</small>`;
  } else {
    action = `<button class="menu-button primary" data-ask="${offerKey(sel)}">${t('Buy')} · ${bolts(sel.price)}</button>`;
  }
  const blurb =
    sel.kind === 'gun' ? t(gunSkin(sel.skin)?.blurb ?? '') : t('Paint and glow for your robot.');
  const recent = w.ledger
    .slice(0, 3)
    .map(
      (e) =>
        `<li><span>${escapeHtml(ledgerText(e.reason))}</span><b class="${e.amount < 0 ? 'neg' : ''}">${e.amount > 0 ? '+' : ''}${num(e.amount)}</b></li>`,
    )
    .join('');
  const visit =
    v.visit > 0
      ? `<p class="lk-visit fresh">${bolts(v.visit)} ${t('for your first visit today')}</p>`
      : `<p class="lk-visit">${t('Come back tomorrow: new offers and {n} Bolts for the first visit.', { n: ECONOMY.dailyVisit })}</p>`;
  const selFresh =
    v.fresh.has(offerKey(sel)) && !owned ? `<em class="lk-new">${t('New today')}</em>` : '';
  return `<div class="lk-shop">
    <header class="lk-shophead">
      <div><span class="menu-eyebrow">${t('Daily shop')}</span>${visit}</div>
      <div class="lk-timer"><small>${t('New offers in')}</small><b class="lk-countdown">${left}</b></div>
    </header>
    <section class="lk-stage lk-hero rar-${sel.rarity}">
      <div class="lk-canvas-slot"></div>
      <div class="lk-stage-info">
        <div class="lk-stage-title"><h3>${offerName(sel)}</h3>${rarityTag(sel.rarity)}${selFresh}</div>
        <p><b>${offerWhat(sel)}</b> · ${blurb}</p>
        <div class="lk-stage-action">${action}${v.note ? `<small class="lk-note">${v.note}</small>` : ''}</div>
      </div>
    </section>
    <aside class="lk-shop-side">
      <div class="lk-offers">${cards}</div>
      ${recent ? `<ul class="lk-ledger"><li class="lk-ledger-head"><span>${t('Recent Bolts')}</span></li>${recent}</ul>` : ''}
    </aside>
  </div>`;
}
