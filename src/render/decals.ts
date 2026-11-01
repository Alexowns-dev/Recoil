import {
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Scene,
} from 'three';
import type { Vec3 } from '../sim/types';

const MAX_DECALS = 96;
/** s an impact mark stays fully visible, then fades over `FADE`. */
const STAY = 10;
const FADE = 4;
/** s the hot rim glows after the hit. */
const HOT = 0.6;

const vertexShader = /* glsl */ `
  attribute float aBorn;
  attribute float aSeed;
  varying vec2 vUv;
  varying float vAge;
  varying float vSeed;
  uniform float uTime;
  void main() {
    vUv = uv;
    vAge = uTime - aBorn;
    vSeed = aSeed;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uHot;
  varying vec2 vUv;
  varying float vAge;
  varying float vSeed;
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7)) + vSeed * 17.0) * 43758.5453);
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    // A ragged dark hole, a scorched ring around it, and chips flying out.
    float angle = atan(p.y, p.x);
    float rag = 0.08 * sin(angle * 7.0 + vSeed * 6.0) + 0.05 * sin(angle * 13.0 + vSeed * 3.0);
    float hole = 1.0 - smoothstep(0.2 + rag, 0.28 + rag, r);
    float scorch = (1.0 - smoothstep(0.25, 1.0, r)) * 0.7;
    float chips = step(0.86, hash(floor(p * 9.0))) * (1.0 - smoothstep(0.4, 0.95, r)) * 0.4;
    float a = max(hole, max(scorch, chips));
    float fade = 1.0 - clamp((vAge - ${STAY.toFixed(1)}) / ${FADE.toFixed(1)}, 0.0, 1.0);
    if (a * fade < 0.01) discard;
    vec3 c = mix(vec3(0.05, 0.045, 0.04), vec3(0.16, 0.13, 0.1), smoothstep(0.2, 0.8, r));
    // The fresh hole glows for a moment.
    float hot = (1.0 - clamp(vAge / ${HOT.toFixed(1)}, 0.0, 1.0)) * (1.0 - smoothstep(0.1, 0.45, r));
    c = mix(c, uHot * 3.0, hot);
    gl_FragColor = vec4(c, a * fade * 0.9);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Bullet marks on the level (v2 M23): a dark ragged hole with scorch and chips, glowing hot
 * for a moment, fading after ~10 s. One instanced mesh (one draw call), a ring buffer.
 */
export class Decals {
  private readonly mesh: InstancedMesh;
  private readonly born: InstancedBufferAttribute;
  private readonly seed: InstancedBufferAttribute;
  private readonly material: ShaderMaterial;
  private next = 0;
  private time = 0;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly spin = new Quaternion();
  private readonly s = new Vector3();
  private readonly p = new Vector3();
  private readonly n = new Vector3();
  private readonly z = new Vector3(0, 0, 1);

  constructor(scene: Scene, hot: Color) {
    this.material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uTime: { value: 0 }, uHot: { value: hot } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const geometry = new PlaneGeometry(1, 1);
    this.born = new InstancedBufferAttribute(new Float32Array(MAX_DECALS).fill(-1e6), 1);
    this.seed = new InstancedBufferAttribute(new Float32Array(MAX_DECALS), 1);
    geometry.setAttribute('aBorn', this.born);
    geometry.setAttribute('aSeed', this.seed);
    this.mesh = new InstancedMesh(geometry, this.material, MAX_DECALS);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DECALS; i++) this.mesh.setMatrixAt(i, zero);
    scene.add(this.mesh);
  }

  /** A mark at `point` on a surface facing `normal`; `size` in m (sniper marks are bigger). */
  add(point: Readonly<Vec3>, normal: Readonly<Vec3>, size: number): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX_DECALS;
    this.n.set(normal.x, normal.y, normal.z);
    if (this.n.lengthSq() < 1e-6) return;
    this.n.normalize();
    this.q.setFromUnitVectors(this.z, this.n);
    this.spin.setFromAxisAngle(this.z, Math.random() * Math.PI * 2);
    this.q.multiply(this.spin);
    this.p.set(point.x, point.y, point.z).addScaledVector(this.n, 0.004);
    this.s.set(size, size, size);
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.born.setX(i, this.time);
    this.born.needsUpdate = true;
    this.seed.setX(i, Math.random());
    this.seed.needsUpdate = true;
  }

  update(dt: number): void {
    this.time += dt;
    const u = this.material.uniforms.uTime;
    if (u) u.value = this.time;
  }
}
