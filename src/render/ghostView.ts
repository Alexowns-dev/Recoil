import { CapsuleGeometry, Color, Mesh, ShaderMaterial, type Scene } from 'three';
import type { BodyConfig } from '../sim/config';
import type { Vec3 } from '../sim/types';

/** m: closer than this to the player the ghost is gone, at twice this it is full. */
const FADE_NEAR = 1.5;
const FADE_FULL = 4;

/**
 * The best run's ghost (v2 M25 playtest: the blue box was in the way): a pale outline of
 * a body, bright only at its silhouette, never writing depth, and fading out when the
 * player runs close to or through it.
 */
export class GhostView {
  private readonly mesh: Mesh<CapsuleGeometry, ShaderMaterial>;

  constructor(scene: Scene, body: BodyConfig) {
    const radius = body.width * 0.36;
    const geometry = new CapsuleGeometry(radius, body.height - radius * 2, 6, 16);
    geometry.translate(0, body.height / 2, 0); // origin at the feet
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uColor: { value: new Color(0xe8f6ff) }, uFade: { value: 1 } },
        vertexShader: /* glsl */ `
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vView = normalize(-view.xyz);
            gl_Position = projectionMatrix * view;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uFade;
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
            float a = (0.06 + pow(rim, 2.5) * 0.55) * uFade;
            gl_FragColor = vec4(uColor, a);
          }`,
      }),
    );
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** `player`: the rendered player's feet (the ghost fades out near them). */
  update(visible: boolean, feet: Readonly<Vec3>, player: Readonly<Vec3>): void {
    const d = Math.hypot(feet.x - player.x, feet.y - player.y, feet.z - player.z);
    const fade = Math.min(1, Math.max(0, (d - FADE_NEAR) / (FADE_FULL - FADE_NEAR)));
    this.mesh.visible = visible && fade > 0;
    if (!this.mesh.visible) return;
    (this.mesh.material.uniforms.uFade as { value: number }).value = fade;
    this.mesh.position.set(feet.x, feet.y, feet.z);
  }
}
