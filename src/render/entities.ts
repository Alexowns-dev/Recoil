import {
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import type { GameConfig } from '../sim/config';
import { raycastLevel, rayHit } from '../sim/raycast';
import type { EntityState } from '../sim/types';
import type { ViewSession } from '../game/viewSession';
import { createFigure } from './figures';
import { activeStyle } from './style';

const FLASH_COLOR = new Color(0xffffff);
const HEAD_FLASH_COLOR = new Color(0xffe0d0);
/** s a hit flash lasts. */
const FLASH_TIME = 0.16;
/** Squash amount at the start of a hit flash. */
const SQUASH = 0.14;
/** Shadows fade out completely at this height above the ground. */
const SHADOW_FADE_HEIGHT = 15;
const SHADOW_MAX_OPACITY = 0.45;

const shadowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const shadowFragment = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    gl_FragColor = vec4(0.0, 0.0, 0.0, uOpacity * (1.0 - smoothstep(0.35, 1.0, d)));
  }
`;

function createShadow(): Mesh<PlaneGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    vertexShader: shadowVertex,
    fragmentShader: shadowFragment,
    uniforms: { uOpacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/**
 * Dummies and opponents as figures of the active style (docs/DESIGN.md; the accent parts
 * show where they look) and blob shadows under every living entity, the player included,
 * so landing spots are readable without real-time shadows.
 */
export class EntityView {
  private readonly bodies: (Mesh<BufferGeometry, MeshLambertMaterial> | null)[] = [];
  private readonly baseColors: Color[] = [];
  /** performance.now() of the last hit per entity, and whether it was a head hit. */
  private readonly flashAt: number[] = [];
  private readonly flashHead: boolean[] = [];
  private readonly shadows: Mesh<PlaneGeometry, ShaderMaterial>[] = [];
  private readonly pos = new Vector3();
  private readonly down = new Vector3(0, -1, 0);
  private readonly probe = new Vector3();

  constructor(
    scene: Scene,
    private readonly session: ViewSession,
    private readonly config: GameConfig,
  ) {
    // Lights only affect the standard materials (dummies, weapon); the level shader lights itself.
    scene.add(new HemisphereLight(0xffffff, 0x7c828c, 1.8));
    const sun = new DirectionalLight(0xffffff, 1.4);
    sun.position.set(0.45, 1, 0.3);
    scene.add(sun);

    const style = activeStyle();
    const figure = createFigure(style.figure, config.body.width, config.body.height);
    const accentMaterial = new MeshBasicMaterial({ color: style.figureAccent });
    session.world.entities.forEach((_, i) => {
      const bot = i >= session.firstBot;
      const color = new Color(bot ? style.opponent : style.dummy);
      this.baseColors.push(color);
      // Own material per figure so each can flash on its own.
      const body = i === 0 ? null : new Mesh(figure.body, new MeshLambertMaterial({ color }));
      // Classic dummies stay plain blocks; every other figure shows its accent parts.
      if (body && figure.accent && (bot || style.figure !== 'block')) {
        body.add(new Mesh(figure.accent, accentMaterial));
      }
      this.flashAt.push(-Infinity);
      this.flashHead.push(false);
      if (body) scene.add(body);
      this.bodies.push(body);
      const shadow = createShadow();
      scene.add(shadow);
      this.shadows.push(shadow);
    });
  }

  /** Starts the hit flash and squash of entity `index`. */
  flash(index: number, head: boolean): void {
    this.flashAt[index] = performance.now();
    this.flashHead[index] = head;
  }

  update(alpha: number): void {
    const { entities } = this.session.world;
    const now = performance.now();
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i] as EntityState;
      this.session.interpolatedPosition(i, alpha, this.pos);
      const body = this.bodies[i];
      if (body) {
        body.visible = e.alive;
        body.position.copy(this.pos);
        body.rotation.y = e.yaw;
        const height = e.crouched ? this.config.body.crouchHeight / this.config.body.height : 1;
        const k = Math.max(0, 1 - (now - (this.flashAt[i] as number)) / 1000 / FLASH_TIME);
        body.scale.set(1 + SQUASH * k, height * (1 - SQUASH * k), 1 + SQUASH * k);
        body.material.color
          .copy(this.baseColors[i] as Color)
          .lerp(this.flashHead[i] ? HEAD_FLASH_COLOR : FLASH_COLOR, k);
      }
      const shadow = this.shadows[i] as Mesh<PlaneGeometry, ShaderMaterial>;
      if (e.alive) this.placeShadow(shadow, this.pos);
      else shadow.visible = false;
    }
  }

  private placeShadow(shadow: Mesh<PlaneGeometry, ShaderMaterial>, feet: Vector3): void {
    this.probe.set(feet.x, feet.y + 0.05, feet.z);
    if (!raycastLevel(this.probe, this.down, this.session.level.boxes, SHADOW_FADE_HEIGHT)) {
      shadow.visible = false;
      return;
    }
    const height = rayHit.t - 0.05;
    shadow.visible = true;
    shadow.position.set(feet.x, feet.y + 0.05 - rayHit.t + 0.01, feet.z);
    const size = this.config.body.width * (1.1 + height * 0.06);
    shadow.scale.set(size, size, 1);
    const opacity = shadow.material.uniforms.uOpacity;
    if (opacity) opacity.value = SHADOW_MAX_OPACITY * Math.max(0, 1 - height / SHADOW_FADE_HEIGHT);
  }
}
