import { HOLSTER_TIME, switchPose, type SwitchPose } from './switchPose';
import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  Vector3,
  type Camera,
  type OctahedronGeometry,
  type MeshBasicMaterial,
  type WebGLRenderer,
  type Texture,
} from 'three';
import { WeaponId } from '../sim/config';
import { Casings } from './casings';
import { animateSkin, createGunModels, type GunLook, type GunModel } from './gunModels';
import { skinClock } from './skinShader';
import { activeStyle } from './style';
import { KnifeMotion } from './knifeMotion';
import { poseReload, type ReloadPose } from './reloadMotion';
import { SupplyView } from './supplyView';

/** Hip position of the gun in view space, and its scale (M19: smaller, hands in view). */
/** s the gun takes to come up after a respawn. */
const SPAWN_DRAW_TIME = 0.4;
const BASE = new Vector3(0.19, -0.165, -0.55);
const SCALE = 0.66;
/** rad: from the hip the gun turns a little toward the center of the screen. */
const HIP_YAW = 0.07;
/** How far in front of the eye beams start. */
const MUZZLE_DISTANCE = 0.9;
/** Recoil animation decay time constant (s). */
const KICK_TAU = 0.07;
const CORE_EMPTY = new Color(0x3a3530);
const CRYSTAL_DIM = new Color(0x4a3f33);
const WHITE = new Color(0xffffff);
/** s the muzzle flash shows. */
const FLASH_TIME = 0.055;
/** s a refilled charge crystal pops. */
const POP_TIME = 0.3;
const SWAY_TAU = 0.09;
const LOWER_TAU = 0.12;
/** s for the SMG's heat core to cool down. */
const HEAT_TAU = 0.5;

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
    #include <tonemapping_fragment>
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
  /** Held gun (`WeaponId`, M16). */
  weapon: number;
  /** 0 hip .. 1 aimed down sights (smoothed). */
  ads: number;
  /** The sniper scope overlay is up (the model hides behind it). */
  scoped: boolean;
  /** 1 just selected .. 0 ready; and 1 reload started .. 0 done (0 when not reloading). */
  switching: number;
  /** s a switch to the held gun takes (its `switchTime`). */
  switchTime: number;
  reloading: number;
  /** Battle Royale supply in use (-1: none) and its progress 0..1 (v4 M37 playtest). */
  supply: number;
  supplyProgress: number;
}

/**
 * First-person guns (M12, three of them since M16), drawn in their own pass after clearing
 * depth, so they never clip into walls. Sway, bob, the sprint pose, aiming down sights,
 * raising after a switch, the reload tilt, recoil kick and muzzle flash are visual only;
 * the view never moves. Crystals show the kick charges, the SMG's core its heat.
 */
