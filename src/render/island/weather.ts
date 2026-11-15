import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Scene,
} from 'three';
import type { Atmosphere } from '../scene';

/** Storm colors: a slate sky, a grey horizon, the light under it. */
const STORM_TOP = new Color(0x56606a);
const STORM_HORIZON = new Color(0x89919a);
const STORM_SKYLIGHT = new Color(0xa9b6c4);
/** Exposure at the storm's height (1 = as the map's own light). */
const DARK = 0.7;
/** m: the box of rain around the camera, and how fast drops fall (m/s). */
const RAIN_BOX = 44;
const RAIN_HEIGHT = 24;
const RAIN_SPEED = 15;
/** Segments of a lightning bolt. */
const BOLT = 22;

const rainVertex = /* glsl */ `
  attribute vec3 aOffset;
  uniform vec3 uCamera;
  uniform float uTime;
  uniform float uAmount;
  varying float vAlpha;
  void main() {
    vec3 box = vec3(${RAIN_BOX.toFixed(1)}, ${RAIN_HEIGHT.toFixed(1)}, ${RAIN_BOX.toFixed(1)});
    vec3 p = aOffset * box;
    p.y -= uTime * ${RAIN_SPEED.toFixed(1)};
    p.x -= uTime * 1.6;
    // The drops wrap around the camera: always a box of rain around it.
    p = mod(p - uCamera + box * 0.5, box) + uCamera - box * 0.5;
    vec3 toCam = normalize(vec3(uCamera.x - p.x, 0.0, uCamera.z - p.z) + vec3(1e-4));
    vec3 right = vec3(toCam.z, 0.0, -toCam.x);
    vec3 fall = normalize(vec3(-0.1, -1.0, 0.0));
    vec3 world = p + right * position.x * 0.02 - fall * position.y * 0.6;
    float d = length(world - uCamera);
    vAlpha = smoothstep(0.8, 2.5, d) * (1.0 - smoothstep(12.0, 21.0, d));
    // Light rain: only some of the drops.
    vAlpha *= step(fract(aOffset.z * 97.31), uAmount);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const rainFragment = /* glsl */ `
  varying float vAlpha;
  void main() {
    float a = vAlpha * 0.32;
    if (a <= 0.003) discard;
    gl_FragColor = vec4(vec3(0.78, 0.84, 0.9) * a, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * The storm's look (island life, render only): the light and sky go grey and darker, rain
 * falls around the camera (one instanced draw, the drops wrap around it in the shader;
 * none indoors), lightning strikes with a flash. The map's own light comes back exactly
 * when the storm is over.
 */
export class Weather {
  private readonly rain: Mesh;
  private readonly rainUniforms = {
    uCamera: { value: new Vector3() },
    uTime: { value: 0 },
    uAmount: { value: 0 },
  };
  private readonly bolt: Mesh;
  private readonly boltPos: Float32Array;
  private readonly boltMaterial: MeshBasicMaterial;
  private boltAt = -1e9;
  private flash = 0;
  /** The map's own values, put back exactly when the storm is over. */
  private readonly base: {
    exposure: number;
    top: Color | null;
    horizon: Color | null;
    sun: Color | null;
    sunLight: Color | null;
    skyLight: Color | null;
    fog: Color | null;
  };
  private shown = 0;

  constructor(
    scene: Scene,
    private readonly air: Atmosphere,
    drops: number,
  ) {
    const u = air.level.uniforms;
    const color = (v: unknown): Color | null => (v instanceof Color ? v.clone() : null);
    this.base = {
      exposure: air.renderer.toneMappingExposure,
      top: air.sky?.top.clone() ?? null,
      horizon: air.sky?.horizon.clone() ?? null,
      sun: air.sky?.sun.clone() ?? null,
      sunLight: color(u.uSunColor?.value),
      skyLight: color(u.uSkyLight?.value),
      fog: color(u.uFogColor?.value),
    };
    const quad = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    const offsets = new Float32Array(drops * 3);
    for (let i = 0; i < offsets.length; i++) offsets[i] = Math.random();
    geometry.setAttribute('aOffset', new InstancedBufferAttribute(offsets, 3));
    geometry.instanceCount = drops;
    this.rain = new Mesh(
      geometry,
      new ShaderMaterial({
        vertexShader: rainVertex,
        fragmentShader: rainFragment,
        uniforms: this.rainUniforms,
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
      }),
    );
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 3;
    this.rain.visible = false;
    this.boltPos = new Float32Array(BOLT * 2 * 3);
    const boltGeometry = new BufferGeometry();
    boltGeometry.setAttribute('position', new BufferAttribute(this.boltPos, 3));
    const index: number[] = [];
    for (let i = 0; i < BOLT - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    boltGeometry.setIndex(index);
    this.boltMaterial = new MeshBasicMaterial({
      color: 0xe4ecff,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.bolt = new Mesh(boltGeometry, this.boltMaterial);
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    scene.add(this.rain, this.bolt);
  }

  /**
   * A bolt from the clouds down to (x, y, z), a jagged ribbon facing the camera at
   * (cx, cz), with a flash of light.
   */
  strike(x: number, y: number, z: number, cx: number, cz: number, now: number): void {
    const top = 260;
    const dx = cx - x;
    const dz = cz - z;
    const len = Math.hypot(dx, dz) || 1;
    // Sideways (screen) direction and the ribbon's width, wider far away so it reads.
    const sx = -dz / len;
    const sz = dx / len;
    const width = 0.5 + len * 0.004;
    let px = x + (Math.random() - 0.5) * 60;
    let pz = z + (Math.random() - 0.5) * 60;
    for (let i = 0; i < BOLT; i++) {
      const k = i / (BOLT - 1);
      const py = top + (y - top) * k;
      // Zigzag toward the target, settling on it at the end.
      px += (x - px) * (k * 0.5) + (Math.random() - 0.5) * 9 * (1 - k);
      pz += (z - pz) * (k * 0.5) + (Math.random() - 0.5) * 9 * (1 - k);
      const bx = i === BOLT - 1 ? x : px;
      const bz = i === BOLT - 1 ? z : pz;
      const o = i * 6;
      this.boltPos[o] = bx - sx * width;
      this.boltPos[o + 1] = py;
      this.boltPos[o + 2] = bz - sz * width;
      this.boltPos[o + 3] = bx + sx * width;
      this.boltPos[o + 4] = py;
      this.boltPos[o + 5] = bz + sz * width;
    }
    (this.bolt.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true;
    this.bolt.geometry.computeBoundingSphere();
    this.boltAt = now;
  }

  /**
   * Per frame. `amount` 0..1: how much storm; `outdoors` 0..1: the camera is under the open
   * sky (no rain indoors).
   */
  update(now: number, dt: number, amount: number, outdoors: number, camera: Vector3): void {
    // The flash: two flickers in a quarter second after a strike.
    const since = now - this.boltAt;
    const flicker = since < 0.08 ? 1 : since < 0.14 ? 0.25 : since < 0.22 ? 0.8 : 0;
    this.flash = Math.max(flicker, this.flash - dt * 4);
    this.bolt.visible = flicker > 0;
    this.boltMaterial.opacity = flicker;
    this.rain.visible = amount * outdoors > 0.01;
    this.rainUniforms.uAmount.value = Math.min(1, amount * 1.2) * outdoors;
    this.rainUniforms.uTime.value = now;
    this.rainUniforms.uCamera.value.copy(camera);
    const k = amount * amount * (3 - 2 * amount);
    const light = k + this.flash * 0.001;
    if (light === 0 && this.shown === 0) return;
    this.shown = light;
    this.apply(k, this.flash * amount);
  }

  private apply(k: number, flash: number): void {
    const b = this.base;
    const u = this.air.level.uniforms;
    this.air.renderer.toneMappingExposure = b.exposure * (1 - (1 - DARK) * k + flash * 0.9);
    const sky = this.air.sky;
    if (sky && b.top && b.horizon && b.sun) {
      sky.top.copy(b.top).lerp(STORM_TOP, 0.85 * k);
      sky.horizon.copy(b.horizon).lerp(STORM_HORIZON, 0.75 * k);
      sky.sun.copy(b.sun).multiplyScalar(1 - 0.92 * k);
    }
    if (b.sunLight) (u.uSunColor?.value as Color).copy(b.sunLight).multiplyScalar(1 - 0.6 * k);
    if (b.skyLight) {
      (u.uSkyLight?.value as Color)
        .copy(b.skyLight)
        .lerp(STORM_SKYLIGHT, 0.6 * k)
        .multiplyScalar(1 + flash * 1.5);
    }
    if (b.fog && b.horizon) (u.uFogColor?.value as Color).copy(b.fog).lerp(STORM_HORIZON, 0.7 * k);
  }
}
