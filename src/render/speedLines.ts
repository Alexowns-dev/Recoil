import {
  Color,
  AdditiveBlending,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { activeStyle } from './style';

/** Horizontal speed where the lines start, and where they are at full strength (m/s). */
export const SPEED_LINES_START = 15;
export const SPEED_LINES_FULL = 25;

/** 0..1 strength of the speed lines for a horizontal speed. */
export function speedLineStrength(speed: number): number {
  const t = (speed - SPEED_LINES_START) / (SPEED_LINES_FULL - SPEED_LINES_START);
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Thin radial streaks at the screen edge, drifting outwards; nothing in the middle.
const fragmentShader = /* glsl */ `
  uniform float uStrength;
  uniform float uTime;
  uniform float uAspect;
  uniform vec3 uColor;
  varying vec2 vUv;

  float hash(float n) { return fract(sin(n) * 43758.5453); }

  void main() {
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
    float r = length(p);
    float a = atan(p.y, p.x);
    float lanes = 140.0;
    float lane = floor((a + 3.14159) / 6.28318 * lanes);
    float seed = hash(lane);
    float onLane = step(0.55, seed);
    float across = abs(fract((a + 3.14159) / 6.28318 * lanes) - 0.5);
    float thin = 1.0 - smoothstep(0.05, 0.22, across);
    float along = fract(r * 2.2 - uTime * (1.6 + seed * 2.0) + seed * 7.0);
    float dash = smoothstep(0.0, 0.25, along) * (1.0 - smoothstep(0.45, 0.7, along));
    float edge = smoothstep(0.38, 0.75, r);
    float alpha = uStrength * onLane * thin * dash * edge * 0.55;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/**
 * Screen-space speed lines (SPEC M6): from 15 m/s, full at 25 m/s. One full-screen
 * triangle pair in its own pass, drawn only when visible.
 */
export class SpeedLines {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;
  private strength = 0;

  constructor() {
    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uStrength: { value: 0 },
        uTime: { value: 0 },
        uAspect: { value: 1 },
        // Sky Isles: warm white-gold streaks; classic: white.
        uColor: { value: new Color(activeStyle().world ? 0xffeec8 : 0xffffff) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /** `speed` in m/s; eases in and out so the lines never pop. */
  update(
    speed: number,
    dtSeconds: number,
    timeSeconds: number,
    aspect: number,
    enabled: boolean,
  ): void {
    const target = enabled ? speedLineStrength(speed) : 0;
    this.strength += (target - this.strength) * Math.min(1, dtSeconds * 8);
    const u = this.material.uniforms;
    if (u.uStrength) u.uStrength.value = this.strength;
    if (u.uTime) u.uTime.value = timeSeconds;
    if (u.uAspect) u.uAspect.value = aspect;
  }

  render(renderer: WebGLRenderer): void {
    if (this.strength < 0.01) return;
    renderer.render(this.scene, this.camera);
  }
}