export class WeaponView {
  private readonly scene = new Scene();
  private readonly casings: Casings;
  private readonly portAt = new Vector3();
  private readonly camera = new PerspectiveCamera(60, 1, 0.01, 5);
  private readonly root = new Group();
  private models: GunModel[];
  private model: GunModel;
  private coreFull: Color;
  private readonly flash: Mesh<PlaneGeometry, ShaderMaterial>;
  private kick = 0;
  private heat = 0;
  private readonly knifeMotion = new KnifeMotion();
  private flashAge = Infinity;
  private readonly popAge = [Infinity, Infinity];
  private lastCharges = -1;
  private lastYaw = 0;
  private lastPitch = 0;
  private swayX = 0;
  private swayY = 0;
  private lower = 0;
  /** 0 gun in hand .. 1 stowed for a supply. */
  private stow = 0;
  private readonly supplies: SupplyView;
  private bobPhase = 0;
  private bobAmount = 0;
  /** The gun coming in while the old one is still going down (null: none). */
  private incoming: GunModel | null = null;
  private holsterAge = HOLSTER_TIME;
  /** s since the gun was drawn on a respawn (Infinity: not drawing). */
  private drawAge = Infinity;
  private readonly switchPose: SwitchPose = { x: 0, y: 0, pitch: 0, yaw: 0, roll: 0 };
  private readonly reloadPose: ReloadPose = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };
  /** The view's down in model space (last frame's pose), for falling magazines. */
  private readonly down = new Vector3(0, -1, 0);
  private readonly invRoot = new Quaternion();
  private readonly ndc = new Vector3();
  private readonly ray = new Vector3();
  private readonly pos = new Vector3();

  /** Animated skins (M22, Aurora) recolor their gun every frame; one flag per gun. */
  private readonly animated: readonly boolean[];
  private readonly cores: Color[];
  private time = 0;

  /** One look per gun (locker milestone); missing ones take the style's own colors. */
  constructor(looks: readonly GunLook[] = [], animated: readonly boolean[] = []) {
    const plain: GunLook = { colors: activeStyle().weapon, pattern: 'none' };
    const all = [0, 1, 2, 3].map((i) => looks[i] ?? plain);
    this.animated = all.map((_, i) => animated[i] ?? false);
    this.cores = all.map((l) => new Color(l.colors.core));
    this.coreFull = new Color((this.cores[0] as Color).getHex());
    this.models = createGunModels(all);
    this.model = this.models[WeaponId.pistol] as GunModel;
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
    this.flash.visible = false;
    this.show(this.model);

    this.root.scale.setScalar(SCALE);
    this.scene.add(this.root);
    this.casings = new Casings(this.scene, SCALE);
    this.supplies = new SupplyView(this.scene);
    // v2 M23: the sky environment (setEnvironment) lights it too; less hemisphere.
    this.scene.add(new HemisphereLight(0xfff4e0, 0x6b6157, 1.0));
    const key = new DirectionalLight(0xffffff, 1.7);
    key.position.set(-0.5, 1, 0.8);
    this.scene.add(key);
  }

  private show(model: GunModel): void {
    this.root.remove(this.model.group);
    this.model = model;
    // The held gun's core color drives the core, crystals and flash.
    const core = this.cores[this.models.indexOf(model)];
    if (core) {
      this.coreFull.copy(core);
      const uColor = this.flash.material.uniforms.uColor;
      if (uColor) (uColor.value as Color).copy(core);
    }
    if (model.knifeWrist) this.knifeMotion.draw();
    if (model.frontSightY !== undefined) {
      model.adsOffset.y = -model.frontSightY * model.group.scale.y * SCALE;
    }
    model.group.add(this.flash);
    this.flash.position.copy(model.muzzle);
    this.root.add(model.group);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  onFire(secondary = false): void {
    if (this.model.knifeWrist) {
      this.knifeMotion.strike(secondary);
      return;
    }
    this.kick = Math.min(2, this.kick + this.model.kick);
    this.heat = Math.min(1, this.heat + 0.06);
    const port = this.model.port;
    if (port) {
      this.portAt.copy(port);
      this.model.group.localToWorld(this.portAt);
      this.casings.eject(this.portAt, this.model.kick > 1.5 ? 1.3 : 1);
    }
    this.flashAge = 0;
    this.flash.rotation.z = Math.random() * Math.PI;
  }

  /** Draws the gun as on a switch (v3 M29: after a respawn). */
  drawIn(): void {
    this.drawAge = 0;
    if (this.model.knifeWrist) this.knifeMotion.draw();
  }

  update(dt: number, m: WeaponMotion): void {
    // A switch: the old gun goes down first (render only), then the new one comes up.
    const next = this.models[m.weapon];
    if (next && next !== this.model && next !== this.incoming) {
      this.incoming = next;
      this.holsterAge = m.switching > 0 ? 0 : HOLSTER_TIME;
    }
    this.holsterAge += dt;
    const holstering = this.incoming !== null && this.holsterAge < HOLSTER_TIME;
    if (this.incoming && !holstering) {
      this.show(this.incoming);
      this.incoming = null;
    }
    const model = this.model;
    this.time += dt;
    this.casings.update(dt);
    skinClock.time.value = this.time;
    skinClock.heat.value = this.heat;
    if (this.animated[this.models.indexOf(model)]) {
      this.coreFull.copy(animateSkin(model, this.time));
      const uColor = this.flash.material.uniforms.uColor;
      if (uColor) (uColor.value as Color).copy(this.coreFull);
    }
    this.kick *= Math.exp(-dt / KICK_TAU);
    this.heat *= Math.exp(-dt / HEAT_TAU);

    // Sway: the weapon trails the view a little when turning (less while aiming).
    let dYaw = m.yaw - this.lastYaw;
    if (dYaw > Math.PI) dYaw -= 2 * Math.PI;
    else if (dYaw < -Math.PI) dYaw += 2 * Math.PI;
    const dPitch = m.pitch - this.lastPitch;
    this.lastYaw = m.yaw;
    this.lastPitch = m.pitch;
    const rate = dt > 0 ? 1 / dt : 0;
    const k = 1 - Math.exp(-dt / SWAY_TAU);
    const hip = 1 - m.ads;
    const targetX = Math.max(-0.035, Math.min(0.035, dYaw * rate * 0.006)) * (0.3 + 0.7 * hip);
    const targetY = Math.max(-0.03, Math.min(0.03, -dPitch * rate * 0.005)) * (0.3 + 0.7 * hip);
    this.swayX += (targetX - this.swayX) * k;
    this.swayY += (targetY - this.swayY) * k;

    // Bob while running, and the lowered sprint pose.
    const moving = m.onGround && m.speed > 0.5;
    this.bobAmount += ((moving ? Math.min(1, m.speed / m.sprintSpeed) : 0) - this.bobAmount) * k;
    // One bob cycle per two steps (stride as in the figure animation): a figure eight.
    if (moving)
      this.bobPhase = (this.bobPhase + (m.speed * dt * 2 * Math.PI) / 2.4) % (2 * Math.PI);
    const sprint =
      m.onGround && m.sprinting && m.ads === 0
        ? Math.max(0, Math.min(1, (m.speed - m.walkSpeed) / (m.sprintSpeed - m.walkSpeed)))
        : 0;
    this.lower += (sprint - this.lower) * (1 - Math.exp(-dt / LOWER_TAU));
    const bob = this.bobAmount * (0.25 + 0.75 * hip);
    const bobX = Math.sin(this.bobPhase) * 0.009 * bob;
    const bobY = -(0.5 - 0.5 * Math.cos(2 * this.bobPhase)) * 0.009 * bob;

    // The switch (holster, then draw), and the reload: down, tilted, back up.
    const pose = this.switchPose;
    this.drawAge += dt;
    if (holstering) switchPose('holster', this.holsterAge / HOLSTER_TIME, pose);
    else if (m.switching <= 0 && this.drawAge < SPAWN_DRAW_TIME) {
      switchPose('draw', this.drawAge / SPAWN_DRAW_TIME, pose);
    } else {
      // The draw takes what is left of the switch time after the holster.
      const total = Math.max(0.05, m.switchTime - HOLSTER_TIME);
      const left = m.switching * m.switchTime;
      switchPose('draw', m.switching > 0 ? 1 - Math.min(1, left / total) : 1, pose);
    }
    // The magazine change (reload milestone): tilt, magazine out, new one in, slide or bolt.
    const reload = this.reloadPose;
    if (model.reload) poseReload(model.reload, m.reloading, this.down, reload);
    else reload.x = reload.y = reload.z = reload.pitch = reload.yaw = reload.roll = 0;
    // A supply in use: the gun goes down out of view, the hands take over.
    this.stow += ((m.supply >= 0 ? 1 : 0) - this.stow) * (1 - Math.exp(-dt / 0.07));
    this.supplies.update(dt, m.supply, m.supplyProgress);

    // Hip and aimed positions blend; kick pushes back along the view.
    const a = this.pos.copy(BASE).lerp(model.adsOffset, m.ads);
    this.root.position.set(
      a.x + this.swayX + bobX + this.lower * 0.02 * hip + reload.x + pose.x,
      a.y +
        this.swayY +
        bobY +
        this.kick * 0.015 * (0.4 + 0.6 * hip) -
        this.lower * 0.045 +
        pose.y +
        reload.y -
        this.stow * 0.32,
      a.z + this.kick * 0.09 * (0.5 + 0.5 * hip) + reload.z,
    );
    this.root.rotation.set(
      this.kick * 0.2 * (0.35 + 0.65 * hip) -
        this.lower * 0.35 +
        pose.pitch +
        reload.pitch -
        this.stow * 0.9,
      this.lower * 0.25 + HIP_YAW * hip + pose.yaw + reload.yaw,
      -this.swayX * 2 * hip + this.lower * 0.2 + reload.roll + pose.roll,
    );
    this.invRoot.setFromEuler(this.root.rotation).invert();
    this.down.set(0, -1, 0).applyQuaternion(this.invRoot);
    if (model.knifeWrist && model.knifeFlip && model.knifeFingers) {
      this.knifeMotion.update(
        dt,
        model.knifeWrist,
        model.knifeFlip,
        model.knifeFingers,
        model.knifeSleeve,
      );
    }
    // A fully scoped sniper is the scope overlay, not a model.
    this.root.visible = !m.scoped && this.stow < 0.97;

    // The core shows the charges (SMG: its heat); each crystal is one charge and pops when
    // it refills.
    const fill =
      model.crystals.length > 0
        ? m.maxCharges > 0
          ? m.charges / m.maxCharges
          : 0
        : 0.3 + 0.7 * this.heat;
    model.coreMaterial.color.copy(CORE_EMPTY).lerp(this.coreFull, fill);
    if (this.lastCharges >= 0 && m.charges > this.lastCharges) {
      for (let i = this.lastCharges; i < m.charges && i < 2; i++) this.popAge[i] = 0;
    }
    this.lastCharges = m.charges;
    for (let i = 0; i < model.crystals.length; i++) {
      const c = model.crystals[i] as Mesh<OctahedronGeometry, MeshBasicMaterial>;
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
    this.flash.scale.setScalar((0.7 + 0.6 * flash) * (0.6 + 0.4 * model.kick));
  }

  /**
   * Compiles every gun's shaders now (v2 M23): otherwise the first shot, casing or weapon
   * switch stalls a frame while the GPU builds the program.
   */
  precompile(renderer: WebGLRenderer): void {
    const held = this.model;
    for (const model of this.models) if (model !== held) this.root.add(model.group);
    this.casings.setVisible(true);
    this.flash.visible = true;
    this.supplies.setAllVisible(true);
    renderer.compile(this.scene, this.camera);
    this.supplies.setAllVisible(false);
    for (const model of this.models) if (model !== held) this.root.remove(model.group);
    this.casings.setVisible(false);
    this.flash.visible = false;
  }

  /** The arena's prefiltered sky light (reflections on metal, colored ambient). */
  setEnvironment(texture: Texture): void {
    this.scene.environment = texture;
  }

  render(renderer: WebGLRenderer): void {
    if (!this.root.visible && this.stow < 0.5) return;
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
    this.ndc.copy(this.model.muzzle);
    this.model.group.localToWorld(this.ndc);
    this.ndc.project(this.camera);
    out.set(this.ndc.x, this.ndc.y, 0.5).unproject(mainCamera);
    const eye = mainCamera.position;
    this.ray.subVectors(out, eye).normalize();
    return out.copy(eye).addScaledVector(this.ray, MUZZLE_DISTANCE);
  }
}
