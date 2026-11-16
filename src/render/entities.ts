import { floorBelow } from './deathCamera';
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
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
import { FigureAnimator, type AnimInput } from './figureAnimator';
import { FigureDebris } from './figureDebris';
import { createFigure, createPose, posable, type FigureGeometry, type Pose } from './figures';
import { robotBlocks, robotInfo, type RobotId } from './robots';
import { activeStyle } from './style';
import { animateGlow, dyeCrew, paintFigure, type FinishLook } from './robotFinish';
import { crewTint } from './figureShader';
import { MAX_CASTERS, casterScene, figureShadowsOn } from './figureShadows';

/** Color factor of a figure in a building's shade, and how far the sun ray looks (m). */
const SHADE_IN_SHADOW = 0.62;
const SUN_RAY = 80;
const SUN_EVERY = 3;
const FLASH_COLOR = new Color(0xffffff);
const HEAD_FLASH_COLOR = new Color(0xffe0d0);
/** Spawn protection (M22): the figure pulses toward this while it cannot be hurt. */
const SHIELD_COLOR = new Color(0x9fe8ff);
/** A crew robot keeps its own paint (white base): its flash glows instead (emissive share). */
const CREW_FLASH = 0.55;
const WHITE = new Color(0xffffff);
/** s after a respawn in which `invulnerable` shows as the shield shimmer (not dummies). */
const SHIELD_SHOW_TIME = 2.5;
/** s a hit flash lasts. */
const FLASH_TIME = 0.16;
/** Squash amount at the start of a hit flash. */
const SQUASH = 0.14;
/** s a respawned figure takes to materialize (grows from the feet, glowing). */
const MATERIALIZE_TIME = 0.4;
/** s the light beam at a respawn stays visible. */
const BEAM_TIME = 0.7;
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

interface Figure {
  body: Mesh<BufferGeometry, MeshStandardMaterial>;
  beam: Mesh<BoxGeometry, MeshBasicMaterial>;
  pose: Pose;
  animator: FigureAnimator;
  /** Its own color (role, team, finish); a crew robot's garment takes it as its dye. */
  color: Color;
  /** A crew robot (painted parts, dyed garment), not a figure of one color. */
  crew: boolean;
  aims: boolean;
  wasAlive: boolean;
  /** performance.now() of the last respawn (materialize), -Infinity if none. */
  spawnedAt: number;
  /** Its robot's blocks (v3 M30: each figure may be another robot). */
  geometry: FigureGeometry;
  glow: MeshBasicMaterial | null;
  /** An animated finish's glow (locker milestone). */
  glowMotion?: FinishLook['animated'];
}

/**
 * Opponents and dummies as animated figures of the active style (docs/DESIGN.md): walk
 * cycle, lean, aim, jump and slide poses, a hit flash, breaking apart on a kill and
 * materializing on a respawn. Blob shadows under every living entity, the player included,
 * keep landing spots readable without real-time shadows. All of it is render only.
 */
export class EntityView {
  private readonly figures: (Figure | null)[] = [];
  /** The entity seen from inside (no figure): the player, or the killer in the kill cam. */
  private hidden = 0;
  /** One geometry per robot in use, shared by its figures. */
  private readonly geometries = new Map<string, FigureGeometry>();
  private readonly debris: FigureDebris;
  /** performance.now() of the last hit per entity, and whether it was a head hit. */
  private readonly flashAt: number[] = [];
  private readonly flashHead: boolean[] = [];
  private readonly shadows: Mesh<PlaneGeometry, ShaderMaterial>[] = [];
  private readonly pos = new Vector3();
  private readonly down = new Vector3(0, -1, 0);
  private readonly probe = new Vector3();
  /** Live figure shadows (gfx=next, figureShadows.ts): blobs only under the hidden entity. */
  private readonly liveShadows = figureShadowsOn();
  private readonly toSun = new Vector3();
  /** Per figure: 1 in the sun .. SHADE_IN_SHADOW behind a building, eased. */
  private readonly sunShade: number[] = [];
  /** Per figure: the sun test's last answer (rays run every `SUN_EVERY`th frame, staggered). */
  private readonly shadeTarget: number[] = [];
  /** Per figure: its stand-in in the figure shadow pass, and whether it casts this frame. */
  private readonly casters: (Mesh | null)[] = [];
  private readonly casts: boolean[] = [];
  private readonly reach: number[] = [];
  private readonly viewer = new Vector3();
  private frameNo = 0;
  private last = performance.now();
  /** Reused every frame (no allocations in the render loop). */
  private readonly anim: AnimInput = {
    velX: 0,
    velY: 0,
    velZ: 0,
    yaw: 0,
    pitch: 0,
    onGround: true,
    crouched: false,
    sliding: false,
    aims: false,
    weapon: -1,
    walkSpeed: 6,
    sprintSpeed: 8,
    time: 0,
  };

