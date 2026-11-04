import type { World } from './world';

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

/** FNV-1a over the exact bit patterns of the world state. Equal hash = bit-identical state. */
export function hashWorld(world: World): number {
  let h = 0x811c9dc5;
  const mix = (n: number): void => {
    f64[0] = n;
    for (let i = 0; i < 2; i++) {
      h ^= u32[i] as number;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  };
  mix(world.tick);
  for (const e of world.entities) {
    mix(e.pos.x);
    mix(e.pos.y);
    mix(e.pos.z);
    mix(e.vel.x);
    mix(e.vel.y);
    mix(e.vel.z);
    mix(e.yaw);
    mix(e.pitch);
    mix(e.onGround ? 1 : 0);
    mix(e.ticksSinceGrounded);
    mix(e.jumpedSinceGrounded ? 1 : 0);
    mix(e.jumpBufferTicks);
    mix(e.hopChain);
    mix(e.hopRestTicks);
    mix(e.prevButtons);
    mix(e.crouched ? 1 : 0);
    mix(e.slideTicks);
    mix(e.slideCooldownTicks);
    mix(e.slideCharges);
    mix(e.slideRechargeTicks);
    mix(e.slideDirX);
    mix(e.slideDirZ);
    mix(e.landTicks);
    mix(e.staggerTicks);
    mix(e.charges);
    mix(e.fireCooldownTicks);
    mix(e.weapon);
    mix(e.loadout);
    mix(e.switchTicks);
    mix(e.adsTicks);
    mix(e.reloadTicks);
    for (let k = 0; k < e.ammo.length; k++) mix(e.ammo[k] as number);
    mix(e.punchPitch);
    mix(e.punchYaw);
    mix(e.ticksSinceShot);
    mix(e.spray);
    mix(e.pendingImpulse.x);
    mix(e.pendingImpulse.y);
    mix(e.pendingImpulse.z);
    mix(e.lastImpulse.x);
    mix(e.lastImpulse.y);
    mix(e.lastImpulse.z);
    mix(e.lastImpulseKind);
    mix(e.hp);
    mix(e.alive ? 1 : 0);
    mix(e.invulnerable ? 1 : 0);
    mix(e.team);
    mix(e.pendingDamage);
    mix(e.pendingDamageFrom);
  }
  for (const at of world.dynamic.gateOpenedAt) mix(at);
  return h;
}
