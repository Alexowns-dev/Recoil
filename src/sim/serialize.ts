import type { EntityState } from './types';

/**
 * Full entity state as a flat number list, so the server can send it and a client can
 * restore it exactly (JSON keeps doubles bit-exact, except that -0 arrives as 0, which the
 * sim treats the same: it never divides by or takes the sign of a state value). Everything
 * the sim reads must be here, or client prediction drifts after reconciliation.
 */
export const ENTITY_FIELDS = 51;

export function writeEntity(e: EntityState, out: number[], o: number): void {
  out[o] = e.pos.x;
  out[o + 1] = e.pos.y;
  out[o + 2] = e.pos.z;
  out[o + 3] = e.vel.x;
  out[o + 4] = e.vel.y;
  out[o + 5] = e.vel.z;
  out[o + 6] = e.yaw;
  out[o + 7] = e.pitch;
  out[o + 8] = e.onGround ? 1 : 0;
  out[o + 9] = e.ticksSinceGrounded;
  out[o + 10] = e.jumpedSinceGrounded ? 1 : 0;
  out[o + 11] = e.jumpBufferTicks;
  out[o + 12] = e.prevButtons;
  out[o + 13] = e.crouched ? 1 : 0;
  out[o + 14] = e.slideTicks;
  out[o + 15] = e.slideCooldownTicks;
  out[o + 16] = e.charges;
  out[o + 17] = e.weapon;
  out[o + 18] = e.fireCooldownTicks;
  out[o + 19] = e.pendingImpulse.x;
  out[o + 20] = e.pendingImpulse.y;
  out[o + 21] = e.pendingImpulse.z;
  out[o + 22] = e.lastImpulse.x;
  out[o + 23] = e.lastImpulse.y;
  out[o + 24] = e.lastImpulse.z;
  out[o + 25] = e.lastImpulseKind;
  out[o + 26] = e.hp;
  out[o + 27] = e.alive ? 1 : 0;
  out[o + 28] = e.invulnerable ? 1 : 0;
  out[o + 29] = e.pendingDamage;
  out[o + 30] = e.pendingDamageFrom;
  out[o + 31] = e.id;
  out[o + 32] = e.staggerTicks;
  out[o + 33] = e.switchTicks;
  out[o + 34] = e.adsTicks;
  out[o + 35] = e.reloadTicks;
  out[o + 36] = e.ammo[0] ?? 0;
  out[o + 37] = e.ammo[1] ?? 0;
  out[o + 38] = e.ammo[2] ?? 0;
  out[o + 39] = e.punchPitch;
  out[o + 40] = e.punchYaw;
  out[o + 41] = e.ticksSinceShot;
  out[o + 42] = e.spray;
  out[o + 43] = e.loadout;
  out[o + 44] = e.slideCharges;
  out[o + 45] = e.slideRechargeTicks;
  out[o + 46] = e.slideDirX;
  out[o + 47] = e.slideDirZ;
  out[o + 48] = e.landTicks;
  out[o + 49] = e.hopChain;
  out[o + 50] = e.hopRestTicks;
}

export function readEntity(d: readonly number[], o: number, e: EntityState): void {
  const n = (i: number): number => d[o + i] ?? 0;
  e.pos.x = n(0);
  e.pos.y = n(1);
  e.pos.z = n(2);
  e.vel.x = n(3);
  e.vel.y = n(4);
  e.vel.z = n(5);
  e.yaw = n(6);
  e.pitch = n(7);
  e.onGround = n(8) === 1;
  e.ticksSinceGrounded = n(9);
  e.jumpedSinceGrounded = n(10) === 1;
  e.jumpBufferTicks = n(11);
  e.prevButtons = n(12);
  e.crouched = n(13) === 1;
  e.slideTicks = n(14);
  e.slideCooldownTicks = n(15);
  e.charges = n(16);
  e.fireCooldownTicks = n(18);
  e.pendingImpulse.x = n(19);
  e.pendingImpulse.y = n(20);
  e.pendingImpulse.z = n(21);
  e.lastImpulse.x = n(22);
  e.lastImpulse.y = n(23);
  e.lastImpulse.z = n(24);
  e.lastImpulseKind = n(25);
  e.hp = n(26);
  e.alive = n(27) === 1;
  e.invulnerable = n(28) === 1;
  e.pendingDamage = n(29);
  e.pendingDamageFrom = n(30);
  e.staggerTicks = n(32);
  e.weapon = n(17);
  e.switchTicks = n(33);
  e.adsTicks = n(34);
  e.reloadTicks = n(35);
  e.ammo[0] = n(36);
  e.ammo[1] = n(37);
  e.ammo[2] = n(38);
  e.punchPitch = n(39);
  e.punchYaw = n(40);
  e.ticksSinceShot = n(41);
  e.spray = n(42);
  e.loadout = n(43);
  e.slideCharges = n(44);
  e.slideRechargeTicks = n(45);
  e.slideDirX = n(46);
  e.slideDirZ = n(47);
  e.landTicks = n(48);
  e.hopChain = n(49);
  e.hopRestTicks = n(50);
}
