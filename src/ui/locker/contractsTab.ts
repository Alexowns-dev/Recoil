import { gunSkin, robotFinish } from '../../game/economy/catalog';
import {
  ALL_CONTRACTS,
  GUN_CONTRACTS,
  MODE_CONTRACTS,
  MODE_LABELS,
  type ContractLine,
  type ContractStep,
} from '../../game/economy/contracts';
import { lineStage, stepValue } from '../../game/economy/contractProgress';
import { t } from '../../i18n/i18n';
import type { GunStage } from './gunStage';
import { bar, bolts, finishChip } from './parts';
import { thumbHtml, type LockerData } from './weaponsTab';
import { activeStyle } from '../../render/style';

const CHECK =
  '<svg viewBox="0 0 24 24"><path d="M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z"/></svg>';

/** A step as one clear sentence (the goal in it). */
export function stepText(st: ContractStep): string {
  return t(st.text, { n: st.goal });
}

/** Where a step counts, as a short line ("Any fight mode", "Battle Royale"). */
export function stepWhere(st: ContractStep): string {
  return st.modes.map((m) => t(MODE_LABELS[m])).join(' · ');
}

interface LineState {
  line: ContractLine;
  stage: number;
  /** The current step, or null when the line is done. */
  step: ContractStep | null;
  value: number;
}

function lineState(line: ContractLine, d: LockerData): LineState {
  const stage = lineStage(d.contracts, line);
  const step = line.steps[stage] ?? null;
  const value = step ? Math.min(stepValue(d.contracts, d.derived, step), step.goal) : 0;
  return { line, stage, step, value };
}

/** The line shown first: the one closest to its next payout, else the first. */
export function defaultLine(d: LockerData): string {
  const open = ALL_CONTRACTS.map((l) => lineState(l, d)).filter((s) => s.step && s.value > 0);
  open.sort((a, b) => b.value / (b.step?.goal ?? 1) - a.value / (a.step?.goal ?? 1));
  return open[0]?.line.id ?? (ALL_CONTRACTS[0] as ContractLine).id;
}

function rewardText(st: ContractStep): string {
  const extra = st.skin
    ? t('skin {name}', { name: t(gunSkin(st.skin)?.name ?? '') })
    : st.finish
      ? t('finish {name}', { name: t(robotFinish(st.finish)?.name ?? '') })
      : '';
  return `${bolts(st.bolts)}${extra ? `<span>+ ${extra}</span>` : ''}`;
}

function row(s: LineState, sel: string): string {
  const n = s.line.steps.length;
  const done = !s.step;
  const status = done
    ? t('Complete')
    : `${t('Step {a}/{b}', { a: s.stage + 1, b: n })} · ${s.value}/${s.step?.goal ?? 0}`;
  const frac = s.step ? s.value / s.step.goal : 1;
  return `<button class="lk-crow${s.line.id === sel ? ' sel' : ''}${done ? ' done' : ''}" data-line="${s.line.id}">
    <b>${t(s.line.title)}</b>${done ? `<i class="lk-ccheck">${CHECK}</i>` : ''}
    <small>${status}</small>${done ? '' : bar(frac)}</button>`;
}

function prize(line: ContractLine, stage: GunStage): string {
  const last = line.steps[line.steps.length - 1];
  const skin = last?.skin ? gunSkin(last.skin) : undefined;
  const finish = last?.finish ? robotFinish(last.finish) : undefined;
  const style = activeStyle();
  if (skin && line.gun !== undefined) {
    return `<div class="lk-prize">${thumbHtml(stage, skin, line.gun)}<small>${t('Prize')}: ${t(skin.name)}</small></div>`;
  }
  if (finish) {
    return `<div class="lk-prize paint">${finishChip(finish, style.accent, style.figureGlow)}<small>${t('Prize')}: ${t(finish.name)}</small></div>`;
  }
  return '';
}

/**
 * Contracts (rebuilt 2026-11-15 after the user found the card wall hard to read): a list of
 * every line on the left, one line on the right with the step to do now in large, the rest
 * as a short timeline.
 */
export function contractsHtml(d: LockerData, stage: GunStage, selected: string): string {
  const states = ALL_CONTRACTS.map((l) => lineState(l, d));
  const sel = states.find((s) => s.line.id === selected) ?? (states[0] as LineState);
  const near = states
    .filter((s) => s.step && s.value > 0)
    .sort((a, b) => b.value / (b.step?.goal ?? 1) - a.value / (a.step?.goal ?? 1))
    .slice(0, 2);
  const group = (title: string, list: LineState[]): string =>
    list.length ? `<h4>${title}</h4>${list.map((s) => row(s, sel.line.id)).join('')}` : '';
  const gunIds = GUN_CONTRACTS.map((l) => l.id);
  const modeIds = MODE_CONTRACTS.map((l) => l.id);
  const allSteps = ALL_CONTRACTS.flatMap((l) => l.steps);
  const doneCount = allSteps.filter((s) => d.contracts.claimed.includes(s.id)).length;

  const n = sel.line.steps.length;
  const now = sel.step
    ? `<article class="lk-now">
        <small>${t('Now')} · ${t('Step {a} of {b}', { a: sel.stage + 1, b: n })} · ${stepWhere(sel.step)}</small>
        <h3>${stepText(sel.step)}</h3>
        <div class="lk-now-bar">${bar(sel.value / sel.step.goal)}<b>${sel.value} / ${sel.step.goal}</b></div>
        <div class="lk-now-reward"><span>${t('Reward')}</span>${rewardText(sel.step)}</div>
      </article>`
    : `<article class="lk-now complete"><small>${t('Complete')}</small><h3>${t('Every step of this contract is done.')}</h3></article>`;
  const timeline = sel.line.steps
    .map((st, i) => {
      if (i === sel.stage) return '';
      const done = i < sel.stage;
      const value = Math.min(stepValue(d.contracts, d.derived, st), st.goal);
      return `<li class="${done ? 'done' : 'next'}"><span class="lk-step-no">${done ? CHECK : i + 1}</span>
        <p>${stepText(st)}</p><small>${done ? t('Done') : `${value} / ${st.goal}`}</small>
        <span class="lk-reward">${rewardText(st)}</span></li>`;
    })
    .join('');
  return `<div class="lk-contracts">
    <nav class="lk-clist lk-scroll">
      <p class="lk-ccount">${t('{a} of {b} steps done', { a: doneCount, b: allSteps.length })}</p>
      ${group(t('Almost done'), near)}
      ${group(
        t('Weapons'),
        states.filter((s) => gunIds.includes(s.line.id)),
      )}
      ${group(
        t('Modes'),
        states.filter((s) => modeIds.includes(s.line.id)),
      )}
    </nav>
    <section class="lk-cdetail lk-scroll">
      <header><div><span class="menu-eyebrow">${t('Contract')}</span><h2>${t(sel.line.title)}</h2></div>${prize(sel.line, stage)}</header>
      ${now}
      ${timeline ? `<h4>${t('Other steps')}</h4><ol class="lk-timeline">${timeline}</ol>` : ''}
      <p class="lk-hint">${t('Steps pay in order. Kills count in every fight mode (Duel, Brawl, Team Deathmatch, Battle Royale, Online), never on dummies.')}</p>
    </section>
  </div>`;
}
