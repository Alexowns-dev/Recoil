import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  ShaderMaterial,
  Vector3,
  type Camera,
  type Scene,
} from 'three';
import type { Vec3 } from '../sim/types';

const MAX_BEAMS = 24;
/** s a beam stays. */
const LIFE = 0.16;
/** m: half width at the muzzle and at the far end (the beam widens a little). */
const WIDTH_START = 0.035;
const WIDTH_END = 0.09;

const vertex = /* glsl */ `
  attribute vec2 aSide;
  attribute vec3 aColor;
  varying vec2 vSide;
  varying vec3 vColor;
  void main() {
    vSide = aSide;
    vColor = aColor;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;
const fragment = /* glsl */ `
  varying vec2 vSide;
  varying vec3 vColor;
  void main() {
    // vSide.x: -1..1 across the beam, vSide.y: brightness along it (fades with age).
    float d = abs(vSide.x);
    float core = 1.0 - smoothstep(0.0, 0.28, d);
    float glow = (1.0 - d) * (1.0 - d) * 0.55;
    vec3 c = (vColor * glow + vec3(1.0, 0.97, 0.9) * core) * vSide.y;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Shot beams (M12): camera-facing ribbons with a white-hot core and a colored glow, all
 * in one dynamic mesh (one draw call). Additive, so fading = darkening.
 */
export class Beams {
  private readonly geometry = new BufferGeometry();
  private readonly positions = new Float32Array(MAX_BEAMS * 4 * 3);
  private readonly sides = new Float32Array(MAX_BEAMS * 4 * 2);
  private readonly colors = new Float32Array(MAX_BEAMS * 4 * 3);
  private readonly start = new Float32Array(MAX_BEAMS * 3);
  private readonly end = new Float32Array(MAX_BEAMS * 3);
  private readonly age = new Float32Array(MAX_BEAMS).fill(Infinity);
  /** Per beam: width, brightness and life scale (SMG tracers are thin, sniper ones fat). */
  private readonly weight = new Float32Array(MAX_BEAMS).fill(1);
  private next = 0;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly dir = new Vector3();
  private readonly toCam = new Vector3();
  private readonly side = new Vector3();

  constructor(scene: Scene) {
    const indices = new Uint16Array(MAX_BEAMS * 6);
    for (let i = 0; i < MAX_BEAMS; i++) {
      const v = i * 4;
      indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
      this.sides.set([-1, 0, 1, 0, 1, 0, -1, 0], i * 8);
    }
    this.geometry.setIndex(new BufferAttribute(indices, 1));
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aSide', new BufferAttribute(this.sides, 2));
    this.geometry.setAttribute('aColor', new BufferAttribute(this.colors, 3));
    const mesh = new Mesh(
      this.geometry,
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
  }

  spawn(from: Readonly<Vec3>, to: Readonly<Vec3>, color: Color, weight = 1): void {
    const i = this.next;
    this.next = (i + 1) % MAX_BEAMS;
    this.weight[i] = weight;
    this.start.set([from.x, from.y, from.z], i * 3);
    this.end.set([to.x, to.y, to.z], i * 3);
    this.age[i] = 0;
    for (let k = 0; k < 4; k++) this.colors.set([color.r, color.g, color.b], (i * 4 + k) * 3);
    (this.geometry.getAttribute('aColor') as BufferAttribute).needsUpdate = true;
  }

  update(dt: number, camera: Camera): void {
    const cam = camera.position;
    for (let i = 0; i < MAX_BEAMS; i++) {
      const age = (this.age[i] as number) + dt;
      this.age[i] = age;
      const weight = this.weight[i] as number;
      const fade = Math.max(0, 1 - age / (LIFE * (0.5 + 0.5 * weight)));
      const p = this.positions;
      const o = i * 12;
      if (fade <= 0) {
        p.fill(0, o, o + 12);
        continue;
      }
      this.a.fromArray(this.start, i * 3);
      this.b.fromArray(this.end, i * 3);
      this.dir.subVectors(this.b, this.a).normalize();
      // Side vector perpendicular to the beam and to the view: the ribbon faces the camera.
      this.toCam.subVectors(cam, this.a);
      this.side.crossVectors(this.dir, this.toCam).normalize();
      const w0 = WIDTH_START * (0.6 + 0.4 * fade) * weight;
      const w1 = WIDTH_END * (0.6 + 0.4 * fade) * weight;
      p[o] = this.a.x - this.side.x * w0;
      p[o + 1] = this.a.y - this.side.y * w0;
      p[o + 2] = this.a.z - this.side.z * w0;
      p[o + 3] = this.a.x + this.side.x * w0;
      p[o + 4] = this.a.y + this.side.y * w0;
      p[o + 5] = this.a.z + this.side.z * w0;
      p[o + 6] = this.b.x + this.side.x * w1;
      p[o + 7] = this.b.y + this.side.y * w1;
      p[o + 8] = this.b.z + this.side.z * w1;
      p[o + 9] = this.b.x - this.side.x * w1;
      p[o + 10] = this.b.y - this.side.y * w1;
      p[o + 11] = this.b.z - this.side.z * w1;
      // Dim at the muzzle, bright at the target end.
      const s = this.sides;
      const bright = fade * Math.min(1, 0.45 + 0.55 * weight);
      s[i * 8 + 1] = bright * 0.35;
      s[i * 8 + 3] = bright * 0.35;
      s[i * 8 + 5] = bright;
      s[i * 8 + 7] = bright;
    }
    (this.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aSide') as BufferAttribute).needsUpdate = true;
  }
}
