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
/** User feedback 2026-11-13 "muzzle flash a bit much": 0.05 s -> 0.035 s, 0.12 m -> 0.07 m, light 30 -> 8. */
const FLASH = 0.035;
const FLASH_SIZE = 0.07;
const FLASH_LIGHT = 8;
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

/** How one model sits in the hand. */
export interface GunSetup {
  model: Object3D;
  /** Turn about Y that points the model's barrel down -Z of the view. */
  yaw: number;
  scale: number;
  /** Muzzle in holder space (after turning and scaling). */
  muzzle: [number, number, number];
  /** Part that kicks back on a shot (a pistol's slide), along model X. */
  slideName?: string;
}

/** The two guns of the scene: stylized blaster (default) and the realistic pistol. */
export function gunSetup(
  kind: 'blaster' | 'pistol',
  blaster: Object3D,
  pistol: Object3D,
): GunSetup {
  return kind === 'pistol'
    ? {
        model: pistol,
        yaw: Math.PI / 2,
        scale: 1,
        muzzle: [0, 0.062, -0.21],
        slideName: 'service_pistol_slide_a',
      }
    : { model: blaster, yaw: 0, scale: 0.45, muzzle: [0, 0.035, -0.115] };
}

/**
 * The first-person pass of the lookdev scene: the gun in its own scene and camera (own FOV,
 * drawn over the world after a depth clear, like the game's weapon pass), with a demo shot
 * loop: gun kick, slide kick (pistol), a short muzzle flash and a dim light in the world.
 */
export class FirstPersonGun {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(55, 1, 0.01, 10);
  /** Lights the world near the muzzle while the flash shows. */
  readonly worldLight = new PointLight(0xffb060, 0, 7, 2);
  private readonly holder = new Group();
  private readonly slide: Object3D | undefined;
  private readonly flash: Sprite;
  private readonly slideRest: number;

  constructor(setup: GunSetup, environment: Texture) {
    this.scene.environment = environment;
    const key = new DirectionalLight(0xfff2e0, 2.2);
    key.position.set(1, 2, 1.5);
    this.scene.add(key);
    const gun = setup.model.clone();
    gun.rotation.y = setup.yaw;
    gun.scale.setScalar(setup.scale);
    this.slide = setup.slideName ? gun.getObjectByName(setup.slideName) : undefined;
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
        opacity: 0.8,
        toneMapped: false,
      }),
    );
    this.flash.scale.setScalar(FLASH_SIZE);
    this.flash.position.set(...setup.muzzle);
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
    this.worldLight.intensity = flashing ? FLASH_LIGHT : 0;
    this.worldLight.position.copy(worldCamera.position);
    this.worldLight.position.y -= 0.1;
  }
}
