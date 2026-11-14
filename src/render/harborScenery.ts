import { Color, ShaderMaterial, Vector3 } from 'three';
import { Prng } from '../sim/prng';
import type { ColoredBox } from './levelMesh';
import type { IslesWorld, StyleDef } from './style';
import { SurfaceLayer } from './textures';
import type { ShoreMap } from './groundSurfaces';

const waterVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * Harbor water (v3 M28): a few directional waves summed analytically (no texture, no
 * noise lookups: cheap over the whole screen), the sky reflected by a Fresnel term, the
 * low sun as a glitter path, lighter close by and fading into the horizon far out.
 */
const waterFragment = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uHorizon;
  uniform vec3 uSky;
  uniform vec3 uSun;
  uniform vec3 uSunDir;
  uniform vec3 uCamera;
  uniform float uTime;
  #ifdef SHORE
  uniform sampler2D uShore;
  uniform float uShoreHalf;
  #endif
  varying vec3 vWorld;

  // One wave: direction, wavelength (m), speed (m/s), height (m); adds its slope. Waves
  // shorter than a few pixels at this distance fade out (no shimmer far away).
  void wave(vec2 p, vec2 dir, float len, float speed, float amp, float dist, inout vec2 slope) {
    float k = 6.2831 / len;
    float c = cos(dot(p, dir) * k - uTime * speed * k);
    float fade = clamp(len / (dist * 0.05) - 1.0, 0.0, 1.0);
    slope += dir * (amp * k * c * fade);
  }

  void main() {
    vec2 p = vWorld.xz;
    vec3 toEye = uCamera - vWorld;
    float dist = length(toEye);
    vec2 slope = vec2(0.0);
    wave(p, normalize(vec2(1.0, 0.35)), 9.0, 1.6, 0.07, dist, slope);
    wave(p, normalize(vec2(-0.4, 1.0)), 5.3, 1.2, 0.04, dist, slope);
    wave(p, normalize(vec2(0.8, -0.7)), 2.7, 0.9, 0.02, dist, slope);
    wave(p, normalize(vec2(-1.0, -0.2)), 1.3, 0.7, 0.01, dist, slope);
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 v = toEye / dist;
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 r = reflect(-v, n);
    vec3 sky = mix(uHorizon, uSky, pow(clamp(r.y, 0.0, 1.0), 0.6));
    vec3 body = mix(uShallow, uDeep, smoothstep(6.0, 70.0, dist));
    #ifdef SHORE
    // The coast (glow-up): turquoise shallows and lines of foam that run in toward the land.
    vec2 wob = vec2(sin(p.y * 0.13) + sin(p.y * 0.41 + 1.3), sin(p.x * 0.11) + sin(p.x * 0.37 + 2.1));
    float land = texture2D(uShore, (p + wob * 1.6 + uShoreHalf) / (2.0 * uShoreHalf)).r;
    float shallow = smoothstep(0.02, 0.45, land);
    body = mix(body, uShallow * 1.25 + vec3(0.02, 0.05, 0.04), shallow * 0.75);
    #endif
    vec3 c = mix(body, sky, 0.06 + 0.6 * fresnel);
    #ifdef SHORE
    float surf = sin(land * 26.0 - uTime * 1.3 + wob.x * 1.7);
    float foam = smoothstep(0.2, 0.45, land) * smoothstep(0.55, 0.95, surf) + smoothstep(0.38, 0.5, land);
    c = mix(c, vec3(0.97, 0.99, 1.0), clamp(foam, 0.0, 1.0) * 0.7 * (1.0 - smoothstep(60.0, 260.0, dist)));
    #endif
    float s = max(dot(r, uSunDir), 0.0);
    c += uSun * (pow(s, 320.0) * 2.2 + pow(s, 24.0) * 0.12);
    c = mix(c, uHorizon, smoothstep(220.0, 900.0, dist));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface WaterUniforms {
  uCamera: { value: Vector3 };
  uTime: { value: number };
}

/** The water material and the uniforms to update each frame. */
export function createWaterMaterial(
  style: StyleDef,
  w: IslesWorld,
  sunDir: Vector3,
  shore: ShoreMap | null = null,
): { material: ShaderMaterial; uniforms: WaterUniforms } {
  const uniforms = {
    uDeep: { value: new Color(w.waterDeep ?? 0x14505e) },
    uShallow: { value: new Color(w.waterShallow ?? 0x3aa29c) },
    uHorizon: { value: new Color(style.sky) },
    uSky: { value: new Color(w.skyTop) },
    uSun: { value: new Color(w.sunColor) },
    uSunDir: { value: sunDir },
    uCamera: { value: new Vector3() },
    uTime: { value: 0 },
    uShore: { value: shore?.mask ?? null },
    uShoreHalf: { value: shore?.half ?? 1 },
  };
  const material = new ShaderMaterial({
    defines: shore ? { SHORE: '' } : {},
    vertexShader: waterVertex,
    fragmentShader: waterFragment,
    uniforms,
  });
  return { material, uniforms };
}

const CONTAINER_PAINT = [0xb4532f, 0x2f6aa0, 0x3f7d58, 0xd29f2e, 0xd8d4c8, 0x2c8585, 0x8c3b3b];

function painted(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  color: number,
  layer: number = SurfaceLayer.cladding,
): ColoredBox {
  const c = new Color(color);
  return {
    min: { x: x0, y: y0, z: z0 },
    max: { x: x1, y: y1, z: z1 },
    side: c,
    top: c.clone().multiplyScalar(0.85),
    layerTop: layer,
    layerSide: layer,
  };
}

/**
 * The port around the map, in the haze (v3 M28): container ships at anchor, a row of big
 * ship-to-shore cranes on a far quay, a breakwater with a lighthouse and a skyline. Only
 * boxes, one draw call with the far fog; none of it collides.
 */
export function farHarbor(cx: number, cz: number, radius: number, water: number): ColoredBox[] {
  const rng = new Prng(91);
  const out: ColoredBox[] = [];
  const pick = (): number =>
    CONTAINER_PAINT[Math.floor(rng.next() * CONTAINER_PAINT.length)] as number;

  // Ships: a hull along x (north and south) or z (west), stacks of containers, a bridge.
  const ship = (x: number, z: number, alongX: boolean, length: number): void => {
    const hw = 7;
    const hull = rng.next() < 0.5 ? 0x22384a : 0x6e2a26;
    const box = (
      a0: number,
      b0: number,
      y0: number,
      a1: number,
      b1: number,
      y1: number,
      c: number,
    ): void => {
      out.push(
        alongX
          ? painted(x + a0, y0, z + b0, x + a1, y1, z + b1, c)
          : painted(x + b0, y0, z + a0, x + b1, y1, z + a1, c),
      );
    };
    const half = length / 2;
    box(-half, -hw, water - 2, half, hw, water + 5, hull);
    box(half, -hw * 0.6, water - 2, half + 6, hw * 0.6, water + 5.5, hull);
    box(-half + 2, -hw + 1, water + 5, -half + 12, hw - 1, water + 17, 0xe8e4da);
    for (let a = -half + 14; a + 6 < half; a += 6.5) {
      const rows = 1 + Math.floor(rng.next() * 4);
      for (let r = 0; r < rows; r++) {
        box(a, -hw + 1, water + 5 + r * 2.6, a + 6, 0, water + 7.6 + r * 2.6, pick());
        box(a, 0, water + 5 + r * 2.6, a + 6, hw - 1, water + 7.6 + r * 2.6, pick());
      }
    }
  };
  ship(cx - 30, cz + radius + 120, true, 110);
  ship(cx + 70, cz + radius + 190, true, 90);
  ship(cx + 10, cz - radius - 140, true, 120);
  ship(cx - radius - 110, cz + 40, false, 100);

  // The far quay east (behind the hall, under the sun) with its cranes.
  const qx = cx + radius + 150;
  out.push(
    painted(qx, water - 2, cz - 260, qx + 60, water + 3, cz + 260, 0x8e8c86, SurfaceLayer.concrete),
  );
  for (let i = 0; i < 6; i++) {
    const z = cz - 200 + i * 80 + rng.spread(6);
    const color = i % 2 === 0 ? 0x2f6aa0 : 0xd29f2e;
    const top = water + 3 + 46;
    for (const dz of [-9, 9]) {
      out.push(painted(qx + 10, water + 3, z + dz - 1, qx + 12, top, z + dz + 1, color));
      out.push(painted(qx + 34, water + 3, z + dz - 1, qx + 36, top, z + dz + 1, color));
    }
    // Boom out over the water, the machinery house on top.
    out.push(painted(qx - 45, top, z - 2, qx + 50, top + 3, z + 2, color));
    out.push(painted(qx + 14, top + 3, z - 6, qx + 32, top + 10, z + 6, 0xe8e4da));
    // Containers stacked on the quay.
    for (let k = 0; k < 4; k++) {
      const h = 1 + Math.floor(rng.next() * 4);
      out.push(
        painted(
          qx + 40,
          water + 3,
          z + 20 + k * 3,
          qx + 52,
          water + 3 + h * 2.6,
          z + 22.5 + k * 3,
          pick(),
        ),
      );
    }
  }

  // Breakwater with a lighthouse, north-west.
  const bx = cx - radius - 60;
  const bz = cz + radius + 40;
  out.push(
    painted(bx - 120, water - 2, bz - 4, bx, water + 2, bz + 4, 0x8a857c, SurfaceLayer.blocks),
  );
  out.push(
    painted(
      bx - 126,
      water + 2,
      bz - 3,
      bx - 120,
      water + 16,
      bz + 3,
      0xf0ece4,
      SurfaceLayer.concrete,
    ),
  );
  out.push(
    painted(
      bx - 126,
      water + 16,
      bz - 3,
      bx - 120,
      water + 19,
      bz + 3,
      0xc23b32,
      SurfaceLayer.concrete,
    ),
  );

  // A city skyline far south-west, pale in the haze.
  for (let i = 0; i < 18; i++) {
    const x = cx - radius - 260 + i * 26 + rng.spread(5);
    const z = cz - radius - 300 - rng.next() * 60;
    const h = 18 + rng.next() * 55;
    const w = 12 + rng.next() * 12;
    const tone = 0xa9b3bd + Math.floor(rng.next() * 3) * 0x080808;
    out.push(painted(x, water - 2, z, x + w, water + h, z + w * 0.8, tone, SurfaceLayer.concrete));
  }
  return out;
}
