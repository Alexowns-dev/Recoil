import type { EntityState } from '../../sim/types';
import type { WeaponId } from '../../sim/config';
import type { FinishLook } from '../../render/robotFinish';
import { ROBOT_FINISHES } from './catalog';
import type { ModeTag } from './contracts';
import { rewardEvents, type KillInfo } from './rewards';
import { showRewardToast } from '../../ui/xpLine';
import { BOLT_ICON } from '../../ui/icons';
import { t } from '../../i18n/i18n';

/** The contract mode tag of a running game (null: playground and other practice). */
export function rewardTag(
  modes: {
    royale?: unknown;
    tdm?: unknown;
    brawl?: unknown;
    duel: unknown;
    trial: unknown;
    aim: unknown;
  },
  online: string | null,
): ModeTag | null {
  if (online) return 'online';
  if (modes.royale) return 'royale';
  if (modes.tdm) return 'tdm';
  if (modes.brawl) return 'brawl';
  if (modes.duel) return 'duel';
  if (modes.trial) return 'trial';
  if (modes.aim) return 'aim';
  return null;
}

/**
 * In-match toasts: each finished contract step, and (Battle Royale only, whose end card
 * has no XP line) the Bolts of the match.
 */
export function rewardToasts(hud: HTMLElement, royale: boolean): void {
  rewardEvents.onStep = (c) => {
    const reward = c.step.skin
      ? ` · ${t('skin unlocked')}`
      : c.step.finish
        ? ` · ${t('finish unlocked')}`
        : '';
    showRewardToast(
      hud,
      `<small>${t('Contract {line} {a}/{b}', { line: t(c.line.title), a: c.index, b: c.line.steps.length })}</small><b>${t(c.step.text, { n: c.step.goal })}</b><span>${BOLT_ICON} +${c.step.bolts}${reward}</span>`,
    );
  };
  rewardEvents.onMatch = royale
    ? (bolts) => {
        if (bolts > 0) showRewardToast(hud, `<b>${BOLT_ICON} +${bolts} Bolts</b>`);
      }
    : null;
}

/** Battle Royale bots each wear a finish from the catalog (a new pick every match). */
export function dressBots(
  view: { setFinish(index: number, look: FinishLook): void },
  firstBot: number,
  count: number,
): void {
  const paints = ROBOT_FINISHES.filter((f) => f.body !== null);
  for (let i = firstBot; i < count; i++) {
    view.setFinish(i, paints[Math.floor(Math.random() * paints.length)] as FinishLook);
  }
}

/** What a kill was like, read from the world at the kill (render side, no sim change). */
export function killInfo(killer: EntityState, victim: EntityState, head: boolean): KillInfo {
  const dx = victim.pos.x - killer.pos.x;
  const dz = victim.pos.z - killer.pos.z;
  const distance = Math.hypot(dx, dz, victim.pos.y - killer.pos.y);
  // The victim faces along (-sin yaw, -cos yaw); the killer is behind when the way to the
  // killer points away from that (more than about 105 degrees off).
  const fx = -Math.sin(victim.yaw);
  const fz = -Math.cos(victim.yaw);
  const len = Math.hypot(dx, dz) || 1;
  const behind = (fx * -dx + fz * -dz) / len < -0.25;
  return {
    gun: killer.weapon as WeaponId,
    head,
    distance,
    air: !killer.onGround,
    behind,
  };
}
