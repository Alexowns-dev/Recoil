import { moveAndSlide, SKIN, type BodyExtents, type MoveResult } from './collision';
import { secondsToTicks, TICK_RATE } from './config';
import { bodyExtents } from './crouch';
import { moverOffset } from './dynamicState';
import {
  SimEventKind,
  type Box,
  type EntityState,
  type GateDef,
  type MoverDef,
  type PadDef,
} from './types';
import { vec3 } from './vec';
import { emitEvent, type World } from './world';

/** s a gate takes to sink into the floor after its target was hit. */
const GATE_OPEN_TIME = 0.5;
/** m: feet this close above a mover's top ride on it. */
const RIDE_TOLERANCE = 0.02;
/** Far below the kill height of every level: where an open gate goes. */
const PARKED = -1e4;

const next = vec3();
const delta = vec3();
const scratchVel = vec3();
const extents: BodyExtents = { halfWidth: 0, height: 0 };
const moveResult: MoveResult = { hitFloor: false, hitCeiling: false, hitWall: false };

/** Standing on `b`, whose top is at `top` (the top before this tick's move). */
function rides(e: EntityState, b: Box, top: number): boolean {
  if (!e.alive || !e.onGround) return false;
  if (Math.abs(e.pos.y - (top + SKIN)) > RIDE_TOLERANCE) return false;
  return (
    e.pos.x + extents.halfWidth > b.min.x &&
    e.pos.x - extents.halfWidth < b.max.x &&
    e.pos.z + extents.halfWidth > b.min.z &&
    e.pos.z - extents.halfWidth < b.max.z
  );
}

/** An entity the mover ran into goes just outside it, on the side it overlaps least. */
function pushOut(e: EntityState, b: Box): void {
  const hw = extents.halfWidth;
  const px1 = b.max.x - (e.pos.x - hw);
  const px2 = e.pos.x + hw - b.min.x;
  const py1 = b.max.y - e.pos.y;
  const py2 = e.pos.y + extents.height - b.min.y;
  const pz1 = b.max.z - (e.pos.z - hw);
  const pz2 = e.pos.z + hw - b.min.z;
  if (px1 <= 0 || px2 <= 0 || py1 <= 0 || py2 <= 0 || pz1 <= 0 || pz2 <= 0) return;
  const m = Math.min(px1, px2, py1, py2, pz1, pz2);
  if (m === py1) e.pos.y += py1 + SKIN;
  else if (m === px1) e.pos.x += px1 + SKIN;
  else if (m === px2) e.pos.x -= px2 + SKIN;
  else if (m === pz1) e.pos.z += pz1 + SKIN;
  else if (m === pz2) e.pos.z -= pz2 + SKIN;
  else e.pos.y -= py2 + SKIN;
}

/**
 * Riders (found against the top before the move) move with the box. They go before a
 * rising box and after a sinking one, so neither ever starts inside the other.
 */
function carryRiders(world: World, b: Box, oldTop: number): void {
  const { entities, config } = world;
  for (let k = 0; k < entities.length; k++) {
    const e = entities[k] as EntityState;
    bodyExtents(e, config, extents);
    if (!rides(e, b, oldTop)) continue;
    scratchVel.x = 0;
    scratchVel.y = 0;
    scratchVel.z = 0;
    moveAndSlide(e.pos, scratchVel, delta, world.dynamic.solids, extents, moveResult);
  }
}

/**
 * Start of a tick (v2 M25): movers go to their place for the tick being computed and
 * carry their riders; opening gates sink into the floor.
 */
export function stepDynamic(world: World): void {
  const { level, entities, config } = world;
  const dyn = world.dynamic;
  const movers = level.movers;
  if (movers) {
    for (let i = 0; i < movers.length; i++) {
      const def = movers[i] as MoverDef;
      const b = dyn.solids[dyn.moverStart + i] as Box;
      moverOffset(def, world.tick + 1, TICK_RATE, next);
      delta.x = def.min.x + next.x - b.min.x;
      delta.y = def.min.y + next.y - b.min.y;
      delta.z = def.min.z + next.z - b.min.z;
      const oldTop = b.max.y;
      if (delta.y > 0) carryRiders(world, b, oldTop);
      b.min.x += delta.x;
      b.min.y += delta.y;
      b.min.z += delta.z;
      b.max.x += delta.x;
      b.max.y += delta.y;
      b.max.z += delta.z;
      if (delta.y <= 0) carryRiders(world, b, oldTop);
      for (let k = 0; k < entities.length; k++) {
        const e = entities[k] as EntityState;
        if (!e.alive) continue;
        bodyExtents(e, config, extents);
        pushOut(e, b);
      }
    }
  }
  const gates = level.gates;
  if (gates) {
    const open = secondsToTicks(GATE_OPEN_TIME);
    for (let i = 0; i < gates.length; i++) {
      const at = dyn.gateOpenedAt[i] as number;
      if (at < 0) continue;
      const def = gates[i] as GateDef;
      const b = dyn.solids[dyn.gateStart + i] as Box;
      const k = Math.min(1, (world.tick + 1 - at) / open);
      if (k >= 1) {
        b.min.y = PARKED - 1;
        b.max.y = PARKED;
      } else b.max.y = def.max.y - (def.max.y - def.min.y) * k;
    }
  }
}

/** After movement (v2 M25): jump pads launch whoever stands in them. */
export function stepPads(world: World): void {
  const pads = world.level.pads;
  if (!pads) return;
  const { entities, config } = world;
  for (let k = 0; k < entities.length; k++) {
    const e = entities[k] as EntityState;
    if (!e.alive) continue;
    bodyExtents(e, config, extents);
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i] as PadDef;
      if (
        e.pos.x + extents.halfWidth <= p.min.x ||
        e.pos.x - extents.halfWidth >= p.max.x ||
        e.pos.z + extents.halfWidth <= p.min.z ||
        e.pos.z - extents.halfWidth >= p.max.z ||
        e.pos.y >= p.max.y ||
        e.pos.y + extents.height <= p.min.y
      ) {
        continue;
      }
      // Already on the way up from this pad.
      if (e.vel.y >= p.launch.y * 0.5) continue;
      e.vel.y = p.launch.y;
      if (p.launch.x !== 0 || p.launch.z !== 0) {
        e.vel.x = p.launch.x;
        e.vel.z = p.launch.z;
      }
      e.onGround = false;
      e.jumpedSinceGrounded = true;
      e.charges = config.weapon.maxCharges;
      emitEvent(world, SimEventKind.pad, k);
    }
  }
}

/** A shot hit solid `box`: if it is a gate's target, that gate starts to open. */
export function hitSolid(world: World, box: number): void {
  const dyn = world.dynamic;
  const gate = box - dyn.targetStart;
  if (box < dyn.targetStart || gate >= dyn.gateOpenedAt.length) return;
  if ((dyn.gateOpenedAt[gate] as number) >= 0) return;
  dyn.gateOpenedAt[gate] = world.tick;
  emitEvent(world, SimEventKind.gateOpen, -1, gate);
}
