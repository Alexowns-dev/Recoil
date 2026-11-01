import {
  AdditiveBlending,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  NormalBlending,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Blending,
  type Camera,
  type Scene,
} from 'three';

const vertex = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vUv = uv;
    vColor = aColor;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const fragment = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    // Soft round puff: dense center, feathered rim.
    float d = length(vUv - 0.5) * 2.0;
    float a = vAlpha * (1.0 - smoothstep(0.25, 1.0, d));
    if (a <= 0.003) discard;
    gl_FragColor = vec4(vColor * a, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface EmitOptions {
  life: number;
  /** Size (m) at birth and at death. */
  size0: number;
  size1: number;
  color: Color;
  /** Peak opacity (normal blending) or brightness (additive). */
  alpha?: number;
  /** m/s^2 downward (negative floats up). */
  gravity?: number;
  /** 1/s velocity damping. */
  drag?: number;
}

/**
 * A pool of camera-facing soft particles (render only, M12): one instanced mesh, one draw
 * call, all state in typed arrays, no allocations per frame. Dust uses normal blending,
 * light (sparks, flashes, swirls) additive blending.
 */
export class ParticlePool {
  private readonly mesh: InstancedMesh;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array;
  private readonly physics: Float32Array;
  private readonly peak: Float32Array;
  private readonly colors: InstancedBufferAttribute;
  private readonly alphas: InstancedBufferAttribute;
  private next = 0;
  private readonly m = new Matrix4();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly q = new Quaternion();
  private readonly zero = new Matrix4().makeScale(0, 0, 0);

  constructor(
    scene: Scene,
    readonly capacity: number,
    blending: Blending,
  ) {
    const geometry = new PlaneGeometry(1, 1);
    this.colors = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.alphas = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    geometry.setAttribute('aColor', this.colors);
    geometry.setAttribute('aAlpha', this.alphas);
    const material = new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending,
      // The shader outputs premultiplied color, so neither blend mode multiplies by alpha again.
      premultipliedAlpha: true,
    });
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, this.zero);
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.age = new Float32Array(capacity).fill(Infinity);
    this.life = new Float32Array(capacity).fill(1);
    this.size = new Float32Array(capacity * 2);
    this.physics = new Float32Array(capacity * 2);
    this.peak = new Float32Array(capacity);
    scene.add(this.mesh);
  }

  /** Living particles (tests, budgets). */
  get active(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++)
      if ((this.age[i] as number) < (this.life[i] as number)) n++;
    return n;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, o: EmitOptions): void {
    // A full pool reuses the oldest slot: effects never fail, old dust just ends early.
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = o.life;
    this.size[i * 2] = o.size0;
    this.size[i * 2 + 1] = o.size1;
    this.physics[i * 2] = o.gravity ?? 0;
    this.physics[i * 2 + 1] = o.drag ?? 0;
    this.peak[i] = o.alpha ?? 1;
    this.colors.setXYZ(i, o.color.r, o.color.g, o.color.b);
    this.colors.needsUpdate = true;
  }

  update(dt: number, camera: Camera): void {
    // Billboards: every particle faces the camera.
    this.q.copy(camera.quaternion);
    for (let i = 0; i < this.capacity; i++) {
      const age = (this.age[i] as number) + dt;
      this.age[i] = age;
      const life = this.life[i] as number;
      if (age >= life) {
        if (age - dt < life) this.mesh.setMatrixAt(i, this.zero);
        this.alphas.setX(i, 0);
        continue;
      }
      const o = i * 3;
      const drag = Math.exp(-(this.physics[i * 2 + 1] as number) * dt);
      this.vel[o] = (this.vel[o] as number) * drag;
      this.vel[o + 1] = (this.vel[o + 1] as number) * drag - (this.physics[i * 2] as number) * dt;
      this.vel[o + 2] = (this.vel[o + 2] as number) * drag;
      this.pos[o] = (this.pos[o] as number) + (this.vel[o] as number) * dt;
      this.pos[o + 1] = (this.pos[o + 1] as number) + (this.vel[o + 1] as number) * dt;
      this.pos[o + 2] = (this.pos[o + 2] as number) + (this.vel[o + 2] as number) * dt;
      const t = age / life;
      const size =
        (this.size[i * 2] as number) +
        ((this.size[i * 2 + 1] as number) - (this.size[i * 2] as number)) * t;
      this.p.set(this.pos[o] as number, this.pos[o + 1] as number, this.pos[o + 2] as number);
      this.s.set(size, size, size);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
      // Quick fade-in, long fade-out.
      const fade = Math.min(1, t * 8) * (1 - t) * (1 - t);
      this.alphas.setX(i, (this.peak[i] as number) * fade);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.alphas.needsUpdate = true;
  }
}

export function createDustPool(scene: Scene, capacity = 220): ParticlePool {
  return new ParticlePool(scene, capacity, NormalBlending);
}

export function createLightPool(scene: Scene, capacity = 260): ParticlePool {
  return new ParticlePool(scene, capacity, AdditiveBlending);
}