  constructor(
    scene: Scene,
    private session: ViewSession,
    private readonly config: GameConfig,
    /** The robot entity `i` is (v3 M30); without it, every figure is the style's own. */
    robotOf: ((i: number) => RobotId) | null = null,
  ) {
    // Lights only affect the standard materials (figures, weapon); the level shader lights itself.
    const style = activeStyle();
    // v2 M23: the sky environment (scene.environment) adds the ambient; less hemisphere.
    scene.add(new HemisphereLight(0xfff6e6, 0x7c828c, 0.9));
    const sun = new DirectionalLight(style.world?.sunColor ?? 0xffffff, 1.9);
    sun.position.set(...(style.world?.sunDir ?? [0.45, 1, 0.3]));
    this.toSun.copy(sun.position).normalize();
    scene.add(sun);

    const { width, height } = config.body;
    const geometryOf = (robot: RobotId | null): FigureGeometry => {
      const key = robot ?? style.figure;
      let g = this.geometries.get(key);
      if (!g) {
        g = robot
          ? createFigure(style.figure, width, height, robotBlocks(robot))
          : createFigure(style.figure, width, height);
        this.geometries.set(key, g);
      }
      return g;
    };
    // One view per page owns the shadow stand-ins: none of an earlier view may linger.
    if (this.liveShadows) casterScene.clear();
    this.debris = new FigureDebris(scene);
    const beamGeometry = new BoxGeometry(width * 0.9, 6, width * 0.9).translate(0, 3, 0);
    session.world.entities.forEach((_, i) => {
      this.flashAt.push(-Infinity);
      this.flashHead.push(false);
      this.sunShade.push(1);
      this.shadeTarget.push(1);
      this.casts.push(false);
      this.reach.push(0);
      const shadow = createShadow();
      scene.add(shadow);
      this.shadows.push(shadow);
      // The player is seen from inside; its figure shows only in the kill cam (v2 M26).
      const bot = i >= session.firstBot;
      const color = new Color(i === 0 ? style.accent : bot ? style.opponent : style.dummy);
      const pose = createPose();
      // Own materials per figure: each flashes and poses on its own.
      const material = posable(
        // New graphics: a cleaner, slightly metallic finish (same shape and colors).
        new MeshStandardMaterial({
          color,
          vertexColors: true,
          roughness: this.liveShadows ? 0.36 : 0.5,
          metalness: this.liveShadows ? 0.3 : 0.15,
        }),
        pose,
        height,
      );
      // Robots only in the robot look (the classic look keeps its blocks).
      const robot = robotOf && style.figure === 'robot' ? robotOf(i) : null;
      const geometry = geometryOf(robot);
      const body = new Mesh(geometry.body, material);
      // Crew robots keep their own paint; their garment shows the role or team color.
      if (robot) dyeCrew(material, color.getHex(), 1);
      if (this.liveShadows) {
        // Its stand-in for the figure shadow map: same geometry and pose (the shadow
        // animates), an unlit material that writes only depth, in the shadow pass's own
        // small scene; it takes the body's transform every frame.
        const caster = new Mesh(
          geometry.body,
          posable(new MeshBasicMaterial({ colorWrite: false }), pose, height),
        );
        caster.matrixAutoUpdate = false;
        caster.visible = false;
        casterScene.add(caster);
        this.casters.push(caster);
      } else this.casters.push(null);
      // Classic dummies stay plain blocks; every other figure shows its glowing parts.
      let glow: MeshBasicMaterial | null = null;
      if (geometry.glow && (bot || style.figure !== 'block')) {
        const glowColor = robot ? robotInfo(robot).glow : style.figureGlow;
        glow = posable(new MeshBasicMaterial({ color: glowColor }), pose, height);
        body.add(new Mesh(geometry.glow, glow));
      }
      const beam = new Mesh(
        beamGeometry,
        new MeshBasicMaterial({
          color: style.figureGlow,
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      beam.visible = false;
      scene.add(body, beam);
      this.figures.push({
        body,
        beam,
        pose,
        animator: new FigureAnimator(),
        color,
        crew: robot !== null,
        aims: bot || i === 0,
        wasAlive: true,
        spawnedAt: -Infinity,
        geometry,
        glow,
      });
    });
  }

  /**
   * Draws another source of entity states (the kill cam's replay, v2 M26) with `hidden`
   * seen from inside. Alive states carry over silently: no bursts or materializing.
   */
  setView(session: ViewSession, hidden: number): void {
    this.session = session;
    this.hidden = hidden;
    const { entities } = session.world;
    this.figures.forEach((f, i) => {
      if (f) f.wasAlive = (entities[i] as EntityState).alive;
    });
  }

  /** A figure's own color (Brawl: every bot looks different). */
  setColor(index: number, hex: number): void {
    const f = this.figures[index];
    if (!f) return;
    f.color.setHex(hex);
    if (f.crew) dyeCrew(f.body.material, hex, 1);
  }

  /** A robot finish on a figure (locker milestone: the player's own, Battle Royale bots). */
  setFinish(index: number, look: FinishLook): void {
    const f = this.figures[index];
    if (!f) return;
    paintFigure(f.color, f.body.material, f.glow, look, f.crew);
    f.glowMotion = look.animated;
  }

  /** Starts the hit flash and squash of entity `index`. */
  flash(index: number, head: boolean): void {
    this.flashAt[index] = performance.now();
    this.flashHead[index] = head;
  }

  update(alpha: number): void {
    const { entities } = this.session.world;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.frameNo++;
    if (this.liveShadows) this.pickCasters(alpha);
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i] as EntityState;
      this.session.interpolatedPosition(i, alpha, this.pos);
      const f = this.figures[i];
      if (f) this.updateFigure(f, i, e, now, dt);
      if (f?.glowMotion && f.glow) animateGlow(f.glow, f.glowMotion, now / 1000, i);
      const shadow = this.shadows[i] as Mesh<PlaneGeometry, ShaderMaterial>;
      // Live shadows for the nearest figures; a blob for the rest and for the hidden one.
      if (e.alive && !this.casts[i]) this.placeShadow(shadow, this.pos);
      else shadow.visible = false;
    }
    this.debris.update(dt);
  }

  /** The `MAX_CASTERS` living figures nearest the viewer cast live shadows this frame. */
  private pickCasters(alpha: number): void {
    const { entities } = this.session.world;
    this.session.interpolatedPosition(this.hidden, alpha, this.viewer);
    for (let i = 0; i < entities.length; i++) {
      const alive = (entities[i] as EntityState).alive && i !== this.hidden;
      if (!alive) {
        this.reach[i] = Infinity;
        continue;
      }
      this.session.interpolatedPosition(i, alpha, this.pos);
      this.reach[i] = this.pos.distanceToSquared(this.viewer);
    }
    for (let i = 0; i < entities.length; i++) {
      const d = this.reach[i] as number;
      let nearer = 0;
      for (let j = 0; j < entities.length && nearer < MAX_CASTERS; j++) {
        const o = this.reach[j] as number;
        if (o < d || (o === d && j < i)) nearer++;
      }
      this.casts[i] = d !== Infinity && nearer < MAX_CASTERS;
    }
  }

  private updateFigure(f: Figure, i: number, e: EntityState, now: number, dt: number): void {
    const { body } = f;
    if (f.wasAlive && !e.alive) {
      if (i !== this.hidden) {
        // The pieces land on the real ground: in the air, feet height is no floor.
        const pos = this.pos;
        const floor = floorBelow(this.session.world.dynamic.solids, pos.x, pos.y + 0.5, pos.z);
        const tint = f.crew ? crewTint(body.material) : null;
        this.debris.burst(f.geometry, pos, e.yaw, e.vel, f.color, floor ?? -Infinity, tint);
      }
    } else if (!f.wasAlive && e.alive) {
      f.spawnedAt = now;
      f.animator.snap(f.pose, e.yaw);
    }
    f.wasAlive = e.alive;

    body.visible = e.alive && i !== this.hidden;
    const a = this.anim;
    const m = this.config.movement;
    a.velX = e.vel.x;
    a.velY = e.vel.y;
    a.velZ = e.vel.z;
    a.yaw = e.yaw;
    a.pitch = e.pitch;
    a.onGround = e.onGround;
    a.crouched = e.crouched;
    a.sliding = e.slideTicks > 0;
    a.aims = f.aims;
    a.weapon = f.aims ? e.weapon : -1;
    a.walkSpeed = m.groundMaxSpeed;
    a.sprintSpeed = m.sprintMaxSpeed;
    a.time = now / 1000;
    const anim = f.animator;
    anim.update(dt, a, f.pose);
    // Hips point where it runs (the shader twists the upper body to the aim); the body
    // sinks into crouches, slides and landings instead of being squashed.
    body.position.set(this.pos.x, this.pos.y - anim.drop + anim.bounce, this.pos.z);
    body.rotation.set(0, anim.bodyYaw, anim.roll, 'YXZ');

    // Hit flash: squash and a color flash; respawn: grow from the feet, glowing.
    const k = Math.max(0, 1 - (now - (this.flashAt[i] as number)) / 1000 / FLASH_TIME);
    const grow = Math.min(1, (now - f.spawnedAt) / 1000 / MATERIALIZE_TIME);
    body.scale.set(1 + SQUASH * k, (1 - SQUASH * k) * grow, 1 + SQUASH * k);
    const flashColor = this.flashHead[i] ? HEAD_FLASH_COLOR : FLASH_COLOR;
    const flash = Math.max(k, 1 - grow);
    body.material.color.copy(f.crew ? WHITE : f.color).lerp(flashColor, flash);
    if (f.crew) body.material.emissive.copy(flashColor).multiplyScalar(flash * CREW_FLASH);
    if (e.invulnerable && (now - f.spawnedAt) / 1000 < SHIELD_SHOW_TIME) {
      body.material.color.lerp(SHIELD_COLOR, 0.35 + 0.25 * Math.sin(now / 70));
    }
    if (this.liveShadows && body.visible) {
      // In a building's shade the figure darkens too: one ray to the sun from the chest,
      // each figure every SUN_EVERY frames (staggered); the eased shade hides the gaps.
      if ((this.frameNo + i) % SUN_EVERY === 0) {
        this.probe.set(this.pos.x, this.pos.y + 1.2, this.pos.z);
        const shaded = raycastLevel(this.probe, this.toSun, this.session.level.boxes, SUN_RAY);
        this.shadeTarget[i] = shaded ? SHADE_IN_SHADOW : 1;
      }
      const was = this.sunShade[i] as number;
      const shade = was + ((this.shadeTarget[i] as number) - was) * Math.min(1, dt * 8);
      this.sunShade[i] = shade;
      body.material.color.multiplyScalar(shade);
    }
    const caster = this.casters[i];
    if (caster) {
      caster.visible = body.visible && (this.casts[i] as boolean);
      if (caster.visible) {
        body.updateMatrixWorld();
        caster.matrix.copy(body.matrixWorld);
      }
    }

    const beamAge = (now - f.spawnedAt) / 1000;
    f.beam.visible = beamAge < BEAM_TIME && i !== this.hidden;
    if (f.beam.visible) {
      f.beam.position.copy(this.pos);
      f.beam.material.opacity = 0.55 * (1 - beamAge / BEAM_TIME);
      f.beam.scale.set(1 - beamAge / BEAM_TIME / 2, 1, 1 - beamAge / BEAM_TIME / 2);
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
