import { t } from '../i18n/i18n';
import './royaleTips.css';
import type { RulesConfig } from '../sim/config';
import { keyLabel, type Action, type Bindings } from '../input/bindings';
import { loadSettings, saveSettings } from '../game/settings';
import { SUPPLY_ICONS } from './supplyIcons';

/** One line of the tips: its keys (already readable), a title and one short sentence. */
export interface Tip {
  keys: string[];
  title: string;
  text: string;
  /** A small picture (inline SVG) instead of keys, e.g. the zone. */
  icon?: string;
  tone?: 'heal' | 'shield';
  /** Between the keys: "/" for either key (the default), " " for a row of keys. */
  sep?: string;
}

const ZONE_ICON =
  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#c98cff" stroke-width="2" stroke-dasharray="3 2.4"/><circle cx="12" cy="12" r="3.2" fill="#c98cff"/></svg>';
const GLIDE_ICON =
  '<svg viewBox="0 0 24 24"><path d="M2 10.5 12 6l10 4.5-10 2.2z" fill="#f4e6cf"/><path d="M12 12.7v6.8" stroke="#f4e6cf" stroke-width="1.6"/><path d="M9 21h6" stroke="#f4e6cf" stroke-width="1.6"/></svg>';

/** The bound keys of `action` as labels (both when two are bound). */
function keysOf(b: Bindings, action: Action): string[] {
  return b[action].map(keyLabel);
}

/** The first bound key of each action, in order (an action without a key is left out). */
function firstKeys(b: Bindings, actions: readonly Action[]): string[] {
  const out: string[] = [];
  for (const a of actions) if (b[a][0]) out.push(keyLabel(b[a][0]));
  return out;
}

/** " X picks for you." for a quick key, empty when it has no key. */
function quick(b: Bindings, action: 'heal' | 'shieldUp'): string {
  const keys = keysOf(b, action);
  return keys.length > 0 ? ` ${t('{keys} picks for you.', { keys: keys.join(' / ') })}` : '';
}

/**
 * The Battle Royale tips (HUD milestone): the keys that matter in this mode only, read from
 * the player's own bindings, with the numbers from the rules. Short enough to read while
 * the island loads.
 */
export function royaleTips(b: Bindings, rules: RulesConfig): Tip[] {
  const crouch = keyLabel(b.crouch[0] ?? 'KeyC');
  const guns = (['weapon1', 'weapon2', 'weapon3'] as const).map((a) => keyLabel(b[a][0] ?? ''));
  return [
    {
      keys: [],
      icon: GLIDE_ICON,
      title: t('Drop in'),
      text: t('Walk off the sky island, steer while you glide, hold {key} to dive.', {
        key: crouch,
      }),
    },
    {
      keys: keysOf(b, 'use'),
      title: t('Loot'),
      text: t('Walk over guns to take them. Swap your gun or open a chest.'),
    },
    {
      keys: firstKeys(b, ['bandage', 'medkit']),
      sep: ' ',
      icon: SUPPLY_ICONS[1],
      tone: 'heal',
      title: t('Heal'),
      text: `${t('Bandage +{a} (up to {b}), medkit +{c}.', { a: rules.royaleBandage, b: rules.royaleBandageCap, c: rules.royaleMedkit })}${quick(b, 'heal')}`,
    },
    {
      keys: firstKeys(b, ['shieldCell', 'battery']),
      sep: ' ',
      icon: SUPPLY_ICONS[2],
      tone: 'shield',
      title: t('Shield'),
      text: `${t('Cell +{a}, battery +{b}, up to {c}.', { a: rules.royaleShieldCell, b: rules.royaleBattery, c: rules.royaleMaxShield })}${quick(b, 'shieldUp')}`,
    },
    {
      keys: guns,
      sep: ' ',
      title: t('Guns'),
      text: t('Three slots. Blue and gold guns hit harder and hold more.'),
    },
    {
      keys: keysOf(b, 'map'),
      title: t('Map'),
      text: t('The island, the zone and the supply drops.'),
    },
    {
      keys: [],
      icon: ZONE_ICON,
      title: t('Zone'),
      text: t('It shrinks and hurts outside. One life: be the last one standing.'),
    },
  ];
}

/** The tips are wanted (settings; on when the browser keeps no storage). */
export function tipsWanted(): boolean {
  return loadSettings().royaleTips;
}

/** "Don't show again" (and back on from the settings menu). */
export function setTipsWanted(on: boolean): void {
  saveSettings({ ...loadSettings(), royaleTips: on });
}

/** The tips card as HTML, with the "Don't show again" box. */
export function tipsHtml(tips: readonly Tip[]): string {
  const rows = tips
    .map((t) => {
      const keys = t.keys
        .filter((k) => k !== '')
        .map((k) => `<kbd>${k}</kbd>`)
        .join(t.sep === ' ' ? '' : '<i>/</i>');
      return `<li class="${t.tone ?? ''}"><span class="rt-keys">${keys || `<span class="rt-pic">${t.icon ?? ''}</span>`}</span><b>${t.title}</b><span class="rt-text">${t.text}</span></li>`;
    })
    .join('');
  return `<div class="royale-tips"><div class="rt-head">${t('How to play')}</div><ul>${rows}</ul><label class="rt-off"><input type="checkbox" data-tips-off> ${t("Don't show again")}</label></div>`;
}

let listening = false;

/** Shows the tips card on the loading screen. */
export function showTips(parent: Element, tips: readonly Tip[]): void {
  parent.classList.add('with-tips');
  parent.insertAdjacentHTML('beforeend', tipsHtml(tips));
  watchTipsBox();
}

/** The "Don't show again" box saves at once, on any copy of the card. */
export function watchTipsBox(): void {
  if (listening) return;
  listening = true;
  // One listener for every copy of the card (loading screen, then the start card).
  document.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement | null;
    if (!box?.matches?.('[data-tips-off]')) return;
    setTipsWanted(!box.checked);
    document.querySelectorAll<HTMLInputElement>('[data-tips-off]').forEach((b) => {
      b.checked = box.checked;
    });
  });
}
