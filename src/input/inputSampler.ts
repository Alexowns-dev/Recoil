import { createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import { Buttons, type InputCmd } from '../sim/types';
import type { Keyboard } from './keyboard';
import type { MouseLook } from './mouseLook';

/** Turns the current keyboard/mouse state into one InputCmd per tick (reused object). */
export class InputSampler {
  private readonly cmd = createInputCmd();
  private fireHeld = false;
  private fireLatched = false;

  constructor(
    private readonly keys: Keyboard,
    private readonly look: MouseLook,
    target: Document,
  ) {
    target.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !this.look.enabled) return;
      this.fireHeld = true;
      this.fireLatched = true;
    });
    target.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fireHeld = false;
    });
  }

  sample(): InputCmd {
    const k = this.keys;
    const c = this.cmd;
    c.moveX = (k.isDown('KeyD') ? 1 : 0) - (k.isDown('KeyA') ? 1 : 0);
    c.moveZ = (k.isDown('KeyW') ? 1 : 0) - (k.isDown('KeyS') ? 1 : 0);
    c.yaw = quantizeYaw(this.look.yaw);
    c.pitch = quantizePitch(this.look.pitch);

    let buttons = 0;
    // Held or tapped since the last tick: a tap between two ticks must not be lost.
    if (k.consumePress('Space') || k.isDown('Space')) buttons |= Buttons.jump;
    const crouchTap =
      k.consumePress('ShiftLeft') || k.consumePress('ShiftRight') || k.consumePress('KeyC');
    const crouchHeld = k.isDown('ShiftLeft') || k.isDown('ShiftRight') || k.isDown('KeyC');
    if (crouchTap || crouchHeld) buttons |= Buttons.crouch;
    if (this.fireLatched || this.fireHeld) buttons |= Buttons.fire;
    this.fireLatched = false;
    c.buttons = buttons;
    return c;
  }

  /** Forgets presses that happened while paused. */
  clearLatched(): void {
    this.keys.consumePress('Space');
    this.keys.consumePress('ShiftLeft');
    this.keys.consumePress('ShiftRight');
    this.keys.consumePress('KeyC');
    this.fireLatched = false;
  }
}
