import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  type Camera,
  type WebGLRenderer,
} from 'three';
import { activeStyle } from './style';

const BASE = new Vector3(0.21, -0.2, -0.58);
const SCALE = 0.75;
/** Muzzle in the weapon model, and how far in front of the eye beams start. */
const MUZZLE_LOCAL = new Vector3(0, 0.012, -0.46);
const MUZZLE_DISTANCE = 0.9;
/** Recoil animation decay time constant (s). */
const KICK_TAU = 0.07;
const CORE_EMPTY = new Color(0x3a3530);
const CRYSTAL_DIM = new Color(0x4a3f33);
/** s the muzzle flash shows. */
const FLASH_TIME = 0.055;
/** s a refilled charge crystal pops. */
const POP_TIME = 0.3;
const SWAY_TAU = 0.09;
const LOWER_TAU = 0.12;

const flashVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const flashFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    // A soft disc with a four-pointed star through it.
    float star = max(0.0, 1.0 - abs(p.x * p.y) * 18.0) * (1.0 - r);
    float a = (max(0.0, 1.0 - r) * 0.7 + star) * uAlpha;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.5) * a, a);
    #include <colorspace_fragment>
  }
`;

export interface WeaponMotion {
  charges: number;
  maxCharges: number;
  /** The view's yaw and pitch (radians), for the sway. */
  yaw: number;
  pitch: number;
  /** Horizontal speed (m/s) and whether it is on the ground, for bob and sprint pose. */
  speed: number;
  onGround: boolean;
  /** Sprint held (the weapon only lowers for a real sprint, not for recoil speed). */
  sprinting: boolean;
  walkSpeed: number;
  sprintSpeed: number;
}

/**
 * First-person weapon (the "artifact", M12), drawn in its own pass after clearing depth,
 * so it never clips into walls. Dark stone with brass rings; a golden core and two
 * crystals show the kick charges. Sway, bob, sprint pose, recoil kick and muzzle flash
 * are visual only; the view never moves.
 */
export class WeaponView {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.01, 5);
  private readonly root = new Group();
  private readonly model = new Group();
  private readonly coreFull: Color;
  private readonly coreMaterial: MeshBasicMaterial;
  private readonly crystals: Mesh<OctahedronGeometry, MeshBasicMaterial>[] = [];
  private readonly flash: Mesh<PlaneGeometry, ShaderMaterial>;
  private kick = 0;
  private flashAge = Infinity;
  private readonly popAge = [Infinity, Infinity];
  private lastCharges = -1;
  private lastYaw = 0;
  private lastPitch = 0;
  private swayX = 0;
  private swayY = 0;
  private lower = 0;
  private bobPhase = 0;
  private bobAmount = 0;
  private readonly ndc = new Vector3();
  private readonly ray = new Vector3();

  constructor() {
    const { weapon } = activeStyle();
    this.coreFull = new Color(weapon.core);
    this.coreMaterial = new MeshBasicMaterial({ color: this.coreFull.clone() });
    const stone = new MeshLambertMaterial({ color: weapon.light });
    const dark = new MeshLambertMaterial({ color: weapon.dark });
    const metal = new MeshLambertMaterial({ color: weapon.metal });

    const body = new Mesh(new BoxGeometry(0.095, 0.11, 0.34), stone);
    const cap = new Mesh(new BoxGeometry(0.1, 0.035, 0.36), dark);
    cap.position.set(0, 0.07, 0);
    const grip = new Mesh(new BoxGeometry(0.06, 0.14, 0.07), dark);
    grip.position.set(0, -0.11, 0.1);
    grip.rotation.x = -0.25;
    const barrel = new Mesh(new CylinderGeometry(0.03, 0.038, 0.28, 10), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.3);
    this.model.add(body, cap, grip, barrel);
    for (const z of [-0.21, -0.3, -0.39]) {
      const ring = new Mesh(new CylinderGeometry(0.046, 0.046, 0.022, 12), metal);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.012, z);
      this.model.add(ring);
    }
    // The core: a glowing slit along both sides.
    for (const x of [-0.049, 0.049]) {
      const core = new Mesh(new BoxGeometry(0.004, 0.03, 0.22), this.coreMaterial);
      core.position.set(x, 0.0, -0.01);
      this.model.add(core);
    }
    for (const z of [0.06, -0.06]) {
      const crystal = new Mesh(
        new OctahedronGeometry(0.017),
        new MeshBasicMaterial({ color: this.coreFull.clone() }),
      );
      crystal.position.set(0, 0.105, z);
      crystal.scale.set(0.8, 1.4, 0.8);
      this.crystals.push(crystal);
      this.model.add(crystal);
    }
    this.flash = new Mesh(
      new PlaneGeometry(0.34, 0.34),
      new ShaderMaterial({
        vertexShader: flashVertex,
        fragmentShader: flashFragment,
        uniforms: { uColor: { value: this.coreFull.clone() }, uAlpha: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.flash.position.set(0, 0.012, -0.48);
    this.flash.visible = false;
    this.model.add(this.flash);

    this.root.add(this.model);
    this.root.position.copy(BASE);
    this.root.scale.setScalar(SCALE);
    this.scene.add(this.root);
    this.scene.add(new HemisphereLight(0xfff4e0, 0x6b6157, 2.2));
    const key = new DirectionalLight(0xffffff, 1.2);
    key.position.set(-0.5, 1, 0.8);
    this.scene.add(key);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  onFire(): void {
    this.kick = 1;
    this.flashAge = 0;
    this.flash.rotation.z = Math.random() * Math.PI;
  }

  update(dt: number, m: WeaponMotion): void {
    this.kick *= Math.exp(-dt / KICK_TAU);

    // Sway: the weapon trails the view a little when turning.
    let dYaw = m.yaw - this.lastYaw;
    if (dYaw > Math.PI) dYaw -= 2 * Math.PI;
    else if (dYaw < -Math.PI) dYaw += 2 * Math.PI;
    const dPitch = m.pitch - this.lastPitch;
    this.lastYaw = m.yaw;
    this.lastPitch = m.pitch;
    const rate = dt > 0 ? 1 / dt : 0;
    const k = 1 - Math.exp(-dt / SWAY_TAU);
    const targetX = Math.max(-0.035, Math.min(0.035, dYaw * rate * 0.006));
    const targetY = Math.max(-0.03, Math.min(0.03, -dPitch * rate * 0.005));
    this.swayX += (targetX - this.swayX) * k;
    this.swayY += (targetY - this.swayY) * k;

    // Bob while running, and the lowered sprint pose.
    const moving = m.onGround && m.speed > 0.5;
    this.bobAmount += ((moving ? Math.min(1, m.speed / m.sprintSpeed) : 0) - this.bobAmount) * k;
    // One bob cycle per two steps (stride as in the figure animation): a figure eight.
    if (moving) this.bobPhase = (this.bobPhase + (m.speed * dt * 2 * Math.PI) / 2.4) % (2 * Math.PI);
    const sprint =
      m.onGround && m.sprinting
        ? Math.max(0, Math.min(1, (m.speed - m.walkSpeed) / (m.sprintSpeed - m.walkSpeed)))
        : 0;
    this.lower += (sprint - this.lower) * (1 - Math.exp(-dt / LOWER_TAU));
    const bobX = Math.sin(this.bobPhase) * 0.009 * this.bobAmount;
    const bobY = -(0.5 - 0.5 * Math.cos(2 * this.bobPhase)) * 0.009 * this.bobAmount;

    this.root.position.set(
      BASE.x + this.swayX + bobX + this.lower * 0.02,
      BASE.y + this.swayY + bobY + this.kick * 0.015 - this.lower * 0.045,
      BASE.z + this.kick * 0.09,
    );
    this.root.rotation.set(
      this.kick * 0.2 - this.lower * 0.35,
      this.lower * 0.25,
      -this.swayX * 2 + this.lower * 0.2,
    );

    // The core shows the charges; each crystal is one charge and pops when it refills.
    const fill = m.maxCharges > 0 ? m.charges / m.maxCharges : 0;
    this.coreMaterial.color.copy(CORE_EMPTY).lerp(this.coreFull, fill);
    if (this.lastCharges >= 0 && m.charges > this.lastCharges) {
      for (let i = this.lastCharges; i < m.charges && i < 2; i++) this.popAge[i] = 0;
    }
    this.lastCharges = m.charges;
    for (let i = 0; i < this.crystals.length; i++) {
      const c = this.crystals[i] as Mesh<OctahedronGeometry, MeshBasicMaterial>;
      const on = i < m.charges;
      const age = (this.popAge[i] as number) + dt;
      this.popAge[i] = age;
      const pop = Math.max(0, 1 - age / POP_TIME);
      c.material.color.copy(on ? this.coreFull : CRYSTAL_DIM).lerp(WHITE, pop * 0.7);
      const s = 1 + pop * 0.8;
      c.scale.set(0.8 * s, 1.4 * s, 0.8 * s);
      c.rotation.y += dt * (on ? 1.5 : 0.3);
    }

    this.flashAge += dt;
    const flash = Math.max(0, 1 - this.flashAge / FLASH_TIME);
    this.flash.visible = flash > 0;
    const alpha = this.flash.material.uniforms.uAlpha;
    if (alpha) alpha.value = flash;
    this.flash.scale.setScalar(0.7 + 0.6 * flash);
  }

  render(renderer: WebGLRenderer): void {
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  /**
   * A world point that appears exactly at the muzzle on screen. The weapon is drawn with
   * its own camera (narrower FOV), so its muzzle is projected to the screen and found again
   * on the main camera's ray through that pixel, `MUZZLE_DISTANCE` in front of the eye.
   */
  muzzleWorld(mainCamera: Camera, out: Vector3): Vector3 {
    this.root.updateMatrixWorld();
    this.ndc.copy(MUZZLE_LOCAL);
    this.model.localToWorld(this.ndc);
    this.ndc.project(this.camera);
    out.set(this.ndc.x, this.ndc.y, 0.5).unproject(mainCamera);
    const eye = mainCamera.position;
    this.ray.subVectors(out, eye).normalize();
    return out.copy(eye).addScaledVector(this.ray, MUZZLE_DISTANCE);
  }
}

const WHITE = new Color(0xffffff);
