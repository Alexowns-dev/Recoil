import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Scene,
} from 'three';
import { ISLAND_SECRETS } from '../../levels/royale/secrets';
import type { EmitOptions, ParticlePool } from '../particles';
import { merge, paint, propMaterial } from './shapes';

/** m the beacon's beam reaches; its radius out there. */
const BEAM_LENGTH = 170;
const BEAM_RADIUS = 10;
/** Radians per second the lamp turns. */
const TURN = 0.55;
/** m from the camera within which bowls burn with particles (the beam is seen from anywhere). */
const FIRE_RANGE = 260;
const FLAME = new Color(0xf2601a);
const FLAME_CORE = new Color(0xff9a2e);
const EMBER = new Color(0xff6a2a);
const SMOKE = new Color(0x4a4744);

/** A random offset of up to 0.22 m either way. */
function jitter(): number {
  return (Math.random() - 0.5) * 0.45;
}

/** A fire bowl: an iron bowl with a bronze rim on three legs, coals in it; origin at its feet. */
function bowlGeometry(): BufferGeometry {
  const iron = 0x3b3632;
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    parts.push(
      paint(
        new BoxGeometry(0.07, 0.62, 0.07).rotateX(0.32).translate(0, 0.3, 0.16).rotateY(a),
        iron,
      ),
    );
  }
  parts.push(paint(new CylinderGeometry(0.44, 0.24, 0.3, 14).translate(0, 0.7, 0), iron));
  parts.push(
    paint(
      new TorusGeometry(0.44, 0.04, 6, 18).rotateX(Math.PI / 2).translate(0, 0.85, 0),
      0xa8834f,
    ),
  );
  parts.push(paint(new CylinderGeometry(0.4, 0.4, 0.04, 14).translate(0, 0.8, 0), 0x2a1d16));
  return merge(parts);
}

const beamVertex = /* glsl */ `
  varying float vAlong;
  varying vec3 vNormal2;
  varying vec3 vView;
  void main() {
    vAlong = length(position) / ${BEAM_LENGTH.toFixed(1)};
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormal2 = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOn;
  varying float vAlong;
  varying vec3 vNormal2;
  varying vec3 vView;
  void main() {
    // Bright at the lamp, fading out along the beam; soft at the cone's edges.
    // Seen by day too: strong near the lamp, a bright core where the cone faces you.
    float edge = abs(dot(normalize(vNormal2), vView));
    float along = 1.0 - clamp(vAlong, 0.0, 1.0);
    float a = uOn * (along * along * 0.6 + pow(along, 6.0) * 0.9) * (0.25 + 0.75 * edge * edge);
    gl_FragColor = vec4(uColor * a, a);
  }
`;

/**
 * Three fire bowls and the lighthouse's beacon (island life, render only): a bowl smoulders
 * until it is shot, then burns; with all three burning the lamp lights and two beams sweep
 * the island and the sea. The sim keeps the state (`RoyaleSecrets.bowlLit`, `beaconAt`).
 */
export class Beacon {
  private readonly beam: Mesh;
  private readonly core: Mesh;
  private readonly uniforms = { uColor: { value: new Color(0xfff2c8) }, uOn: { value: 0 } };
  private clock = 0;

