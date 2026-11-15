import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  TorusGeometry,
  MeshBasicMaterial,
  type Scene,
} from 'three';
import { ISLAND_SECRETS } from '../../levels/royale/secrets';
import type { EmitOptions, ParticlePool } from '../particles';

/** m the beam rises above the dome. */
const BEAM = 46;
const MOTE: EmitOptions = {
  life: 2.2,
  size0: 0.22,
  size1: 0.05,
  color: new Color(0x9dffd8),
  alpha: 0.9,
  gravity: -2,
  drag: 0.2,
};

const beamVertex = /* glsl */ `
  varying float vUp;
  varying vec3 vNormal2;
  varying vec3 vView;
  void main() {
    vUp = position.y / ${BEAM.toFixed(1)};
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormal2 = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOn;
  uniform float uTime;
  varying float vUp;
  varying vec3 vNormal2;
  varying vec3 vView;
  void main() {
    float edge = abs(dot(normalize(vNormal2), vView));
    // Rings of light running up the beam; it fades out at the top.
    float rings = 0.65 + 0.35 * sin(vUp * 60.0 - uTime * 9.0);
    float a = uOn * (1.0 - vUp) * (1.0 - vUp) * (0.35 + 0.65 * edge) * rings * 0.42;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

/**
 * The crashed saucer's beam (island life, render only): while it charges, a ring of light
 * pulses round its rim; while it lifts, a green beam stands over its dome with motes rising
 * in it. The sim lifts whoever stands there (`RoyaleSecrets.saucerState`).
 */
export class SaucerBeam {
  private readonly beam: Mesh;
  private readonly ring: Mesh;
  private readonly ringMaterial: MeshBasicMaterial;
  private readonly uniforms = {
    uColor: { value: new Color(0x7fffc8) },
    uOn: { value: 0 },
    uTime: { value: 0 },
  };
  private clock = 0;

  constructor(
    scene: Scene,
    private readonly motes: ParticlePool,
  ) {
    const u = ISLAND_SECRETS.saucer;
    this.beam = new Mesh(
      new CylinderGeometry(u.r, u.r * 1.15, BEAM, 28, 1, true).translate(0, BEAM / 2, 0),
      new ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      }),
    );
    this.beam.position.set(u.x, u.y - 0.2, u.z);
    this.beam.renderOrder = 3;
    this.beam.visible = false;
    this.ringMaterial = new MeshBasicMaterial({
      color: 0x7fffc8,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    // Around the disc's rim (7.5 m across its middle, at 2 m).
    this.ring = new Mesh(
      new TorusGeometry(7.7, 0.12, 6, 64).rotateX(Math.PI / 2),
      this.ringMaterial,
    );
    this.ring.position.set(u.x, 2.0, u.z);
    this.ring.visible = false;
    scene.add(this.beam, this.ring);
  }

  /** `state`: 0 idle, 1 charging, 2 lifting; `into`: s in that state. */
  update(now: number, dt: number, state: number, into: number, near: boolean): void {
    this.ring.visible = state > 0;
    this.ringMaterial.opacity = state === 1 ? 0.35 + 0.35 * Math.sin(into * (6 + into * 5)) : 0.6;
    this.beam.visible = state === 2;
    this.uniforms.uOn.value = state === 2 ? Math.min(1, into / 0.4) : 0;
    this.uniforms.uTime.value = now;
    if (state !== 2 || !near) return;
    this.clock += dt;
    const u = ISLAND_SECRETS.saucer;
    while (this.clock > 0.04) {
      this.clock -= 0.04;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * u.r * 0.9;
      this.motes.emit(
        u.x + Math.cos(a) * r,
        u.y + Math.random() * 3,
        u.z + Math.sin(a) * r,
        0,
        9 + Math.random() * 5,
        0,
        MOTE,
      );
    }
  }
}
