/**
 * Skin patterns, part one. Each body runs inside
 * `skinBody(inout vec3 col, inout float rough, inout float metal, inout vec3 emit,
 * inout vec3 nrm, vec3 P, vec3 N, float fres, float t)` for the body and dark parts
 * (the dark parts are darkened afterwards); `trim` does the same for the metal trim.
 * P: gun-space position (m), N: gun-space normal, nrm: view-space normal used for lighting.
 */
export interface PatternGlsl {
  body?: string;
  trim?: string;
  /** Runs on the lit color: `vec3 skinPost(vec3 c, float fres)`. */
  post?: string;
}

export const PATTERNS_A: Record<string, PatternGlsl> = {
  camo: {
    body: `
      vec3 q = floor(P * 34.0) / 34.0;
      float v = skFbm(q * 5.0 + 2.0);
      col = v < 0.4 ? uSkinDark * 1.6 : v < 0.5 ? mix(uSkinDark, uSkinLight, 0.55)
        : v < 0.6 ? uSkinLight : mix(uSkinLight, uSkinMetal, 0.7);
      rough = 0.72; metal = 0.02;`,
  },
  blueprint: {
    body: `
      vec3 w = skW(N);
      float g = 0.0;
      g += w.x * max(skLine(P.z * 40.0, 0.03), skLine(P.y * 40.0, 0.03));
      g += w.y * max(skLine(P.z * 40.0, 0.03), skLine(P.x * 40.0, 0.03));
      g += w.z * max(skLine(P.x * 40.0, 0.03), skLine(P.y * 40.0, 0.03));
      float major = 0.0;
      major += w.x * max(skLine(P.z * 8.0, 0.02), skLine(P.y * 8.0, 0.02));
      major += w.y * max(skLine(P.z * 8.0, 0.02), skLine(P.x * 8.0, 0.02));
      major += w.z * max(skLine(P.x * 8.0, 0.02), skLine(P.y * 8.0, 0.02));
      col = mix(uSkinLight, uSkinMetal, clamp(g * 0.45 + major * 0.9, 0.0, 1.0));
      emit += uSkinMetal * major * 0.08;
      rough = 0.6; metal = 0.0;`,
  },
  walnut: {
    body: `
      float n = skNoise(vec3(P.x * 30.0, P.y * 30.0, P.z * 3.0));
      float grain = fract(n * 9.0 + skNoise(P * 60.0) * 0.4);
      float ring = smoothstep(0.0, 0.5, grain) * smoothstep(1.0, 0.6, grain);
      col = mix(uSkinLight * 0.55, uSkinLight * 1.15, ring);
      col *= 0.9 + 0.2 * skNoise(vec3(P.x * 200.0, P.y * 200.0, P.z * 8.0));
      rough = 0.5; metal = 0.0;`,
  },
  stripes: {
    body: `
      // Two stripes along the top, nose to tail; a thin pinstripe along the sides.
      float s = abs(P.x);
      float top = step(0.6, N.y);
      float band = top * smoothstep(0.004, 0.005, s) * (1.0 - smoothstep(0.016, 0.017, s));
      float pin = step(0.6, abs(N.x)) * (1.0 - smoothstep(0.0025, 0.0035, abs(P.y - 0.012)));
      col = mix(uSkinLight, uSkinMetal, max(band, pin));
      rough = 0.25; metal = 0.1;`,
  },
  circuit: {
    body: `
      vec3 w = skW(N);
      vec2 uv = w.x > 0.5 ? P.zy : w.y > 0.5 ? P.xz : P.xy;
      uv *= 34.0;
      vec2 id = floor(uv);
      vec2 f = fract(uv);
      float r = skHash(vec3(id, 3.0));
      float trace = 0.0;
      if (r < 0.42) trace = 1.0 - smoothstep(0.07, 0.11, abs(f.y - 0.5));
      else if (r < 0.84) trace = 1.0 - smoothstep(0.07, 0.11, abs(f.x - 0.5));
      float pad = 1.0 - smoothstep(0.16, 0.22, length(f - 0.5));
      trace = max(trace, pad * step(0.92, r));
      float pulse = smoothstep(0.85, 1.0, fract(P.z * 5.0 + P.y * 3.0 - t * 0.6));
      col = mix(uSkinLight, uSkinMetal * 0.6, trace);
      emit += uSkinCore * trace * (0.15 + 1.6 * pulse);
      rough = 0.35; metal = 0.2;`,
  },
  ocean: {
    body: `
      vec3 wp = P * 18.0 + vec3(t * 0.16, t * 0.1, -t * 0.12);
      wp += vec3(skNoise(P * 9.0 + t * 0.2), skNoise(P * 9.0 + 5.0), skNoise(P * 9.0 - t * 0.2)) * 0.9;
      vec3 c = skCells(wp);
      float line = pow(1.0 - smoothstep(0.0, 0.32, c.y - c.x), 2.0);
      float depth = skFbm(P * 7.0 + vec3(0.0, 0.0, t * 0.05));
      col = mix(uSkinDark * 1.4, uSkinLight, depth);
      col += uSkinMetal * line * 0.25;
      emit += uSkinMetal * line * 0.28;
      rough = 0.12; metal = 0.15;`,
  },
  marble: {
    body: `
      float w = skFbm(P * 9.0 + skFbm(P * 5.0) * 2.5);
      float vein = pow(1.0 - abs(sin((P.x * 0.6 + P.y + P.z * 0.8) * 18.0 + w * 9.0)), 14.0);
      col = mix(uSkinLight, uSkinLight * 0.82, w);
      col = mix(col, uSkinMetal, vein);
      metal = mix(0.02, 1.0, vein);
      rough = mix(0.22, 0.18, vein);`,
  },
  weave: {
    body: `
      vec3 w = skW(N);
      vec2 uv = (w.x > 0.5 ? P.zy : w.y > 0.5 ? P.xz : P.xy) * 48.0;
      vec2 id = floor(uv);
      vec2 f = fract(uv);
      float dir = mod(id.x + id.y, 2.0);
      float shade = dir < 0.5 ? sin(f.x * 3.14159) : sin(f.y * 3.14159);
      col = uSkinLight * (0.5 + 1.6 * shade) * (dir < 0.5 ? 1.25 : 0.7);
      rough = 0.18; metal = 0.35;`,
  },
  frost: {
    body: `
      vec3 a = skCells(P * 22.0);
      vec3 b = skCells(P * 60.0 + 7.0);
      float crack = max(1.0 - smoothstep(0.0, 0.05, a.y - a.x), 0.6 * (1.0 - smoothstep(0.0, 0.05, b.y - b.x)));
      col = mix(uSkinLight, uSkinDark, crack * 0.6);
      col *= 0.92 + 0.12 * skNoise(P * 180.0);
      emit += uSkinCore * pow(fres, 3.0) * 0.25;
      rough = mix(0.18, 0.55, crack); metal = 0.05;`,
  },
  tiger: {
    body: `
      float s = sin(P.z * 52.0 + skFbm(P * 9.0) * 5.0 + abs(P.x) * 30.0 + P.y * 12.0);
      float stripe = smoothstep(0.5, 0.62, s);
      col = mix(uSkinLight, uSkinDark, stripe);
      rough = 0.45; metal = 0.02;`,
  },
  splatter: {
    body: `
      float a = smoothstep(0.55, 0.565, skFbm(P * 11.0 + 1.0));
      float b = smoothstep(0.58, 0.595, skFbm(P * 13.0 + 9.0));
      float c = smoothstep(0.62, 0.635, skFbm(P * 17.0 + 23.0));
      col = uSkinLight;
      col = mix(col, uSkinMetal, a);
      col = mix(col, uSkinCore, b);
      col = mix(col, uSkinDark, c);
      rough = mix(0.5, 0.2, max(a, max(b, c))); metal = 0.0;`,
  },
  retro: {
    body: `
      vec3 q = floor(P * 24.0);
      float v = skNoise(q * 0.35);
      col = v < 0.35 ? uSkinDark * 2.0 : v < 0.55 ? uSkinLight : v < 0.72 ? uSkinMetal : uSkinCore;
      vec3 w = skW(N);
      vec3 f = fract(P * 24.0);
      float grid = w.x * min(f.y, f.z) + w.y * min(f.x, f.z) + w.z * min(f.x, f.y);
      col *= 0.6 + 0.4 * smoothstep(0.0, 0.12, grid);
      emit += col * 0.08;
      rough = 0.6; metal = 0.0;`,
  },
  relic: {
    body: `
      float n = skFbm(P * 14.0);
      float rust = smoothstep(0.45, 0.65, n);
      col = mix(uSkinLight, vec3(0.28, 0.1, 0.04), rust);
      col *= 0.8 + 0.3 * skNoise(P * 120.0);
      rough = mix(0.5, 0.95, rust); metal = mix(0.4, 0.0, rust);`,
    trim: `
      float n = skFbm(P * 18.0 + 5.0);
      float pat = smoothstep(0.42, 0.6, n);
      col = mix(col, uSkinMetal, pat);
      metal = mix(0.95, 0.1, pat);
      rough = mix(0.3, 0.85, pat);`,
  },
  lava: {
    body: `
      vec3 c = skCells(P * 13.0);
      float crack = 1.0 - smoothstep(0.0, 0.07, c.y - c.x);
      float flow = skFbm(P * 6.0 + vec3(0.0, -t * 0.25, t * 0.2));
      float heat = crack * (0.45 + 0.9 * flow) + smoothstep(0.62, 0.8, flow) * 0.25;
      col = uSkinLight * (0.6 + 0.5 * skNoise(P * 45.0)) * (1.0 - crack * 0.7);
      emit += mix(uSkinCore, vec3(1.0, 0.85, 0.4), crack * flow) * heat * 2.4;
      rough = 0.9; metal = 0.05;`,
  },
  holo: {
    body: `
      float hue = fract(fres * 1.4 + dot(P, vec3(2.0, 3.0, 1.5)) + t * 0.05);
      col = mix(uSkinLight, skHue(hue, 0.55, 1.0), 0.7);
      float scan = step(0.5, fract(P.y * 150.0 - t * 0.6)) * 0.08;
      emit += skHue(hue, 0.8, 1.0) * (0.08 + fres * 0.4 + scan);
      rough = 0.14; metal = 0.75;`,
  },
};
