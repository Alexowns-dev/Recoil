import type { Box, LevelDef, MoverDef, Vec3 } from './types';

/**
 * The level's moving and changing boxes (v2 M25). `solids` is what everything collides
 * with and shoots against: the static level boxes, then one box per mover, per gate and
 * per gate target, in that order. Static levels get a plain copy of their box list.
 */
export interface DynamicState {
  solids: Box[];
  moverStart: number;
  gateStart: number;
  targetStart: number;
  /** Per gate: the tick its target was hit, -1 while closed. */
  gateOpenedAt: number[];
}

function copyBox(min: Vec3, max: Vec3, material: Box['material']): Box {
  return { min: { ...min }, max: { ...max }, material };
}

/** Where a mover is at `ticks` (fractional when rendering): eased out and back. */
export function moverOffset(def: MoverDef, ticks: number, tickRate: number, out: Vec3): Vec3 {
  const u = ticks / (def.period * tickRate) + (def.phase ?? 0);
  const k = (1 - Math.cos(2 * Math.PI * u)) / 2;
  out.x = def.travel.x * k;
  out.y = def.travel.y * k;
  out.z = def.travel.z * k;
  return out;
}

export function createDynamicState(level: LevelDef, tickRate: number): DynamicState {
  const solids: Box[] = [...level.boxes];
  const moverStart = solids.length;
  for (const m of level.movers ?? []) solids.push(copyBox(m.min, m.max, 'platform'));
  const gateStart = solids.length;
  for (const g of level.gates ?? []) solids.push(copyBox(g.min, g.max, 'wall'));
  const targetStart = solids.length;
  for (const g of level.gates ?? []) solids.push(copyBox(g.target.min, g.target.max, 'wall'));
  const state: DynamicState = {
    solids,
    moverStart,
    gateStart,
    targetStart,
    gateOpenedAt: (level.gates ?? []).map(() => -1),
  };
  resetDynamicState(state, level, tickRate);
  return state;
}

const offset = { x: 0, y: 0, z: 0 };

/** Back to tick 0: movers at their start, every gate closed. */
export function resetDynamicState(state: DynamicState, level: LevelDef, tickRate: number): void {
  (level.movers ?? []).forEach((m, i) => {
    const b = state.solids[state.moverStart + i] as Box;
    moverOffset(m, 0, tickRate, offset);
    b.min.x = m.min.x + offset.x;
    b.min.y = m.min.y + offset.y;
    b.min.z = m.min.z + offset.z;
    b.max.x = m.max.x + offset.x;
    b.max.y = m.max.y + offset.y;
    b.max.z = m.max.z + offset.z;
  });
  (level.gates ?? []).forEach((g, i) => {
    const b = state.solids[state.gateStart + i] as Box;
    b.min.y = g.min.y;
    b.max.y = g.max.y;
    state.gateOpenedAt[i] = -1;
  });
}
