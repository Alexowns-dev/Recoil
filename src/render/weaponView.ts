import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  type Camera,
  type WebGLRenderer,
} from 'three';
import { activeStyle } from './style';

const BASE = new Vector3(0.21, -0.2, -0.58);
const SCALE = 0.75;
/** Muzzle in main-camera space, used as the visual start of the player's tracers. */
const MUZZLE_VIEW = new Vector3(0.17, -0.15, -0.9);
/** Recoil animation decay time constant (s). */
const KICK_TAU = 0.07;
const CORE_EMPTY = new Color(0x3a4048);

/**
 * First-person weapon, drawn in its own pass after clearing depth, so it never
 * clips into walls. The recoil animation is visual only; the view never moves.
 */
export class WeaponView {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.01, 5);
  private readonly root = new Group();
  private readonly coreFull = new Color(activeStyle().weapon.core);
  private readonly coreMaterial = new MeshBasicMaterial({ color: this.coreFull.clone() });
  private kick = 0;

  constructor() {
    const { weapon } = activeStyle();
    const dark = new MeshLambertMaterial({ color: weapon.dark });
    const light = new MeshLambertMaterial({ color: weapon.light });

    const body = new Mesh(new BoxGeometry(0.09, 0.11, 0.36), light);
    const grip = new Mesh(new BoxGeometry(0.06, 0.13, 0.07), dark);
    grip.position.set(0, -0.1, 0.1);
    grip.rotation.x = -0.25;
    const barrel = new Mesh(new CylinderGeometry(0.03, 0.036, 0.26, 12), dark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.015, -0.29);
    const core = new Mesh(new BoxGeometry(0.095, 0.03, 0.2), this.coreMaterial);
    core.position.set(0, 0.04, -0.02);

    this.root.add(body, grip, barrel, core);
    this.root.position.copy(BASE);
    this.root.scale.setScalar(SCALE);
    this.scene.add(this.root);
    this.scene.add(new HemisphereLight(0xffffff, 0x6b717a, 2.2));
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
  }

  update(dtSeconds: number, charges: number, maxCharges: number): void {
    this.kick *= Math.exp(-dtSeconds / KICK_TAU);
    this.root.position.set(BASE.x, BASE.y + this.kick * 0.015, BASE.z + this.kick * 0.09);
    this.root.rotation.x = this.kick * 0.2;
    // The glowing core shows the kick charges at a glance.
    const fill = maxCharges > 0 ? charges / maxCharges : 0;
    this.coreMaterial.color.copy(CORE_EMPTY).lerp(this.coreFull, fill);
  }

  render(renderer: WebGLRenderer): void {
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  /** World position of the muzzle as seen from `mainCamera`. */
  muzzleWorld(mainCamera: Camera, out: Vector3): Vector3 {
    return out.copy(MUZZLE_VIEW).applyMatrix4(mainCamera.matrixWorld);
  }
}
