import { createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import { Buttons, type InputCmd } from '../sim/types';
import { defaultBindings, type Action, type Bindings } from './bindings';
import type { Keyboard } from './keyboard';
import type { MouseLook } from './mouseLook';

/** Turns the current keyboard/mouse state into one InputCmd per tick (reused object). */
export class InputSampler {
  private readonly cmd = createInputCmd();
  private fireHeld = false;
  private fireLatched = false;
  private bindings: Bindings = defaultBindings;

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

  setBindings(bindings: Bindings): void {
    this.bindings = bindings;
  }

  private held(action: Action): boolean {
    const keys = this.bindings[action];
    for (let i = 0; i < keys.length; i++) if (this.keys.isDown(keys[i] as string)) return true;
    return false;
  }

  /** Held now, or tapped since the last tick: a tap between two ticks must not be lost. */
  private heldOrTapped(action: Action): boolean {
    let tapped = false;
    const keys = this.bindings[action];
    for (let i = 0; i < keys.length; i++) {
      if (this.keys.consumePress(keys[i] as string)) tapped = true;
    }
    return tapped || this.held(action);
  }

  sample(): InputCmd {
    const c = this.cmd;
    c.moveX = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    c.moveZ = (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0);
    c.yaw = quantizeYaw(this.look.yaw);
    c.pitch = quantizePitch(this.look.pitch);

    let buttons = 0;
    if (this.heldOrTapped('jump')) buttons |= Buttons.jump;
    if (this.heldOrTapped('crouch')) buttons |= Buttons.crouch;
    if (this.fireLatched || this.fireHeld) buttons |= Buttons.fire;
    this.fireLatched = false;
    c.buttons = buttons;
    return c;
  }

  /** Forgets presses that happened while paused. */
  clearLatched(): void {
    for (const code of [...this.bindings.jump, ...this.bindings.crouch])
      this.keys.consumePress(code);
    this.fireLatched = false;
  }
}
