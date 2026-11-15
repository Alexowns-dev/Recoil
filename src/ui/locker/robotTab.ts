import { ROBOT_FINISHES, robotFinish, type RobotFinish } from '../../game/economy/catalog';
import { ECONOMY } from '../../game/economy/config';
import { stepGiving } from '../../game/economy/contracts';
import { stepValue } from '../../game/economy/contractProgress';
import { equippedFinish, ownsRobotFinish } from '../../game/economy/loadout';
import type { Profile } from '../../game/profile';
import { robotUnlocked } from '../../game/unlocks';
import { robotInfo, ROBOTS, type RobotId } from '../../render/robots';
import { activeStyle } from '../../render/style';
import { LOCK_ICON } from '../icons';
import { bar, bolts, finishChip, rarityClass, rarityTag } from './parts';
import type { LockerData } from './weaponsTab';

export interface RobotView {
  /** Frame and finish shown in the preview (the finish may be one the player lacks). */
  frame: RobotId;
  finish: string;
}

/** The robot frame worn: the chosen one if its level is reached. */
export function wornFrame(p: Profile): RobotId {
  return (robotUnlocked(p.robot, p) ? p.robot : 'standard') as RobotId;
}

function finishSource(f: RobotFinish, d: LockerData): string {
  if (f.source === 'contract') {
    const giver = stepGiving(f.id);
    if (!giver) return '';
    const value = stepValue(d.contracts, d.derived, giver.step);
    return `<div class="lk-source"><span>${giver.line.title} contract</span><p>${giver.step.text}</p>
      <div class="lk-progress">${bar(value / giver.step.goal)}<small>${Math.min(value, giver.step.goal)} / ${giver.step.goal}</small></div></div>`;
  }
  const today = d.shop.offers.find((o) => o.kind === 'robot' && o.finish === f.id);
  if (today) {
    return `<div class="lk-source"><span>In today's shop</span><button class="menu-button primary" data-goshop="robot:${f.id}">Buy for ${bolts(today.price)}</button></div>`;
  }
  const price = f.rarity ? ECONOMY.robotPrice[f.rarity] : 0;
  return `<div class="lk-source"><span>Comes by in the daily shop · ${bolts(price)}</span></div>`;
}

/** The Robot tab: the frame you are (from your level) and its finish (shop, contracts). */
export function robotHtml(v: RobotView, d: LockerData, p: Profile): string {
  const style = activeStyle();
  const worn = wornFrame(p);
  const wornFinish = equippedFinish(d.loadout);
  const frames = ROBOTS.map((r) => {
    const open = robotUnlocked(r.id, p);
    const cls = `lk-frame${r.id === v.frame ? ' sel' : ''}${r.id === worn ? ' on' : ''}${open ? '' : ' locked'}`;
    return `<button class="${cls}" data-frame="${r.id}"><i style="background:#${r.glow.toString(16).padStart(6, '0')}"></i>
      <b>${r.name}</b><small>${r.id === worn ? 'Worn' : open ? '' : `${LOCK_ICON} Level ${r.level}`}</small></button>`;
  }).join('');
  const finishes = ROBOT_FINISHES.map((f) => {
    const own = ownsRobotFinish(d.loadout, f);
    const cls = `lk-tile paint rar-${rarityClass(f.rarity, f.source === 'contract')}${own ? '' : ' locked'}${f.id === wornFinish.id ? ' on' : ''}${f.id === v.finish ? ' sel' : ''}`;
    return `<button class="${cls}" data-finish="${f.id}"><span class="lk-thumb paint">${finishChip(f, style.accent, robotInfo(v.frame).glow)}</span>
      <b>${f.name}</b><small>${f.id === wornFinish.id ? 'Worn' : own ? '' : LOCK_ICON}</small></button>`;
  }).join('');
  const frame = robotInfo(v.frame);
  const frameOpen = robotUnlocked(v.frame, p);
  const finish = robotFinish(v.finish) ?? wornFinish;
  const finishOwned = ownsRobotFinish(d.loadout, finish);
  const actions: string[] = [];
  if (!frameOpen)
    actions.push(
      `<span class="lk-status">${LOCK_ICON} ${frame.name} opens at level ${frame.level}</span>`,
    );
  else if (v.frame !== worn)
    actions.push(
      `<button class="menu-button primary" data-wearframe="${v.frame}">Be the ${frame.name}</button>`,
    );
  if (finishOwned && finish.id !== wornFinish.id) {
    actions.push(
      `<button class="menu-button primary" data-wearfinish="${finish.id}">Wear ${finish.name}</button>`,
    );
  } else if (!finishOwned) actions.push(finishSource(finish, d));
  if (actions.length === 0) actions.push('<span class="lk-status">Worn</span>');
  return `<div class="lk-robot">
    <nav class="lk-frames"><h4>Robot</h4>${frames}</nav>
    <section class="lk-stage">
      <div class="lk-canvas-slot"></div>
      <div class="lk-stage-info">
        <div class="lk-stage-title"><h3>${frame.name} · ${finish.name}</h3>${rarityTag(finish.rarity, finish.source === 'contract')}</div>
        <p>${frame.blurb} It shows in kill cams and clips; Battle Royale bots wear finishes too.</p>
        <div class="lk-stage-action">${actions.join('')}</div>
      </div>
    </section>
    <aside class="lk-skins"><h4>Finish</h4><div class="lk-grid">${finishes}</div></aside>
  </div>`;
}
