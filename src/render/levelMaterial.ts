import { Color, ShaderMaterial, Vector2, Vector3 } from 'three';
import { activeStyle } from './style';

const vertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute vec2 aFaceUv;
  attribute vec2 aFaceSize;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec2 vFaceUv;
  varying vec2 vFaceSize;
  varying float vDepth;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec4 view = viewMatrix * world;
    vWorld = world.xyz;
    vNormal = normal;
    vColor = aColor;
    vFaceUv = aFaceUv;
    vFaceSize = aFaceSize;
    vDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uLightDir;
  uniform vec3 uFogColor;
  uniform vec3 uGridColor;
  uniform vec2 uGrid;
  uniform vec3 uEdgeColor;
  uniform float uEdgeAmount;
  uniform float uEdgeWidth;
  uniform vec3 uShade;
  uniform float uNoise;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec2 vFaceUv;
  varying vec2 vFaceSize;
  varying float vDepth;

  // Anti-aliased grid lines in world meters.
  float grid(vec2 p, float spacing) {
    vec2 c = p / spacing;
    vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  // Smooth value noise: cheap procedural stone without textures.
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec2 plane = abs(n.y) > 0.5 ? vWorld.xz : (abs(n.x) > 0.5 ? vWorld.zy : vWorld.xy);

    // Sun side full light, the other sides the style's (cool) shade.
    vec3 light = mix(uShade, vec3(1.0), max(dot(n, uLightDir), 0.0));
    vec3 color = vColor * light;
    if (uNoise > 0.0) {
      float stone = 0.6 * vnoise(plane * 0.9) + 0.4 * vnoise(plane * 3.7);
      color *= 1.0 + uNoise * (stone - 0.5) * 2.0;
    }

    // Lines blend toward the style's grid and edge colors (dark outlines or glow lines).
    float lines = uGrid.x * grid(plane, 1.0) + uGrid.y * grid(plane, 4.0);
    color = mix(color, uGridColor, lines);

    vec2 toEdge = min(vFaceUv, vFaceSize - vFaceUv);
    float d = min(toEdge.x, toEdge.y);
    float edge = 1.0 - smoothstep(uEdgeWidth, uEdgeWidth + 1.5 * fwidth(d), d);
    color = mix(color, uEdgeColor, uEdgeAmount * edge);

    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    gl_FragColor = vec4(mix(color, uFogColor, fog), 1.0);
    #include <colorspace_fragment>
  }
`;

/** The level surface shader; `fog` overrides the distance fog (far decorations). */
export function createLevelMaterial(fog?: { near: number; far: number }): ShaderMaterial {
  const style = activeStyle();
  const sun = style.world?.sunDir ?? [0.45, 1.0, 0.3];
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uLightDir: { value: new Vector3(...sun).normalize() },
      uFogColor: { value: new Color(style.sky) },
      uGridColor: { value: new Color(style.gridColor) },
      uGrid: { value: new Vector2(...style.grid) },
      uEdgeColor: { value: new Color(style.edgeColor) },
      uEdgeAmount: { value: style.edgeAmount },
      // Isles: wider, soft light bevels; classic: thin dark outlines.
      uEdgeWidth: { value: style.world ? 0.05 : 0.025 },
      uShade: { value: new Vector3(...style.shade) },
      uNoise: { value: style.noise },
      uFogNear: { value: fog?.near ?? 40 },
      uFogFar: { value: fog?.far ?? 140 },
    },
  });
}
