import type { PatternGlsl } from './skinGlslA';

/** Skin patterns, part two (see `skinGlslA.ts` for the inputs). */
export const PATTERNS_B: Record<string, PatternGlsl> = {
  glyph: {
    body: `
      float v = sin(P.z * 38.0 + sin(P.y * 55.0 + abs(P.x) * 30.0) * 1.7 + skNoise(P * 8.0) * 2.2);
      float u = sin(P.y * 70.0 - P.z * 18.0 + skNoise(P * 6.0 + 4.0) * 3.0);
      float line = max(1.0 - smoothstep(0.0, 0.14, abs(v)), 0.7 * (1.0 - smoothstep(0.0, 0.1, abs(u))));
      float breathe = 0.55 + 0.45 * sin(t * 2.0 + P.z * 9.0);
      col = mix(uSkinLight, uSkinCore * 0.4, line);
      emit += uSkinCore * line * breathe * 2.0;
      rough = 0.35; metal = 0.3;`,
  },
  engrave: {
    body: `
      vec3 w = skW(N);
      vec2 uv = (w.x > 0.5 ? P.zy : w.y > 0.5 ? P.xz : P.xy) * 15.0;
      vec2 f = fract(uv) - 0.5;
      float flip = mod(floor(uv.x) + floor(uv.y), 2.0) * 2.0 - 1.0;
      // One scroll per cell: a spiral that winds out, cut as a thin groove.
      float v = sin(atan(f.y, f.x * flip) + length(f) * 22.0);
      float groove = (1.0 - smoothstep(0.0, 0.18, abs(v))) * (1.0 - smoothstep(0.4, 0.48, length(f)));
      col = uSkinLight * (1.0 - 0.6 * groove);
      metal = 1.0; rough = mix(0.22, 0.55, groove);`,
    trim: `metal = 1.0; rough = 0.18;`,
  },
  crystal: {
    body: `
      vec3 c = skCells(P * 18.0);
      vec3 h = skHash3(vec3(c.z * 91.0, c.z * 17.0, c.z * 53.0));
      nrm = normalize(nrm + (h - 0.5) * 0.9);
      col = mix(uSkinLight, uSkinMetal, h.y * 0.6);
      float edge = 1.0 - smoothstep(0.0, 0.04, c.y - c.x);
      float spark = pow(skHash(vec3(c.z * 33.0, floor(t * 3.0), 1.0)), 30.0);
      emit += uSkinCore * (spark * 2.5 + edge * 0.15 + pow(fres, 2.0) * 0.2);
      rough = 0.05; metal = 0.55;`,
  },
  comic: {
    body: `
      col = uSkinRole > 0.5 ? uSkinDark / 0.45 : uSkinLight;
      rough = 1.0; metal = 0.0;`,
    trim: `rough = 1.0; metal = 0.0;`,
    post: `
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      float steps = l < 0.12 ? 0.35 : l < 0.45 ? 0.7 : 1.05;
      vec3 o = c / max(l, 1e-3) * steps * 0.6;
      vec2 cell = fract(gl_FragCoord.xy / 5.0) - 0.5;
      float dots = step(length(cell), (0.5 - l) * 0.8);
      o *= 1.0 - dots * 0.35;
      float ink = smoothstep(0.62, 0.78, fres);
      return mix(o, vec3(0.015), ink);`,
  },
  hex: {
    body: `
      vec3 w = skW(N);
      vec2 uv = (w.x > 0.5 ? P.zy : w.y > 0.5 ? P.xz : P.xy) * 30.0;
      vec2 r = vec2(1.0, 1.7320508);
      vec2 a = mod(uv, r) - r * 0.5;
      vec2 b = mod(uv - r * 0.5, r) - r * 0.5;
      vec2 g = dot(a, a) < dot(b, b) ? a : b;
      vec2 cid = uv - g;
      vec2 ag = abs(g);
      float d = max(dot(ag, normalize(r)), ag.x);
      float edge = smoothstep(0.4, 0.47, d);
      float wave = smoothstep(0.65, 1.0, sin(length(cid) * 0.35 - t * 3.0));
      col = mix(uSkinLight, uSkinMetal, edge * 0.6);
      emit += uSkinCore * (edge * (0.12 + 1.4 * wave) + wave * 0.08);
      rough = 0.3; metal = 0.4;`,
  },
  damascus: {
    body: `
      float v = sin((P.x * 30.0 + P.y * 22.0 + P.z * 9.0) + skFbm(P * 7.0) * 7.0);
      col = mix(uSkinLight * 0.55, uSkinLight * 1.2, v * 0.5 + 0.5);
      metal = 0.92; rough = mix(0.38, 0.22, v * 0.5 + 0.5);`,
  },
  sponsor: {
    body: `
      float band = 1.0 - smoothstep(0.07, 0.075, abs(fract((P.z + P.y * 1.4) * 3.2) - 0.5));
      col = mix(uSkinLight, uSkinMetal, band);
      // The made-up team's mark on the sides: two chevrons and a bar.
      if (abs(N.x) > 0.6) {
        vec2 q = vec2(P.z - 0.03, P.y) * 90.0;
        float ch = 0.0;
        for (int i = 0; i < 2; i++) {
          vec2 s = q - vec2(float(i) * 1.6, 0.0);
          ch = max(ch, (1.0 - smoothstep(0.32, 0.4, abs(s.x - abs(s.y) * 0.9))) * step(abs(s.y), 1.2));
        }
        float bar = step(abs(q.y + 1.9), 0.22) * step(-0.8, q.x) * step(q.x, 3.2);
        col = mix(col, uSkinCore, max(ch, bar));
        emit += uSkinCore * max(ch, bar) * 0.25;
      }
      rough = 0.22; metal = 0.15;`,
  },
  glitch: {
    body: `
      float step8 = floor(t * 7.0);
      vec3 blk = floor(vec3(P.x * 18.0, P.y * 46.0, P.z * 14.0));
      float r = skHash(blk + step8 * 0.37);
      float on = step(0.8, r);
      col = uSkinLight * (0.7 + 0.3 * skHash(vec3(blk.yz, 9.0)));
      vec3 shift = r > 0.93 ? uSkinCore : uSkinMetal;
      col = mix(col, shift, on);
      float scan = step(0.5, fract(P.y * 260.0 + step8 * 0.5)) * 0.12;
      emit += shift * on * 1.3 + vec3(scan * 0.3, 0.0, scan * 0.4);
      rough = 0.4; metal = 0.2;`,
  },
  cosmos: {
    body: `
      float n = skFbm(P * 6.0 + vec3(0.0, 0.0, t * 0.02));
      float m = skFbm(P * 9.0 + 11.0);
      col = mix(uSkinLight, uSkinMetal * 0.35, n);
      emit += mix(uSkinMetal, uSkinCore, m) * pow(n, 3.0) * 0.9;
      vec3 cell = floor(P * 140.0);
      float h = skHash(cell);
      float star = step(0.986, h) * (0.4 + 0.6 * sin(t * 3.0 + h * 60.0));
      emit += vec3(star) * 1.6;
      rough = 0.3; metal = 0.2;`,
  },
  plasma: {
    body: `
      float v = sin(P.z * 30.0 + t) + sin(P.y * 40.0 - t * 1.3)
        + sin((P.x + P.z) * 25.0 + t * 0.7) + sin(length(P * 30.0) + t);
      float k = 0.5 + 0.5 * sin(v * 3.14159);
      col = mix(uSkinLight, uSkinMetal, k * 0.6);
      emit += mix(uSkinMetal, uSkinCore, k) * (0.25 + 0.75 * k);
      rough = 0.25; metal = 0.3;`,
  },
  prism: {
    body: `
      float h = fract(P.z * 3.0 + P.y * 2.0 + fres * 0.4 - t * 0.15);
      col = skHue(h, 0.5, 1.0);
      emit += skHue(h, 1.0, 1.0) * (0.1 + fres * 0.25);
      rough = 0.08; metal = 0.85;`,
  },
  void: {
    body: `
      float swirl = skFbm(P * 9.0 + vec3(t * 0.12, -t * 0.08, t * 0.1));
      col = uSkinLight;
      emit += uSkinCore * pow(fres, 2.5) * (0.4 + 1.6 * swirl);
      rough = 0.65; metal = 0.0;`,
  },
  chevron: {
    body: `
      float v = fract(P.z * 13.0 - abs(P.y) * 13.0 - abs(P.x) * 6.0 - t * 1.3);
      float band = smoothstep(0.0, 0.04, v) * (1.0 - smoothstep(0.3, 0.34, v));
      col = mix(uSkinLight, uSkinMetal * 0.5, band);
      emit += uSkinCore * band * 1.4;
      rough = 0.3; metal = 0.3;`,
  },
  glass: {
    body: `
      col = uSkinLight * 0.35;
      float glint = pow(max(0.0, sin(P.z * 7.0 - t * 0.9)), 40.0) * fres;
      emit += uSkinLight * pow(fres, 2.0) * 0.45 + uSkinCore * glint * 2.5;
      rough = 0.03; metal = 0.1;`,
  },
  overdrive: {
    body: `
      float vent = 1.0 - smoothstep(0.08, 0.14, abs(fract(P.z * 22.0) - 0.5));
      float heat = clamp(uSkinHeat * 1.3, 0.0, 1.0);
      col = mix(uSkinLight, vec3(0.25, 0.05, 0.02), heat * 0.6);
      emit += mix(uSkinCore * 0.25, vec3(1.0, 0.85, 0.5), heat) * (0.15 + heat * 2.4) * vent;
      emit += uSkinCore * heat * heat * 0.35;
      rough = 0.4; metal = 0.5;`,
  },
  phantom: {
    body: `
      float n = skFbm(P * 22.0 + vec3(t * 0.6, -t * 0.3, t * 0.4));
      float shim = smoothstep(0.5, 0.72, n);
      col = uSkinLight * (0.55 + 0.3 * n);
      emit += uSkinMetal * shim * (0.15 + 0.6 * fres) + uSkinCore * pow(fres, 3.0) * 0.3;
      rough = 0.2; metal = 0.6;`,
  },
};
