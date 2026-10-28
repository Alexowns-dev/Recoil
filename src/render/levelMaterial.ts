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

  void main() {
    vec3 n = normalize(vNormal);
    vec2 plane = abs(n.y) > 0.5 ? vWorld.xz : (abs(n.x) > 0.5 ? vWorld.zy : vWorld.xy);

    float light = 0.62 + 0.38 * max(dot(n, uLightDir), 0.0);
    vec3 color = vColor * light;

    // Lines blend toward the style's grid and edge colors (dark outlines or glow lines).
    float lines = uGrid.x * grid(plane, 1.0) + uGrid.y * grid(plane, 4.0);
    color = mix(color, uGridColor, lines);

    vec2 toEdge = min(vFaceUv, vFaceSize - vFaceUv);
    float d = min(toEdge.x, toEdge.y);
    float edge = 1.0 - smoothstep(0.025, 0.025 + 1.5 * fwidth(d), d);
    color = mix(color, uEdgeColor, uEdgeAmount * edge);

    float fog = smoothstep(uFogNear, uFogFar, vDepth);
    gl_FragColor = vec4(mix(color, uFogColor, fog), 1.0);
    #include <colorspace_fragment>
  }
`;

export function createLevelMaterial(): ShaderMaterial {
  const style = activeStyle();
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uLightDir: { value: new Vector3(0.45, 1.0, 0.3).normalize() },
      uFogColor: { value: new Color(style.sky) },
      uGridColor: { value: new Color(style.gridColor) },
      uGrid: { value: new Vector2(...style.grid) },
      uEdgeColor: { value: new Color(style.edgeColor) },
      uEdgeAmount: { value: style.edgeAmount },
      uFogNear: { value: 40 },
      uFogFar: { value: 140 },
    },
  });
}
