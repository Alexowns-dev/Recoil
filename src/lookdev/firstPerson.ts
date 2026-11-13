import {
  AdditiveBlending,
  CanvasTexture,
  DirectionalLight,
  Group,
  PerspectiveCamera,
  PointLight,
  Scene,
  Sprite,
  SpriteMaterial,
  type Object3D,
  type Texture,
} from 'three';

/** s between two demo shots, and how long the flash and slide kick last. */
const SHOT_EVERY = 1.4;
const FLASH = 0.05;
const KICK = 0.12;

/** A soft star for the muzzle flash, drawn once on a canvas (no extra download). */
function flashTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,250,230,1)');
  r.addColorStop(0.25, 'rgba(255,190,90,0.9)');
  r.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = r;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rad = i % 2 === 0 ? 64 : 26;
    g.lineTo(64 + Math.cos(a) * rad, 64 + Math.sin(a) * rad);
  }
  g.fill();
  return new CanvasTexture(c);
}

/**
 * The first-person pass of the lookdev scene: the glTF pistol in its own scene and camera
 * (own FOV, drawn over the world after a depth clear, like the game's weapon pass), with
 * a demo shot loop: slide kick, gun kick, muzzle flash and a point light in the world.
 */
export class FirstPersonGun {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(55, 1, 0.01, 10);
  /** Lights the world near the muzzle while the flash shows. */
  readonly worldLight = new PointLight(0xffb060, 0, 9, 2);
  private readonly holder = new Group();
  private readonly slide: Object3D | undefined;
  private readonly flash: Sprite;
  private readonly slideRest: number;

  constructor(pistol: Object3D, environment: Texture) {
    this.scene.environment = environment;
    const key = new DirectionalLight(0xfff2e0, 2.2);
    key.position.set(1, 2, 1.5);
    this.scene.add(key);
    const gun = pistol.clone();
    // Model barrel points along +X: turn it to look down -Z of the view.
    gun.rotation.y = Math.PI / 2;
    gun.scale.setScalar(1);
    this.slide = gun.getObjectByName('service_pistol_slide_a');
    this.slideRest = this.slide?.position.x ?? 0;
    this.holder.add(gun);
    this.holder.position.set(0.15, -0.14, -0.42);
    this.holder.rotation.set(0.02, 0.06, 0);
    this.flash = new Sprite(
      new SpriteMaterial({
        map: flashTexture(),
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
        toneMapped: false,
      }),
    );
    this.flash.scale.setScalar(0.12);
    // Muzzle: front of the slide in model space (x 0.175, y 0.062), turned to -Z.
    this.flash.position.set(0, 0.062, -0.21);
    this.flash.visible = false;
    this.holder.add(this.flash);
    this.scene.add(this.holder);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Demo shot loop; `worldCamera` carries the flash light along. */
  update(seconds: number, worldCamera: Object3D): void {
    const t = seconds % SHOT_EVERY;
    const kick = t < KICK ? Math.sin((t / KICK) * Math.PI) : 0;
    this.holder.position.z = -0.42 + kick * 0.035;
    this.holder.rotation.x = 0.02 + kick * 0.09;
    if (this.slide) this.slide.position.x = this.slideRest - kick * 0.03;
    const flashing = t < FLASH;
    this.flash.visible = flashing;
    this.flash.material.rotation = Math.floor(seconds / SHOT_EVERY) * 1.3;
    this.worldLight.intensity = flashing ? 30 : 0;
    this.worldLight.position.copy(worldCamera.position);
    this.worldLight.position.y -= 0.1;
  }
}
