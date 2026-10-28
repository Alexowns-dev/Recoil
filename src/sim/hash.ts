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
    mix(e.prevButtons);
    mix(e.crouched ? 1 : 0);
    mix(e.slideTicks);
    mix(e.slideCooldownTicks);
    mix(e.charges);
    mix(e.lastWallFace);
  }
  return h;
}
