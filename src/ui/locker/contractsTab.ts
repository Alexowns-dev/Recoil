import { gunSkin, robotFinish } from '../../game/economy/catalog';
import {
  ALL_CONTRACTS,
  GUN_CONTRACTS,
  MODE_CONTRACTS,
  MODE_LABELS,
  type ContractLine,
} from '../../game/economy/contracts';
import { lineStage, stepValue } from '../../game/economy/contractProgress';
import type { GunStage } from './gunStage';
import { bar, bolts } from './parts';
import { thumbHtml, type LockerData } from './weaponsTab';

const CHECK =
  '<svg viewBox="0 0 24 24"><path d="M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z"/></svg>';

function lineHtml(line: ContractLine, d: LockerData, stage: GunStage): string {
  const at = lineStage(d.contracts, line);
  const n = line.steps.length;
  const last = line.steps[n - 1];
  const skin = last?.skin ? gunSkin(last.skin) : undefined;
  const finish = last?.finish ? robotFinish(last.finish) : undefined;
  const prize =
    skin && line.gun !== undefined
      ? `<div class="lk-prize">${thumbHtml(stage, skin, line.gun)}<small>${skin.name}</small></div>`
      : finish
        ? `<div class="lk-prize"><span class="lk-chip-paint" style="--paint:#${(finish.body ?? 0).toString(16).padStart(6, '0')};--glow:#${(finish.glow ?? 0).toString(16).padStart(6, '0')}"></span><small>${finish.name}</small></div>`
        : '';
  const rows = line.steps
    .map((st, i) => {
      const state = i < at ? 'done' : i === at ? 'active' : 'next';
      const value = Math.min(stepValue(d.contracts, d.derived, st), st.goal);
      const reward = [
        `+${bolts(st.bolts)}`,
        st.skin ? `skin ${gunSkin(st.skin)?.name ?? ''}` : '',
        st.finish ? `finish ${robotFinish(st.finish)?.name ?? ''}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const modes = st.modes.map((m) => `<span>${MODE_LABELS[m]}</span>`).join('');
      const progress =
        state === 'done'
          ? ''
          : `<div class="lk-progress">${bar(value / st.goal)}<small>${value} / ${st.goal}</small></div>`;
      return `<li class="${state}"><span class="lk-step-no">${state === 'done' ? CHECK : i + 1}</span>
        <div class="lk-step"><p>${st.text}</p><div class="lk-modes">${modes}</div>${progress}</div>
        <span class="lk-reward">${reward}</span></li>`;
    })
    .join('');
  return `<article class="lk-contract${at >= n ? ' complete' : ''}">
    <header><div><b>${line.title}</b><small>${at >= n ? 'Complete' : `Step ${at + 1} of ${n}`}</small></div>${prize}</header>
    <ol>${rows}</ol></article>`;
}

/** Contracts (locker milestone 2026-11-15): what to do, where, how far you are, what it pays. */
export function contractsHtml(d: LockerData, stage: GunStage): string {
  const steps = ALL_CONTRACTS.flatMap((l) => l.steps);
  const done = steps.filter((s) => d.contracts.claimed.includes(s.id)).length;
  return `<div class="lk-contracts">
    <p class="lk-lead">Steps go in order; kills count in every fight mode (Duel, Brawl, Team Deathmatch, Battle Royale, Online), never on dummies. <b>${done} / ${steps.length}</b> done.</p>
    <h4>Weapon contracts</h4>
    <div class="lk-cgrid">${GUN_CONTRACTS.map((l) => lineHtml(l, d, stage)).join('')}</div>
    <h4>Mode contracts</h4>
    <div class="lk-cgrid">${MODE_CONTRACTS.map((l) => lineHtml(l, d, stage)).join('')}</div>
  </div>`;
}
