import { ImpulseKind, type EntityState } from '../sim/types';

const IMPULSE_NAMES: Record<number, string> = {
  [ImpulseKind.none]: '-',
  [ImpulseKind.recoil]: 'recoil',
  [ImpulseKind.impact]: 'impact',
};

const REFRESH_SECONDS = 0.1;

function v3(x: number, y: number, z: number): string {
  return `${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`;
}

/**
 * Debug text (toggle with H). Text is rebuilt 10 times per second, not every frame,
 * so string building does not produce garbage at frame rate.
 */
export class DebugOverlay {
  private readonly el: HTMLPreElement;
  private visible = false;
  private elapsed = 0;
  private frames = 0;
  private maxFrameMs = 0;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('pre');
    this.el.className = 'debug-overlay';
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  get isVisible(): boolean {
    return this.visible;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.el.hidden = !on;
    this.elapsed = REFRESH_SECONDS; // refresh on the next frame
  }

  update(
    frameSeconds: number,
    tick: number,
    p: EntityState,
    drawCalls: number,
    wallKickReady: boolean,
  ): void {
    if (!this.visible) return;
    this.frames++;
    this.elapsed += frameSeconds;
    this.maxFrameMs = Math.max(this.maxFrameMs, frameSeconds * 1000);
    if (this.elapsed < REFRESH_SECONDS) return;

    const fps = this.frames / this.elapsed;
    const avgMs = (this.elapsed / this.frames) * 1000;
    const hSpeed = Math.hypot(p.vel.x, p.vel.z);
    const speed = Math.hypot(p.vel.x, p.vel.y, p.vel.z);
    this.el.textContent = [
      `FPS        ${fps.toFixed(0)}`,
      `frame ms   ${avgMs.toFixed(2)} avg, ${this.maxFrameMs.toFixed(2)} max`,
      `tick       ${tick}`,
      `pos        ${v3(p.pos.x, p.pos.y, p.pos.z)}`,
      `vel        ${v3(p.vel.x, p.vel.y, p.vel.z)}`,
      `speed      ${hSpeed.toFixed(2)} horiz, ${speed.toFixed(2)} total`,
      `state      ${p.onGround ? 'ground' : 'air'}${p.onGround ? '' : ` (${p.ticksSinceGrounded} ticks)`}${p.crouched ? ', crouched' : ''}`,
      `slide      ${p.slideTicks > 0 ? `${p.slideTicks} ticks left` : 'no'}, cooldown ${p.slideCooldownTicks}`,
      `jump buf   ${p.jumpBufferTicks}`,
      `wall-kick  ${wallKickReady ? 'READY' : 'no'} (last face ${p.lastWallFace})`,
      `charges    ${p.charges}`,
      `impulse    ${IMPULSE_NAMES[p.lastImpulseKind] ?? '?'} ${p.lastImpulseKind === ImpulseKind.none ? '' : v3(p.lastImpulse.x, p.lastImpulse.y, p.lastImpulse.z)}`,
      `fire cd    ${p.fireCooldownTicks}`,
      `draw calls ${drawCalls}`,
    ].join('\n');

    this.elapsed = 0;
    this.frames = 0;
    this.maxFrameMs = 0;
  }
}