  constructor(
    scene: Scene,
    private readonly fire: ParticlePool,
    private readonly smoke: ParticlePool,
  ) {
    const geometry = bowlGeometry();
    const material = propMaterial(0.6, 0.4);
    for (const b of ISLAND_SECRETS.bowls) {
      const bowl = new Mesh(geometry, material);
      bowl.position.set(b.x, b.y - 0.85, b.z);
      scene.add(bowl);
    }
    // Two cones from the lamp, opposite ways, turning together.
    const cone = (side: number): BufferGeometry =>
      new ConeGeometry(BEAM_RADIUS, BEAM_LENGTH, 24, 1, true)
        .translate(0, -BEAM_LENGTH / 2, 0)
        .rotateX(Math.PI)
        // Out to the side, a little downward (it sweeps over the land, not the sky).
        .rotateZ((side * Math.PI) / 2 + 0.035 * side);
    const beamGeometry = merge([cone(1), cone(-1)]);
    this.beam = new Mesh(
      beamGeometry,
      new ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      }),
    );
    const l = ISLAND_SECRETS.lamp;
    this.beam.position.set(l.x, l.y, l.z);
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 3;
    this.beam.visible = false;
    this.core = new Mesh(
      new SphereGeometry(0.85, 16, 10),
      new MeshBasicMaterial({ color: 0xfff0c0, toneMapped: false }),
    );
    this.core.position.copy(this.beam.position);
    this.core.visible = false;
    scene.add(this.beam, this.core);
  }

  /** `lit`: per bowl, burning; `beacon`: s since the beacon was lit (negative: dark). */
  update(
    now: number,
    dt: number,
    lit: readonly boolean[],
    beacon: number,
    camera: { x: number; z: number },
  ): void {
    const on = beacon >= 0;
    this.beam.visible = on;
    this.core.visible = on;
    if (on) {
      this.uniforms.uOn.value = Math.min(1, beacon / 2.5);
      this.beam.rotation.y = now * TURN;
    }
    this.clock += dt;
    const puffs = this.clock > 0.03;
    if (puffs) this.clock = 0;
    if (!puffs) return;
    const bowls = ISLAND_SECRETS.bowls;
    for (let i = 0; i < bowls.length; i++) {
      const b = bowls[i] as (typeof bowls)[number];
      const d = Math.hypot(b.x - camera.x, b.z - camera.z);
      if (d > FIRE_RANGE) continue;
      if (lit[i]) this.flames(b.x, b.y, b.z);
      else if (d < 50 && Math.random() < 0.08) this.smoulder(b.x, b.y, b.z);
    }
  }

  private flames(x: number, y: number, z: number): void {
    const r = jitter;
    FLAME_PUFF.life = 0.55 + Math.random() * 0.35;
    FLAME_PUFF.color = Math.random() < 0.5 ? FLAME : FLAME_CORE;
    // Flames drawn solid (they must show against a bright sky), sparks added as light.
    this.smoke.emit(
      x + r(),
      y - 0.02,
      z + r(),
      r() * 0.4,
      2.2 + Math.random() * 1.6,
      r() * 0.4,
      FLAME_PUFF,
    );
    if (Math.random() < 0.5) this.fire.emit(x, y + 0.15, z, 0, 1.2, 0, HEAT);
    if (Math.random() < 0.25) this.smoke.emit(x + r(), y + 0.9, z + r(), r(), 1.4, r(), SMOKE_PUFF);
    if (Math.random() < 0.15) {
      this.fire.emit(x + r(), y + 0.1, z + r(), r() * 2, 3 + Math.random() * 2, r() * 2, SPARK);
    }
  }

  /** Not lit yet: a thin wisp of smoke and an ember now and then (something to notice). */
  private smoulder(x: number, y: number, z: number): void {
    this.smoke.emit(x, y - 0.02, z, 0, 0.6, 0, WISP);
    this.fire.emit(x, y - 0.03, z, 0, 0.5, 0, GLOW);
  }
}

// Emit options, shared and reused (nothing is allocated per frame).
const FLAME_PUFF: EmitOptions = {
  life: 0.7,
  size0: 0.42,
  size1: 0.06,
  color: FLAME,
  alpha: 0.9,
  gravity: -0.6,
  drag: 1.2,
};
/** The fire's glow over the flames (light, added). */
const HEAT: EmitOptions = {
  life: 0.5,
  size0: 0.85,
  size1: 0.3,
  color: new Color(0xff6a24),
  alpha: 0.28,
  gravity: -0.5,
  drag: 1,
};
const SMOKE_PUFF: EmitOptions = {
  life: 2.6,
  size0: 0.5,
  size1: 1.8,
  color: SMOKE,
  alpha: 0.18,
  gravity: -0.2,
  drag: 0.6,
};
const SPARK: EmitOptions = {
  life: 0.9,
  size0: 0.07,
  size1: 0.03,
  color: EMBER,
  alpha: 1,
  gravity: 2,
  drag: 0.4,
};
const WISP: EmitOptions = {
  life: 3,
  size0: 0.2,
  size1: 0.9,
  color: SMOKE,
  alpha: 0.12,
  gravity: -0.1,
  drag: 0.4,
};
const GLOW: EmitOptions = { life: 0.6, size0: 0.08, size1: 0.05, color: EMBER, alpha: 0.8 };
