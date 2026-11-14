import { createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import { WEAPON_COUNT, WeaponId } from '../sim/config';
import { Buttons, selectSupplyBits, selectWeaponBits, type InputCmd } from '../sim/types';
import { defaultBindings, mouseCode, type Action, type Bindings } from './bindings';
import type { Keyboard } from './keyboard';
import type { MouseLook } from './mouseLook';

/** Two forward presses within this time start a sprint. */
const DOUBLE_TAP_MS = 300;

/** The item keys in supply order: bandage, medkit, shield cell, battery. */
const SUPPLY_ACTIONS: readonly Action[] = ['bandage', 'medkit', 'shieldCell', 'battery'];

/**
 * The slot the wheel selects: up goes to the lower number, down to the higher one, and past
 * the end it wraps. `allowed`: only these slots can be chosen (null = all).
 */
export function wheelSlot(
  current: number,
  deltaY: number,
  allowed: readonly number[] | null,
): number {
  const slots = allowed ? [...allowed].sort((a, b) => a - b) : null;
  const count = slots ? slots.length : WEAPON_COUNT;
  const step = deltaY > 0 ? 1 : count - 1;
  if (!slots) return (current + step) % count;
  return slots[(slots.indexOf(current) + step) % count] as number;
}

/** Turns the current keyboard/mouse state into one InputCmd per tick (reused object). */
export class InputSampler {
  private readonly cmd = createInputCmd();
  private fireHeld = false;
  private fireLatched = false;
  private aimHeld = false;
  private aimLatched = false;
  /** Selected weapon slot (M16) and the one before, for the quick swap. */
  weapon = 0;
  private previousWeapon = 1;
  /** Slots that can be chosen (a one-gun round: the gun and the knife), null = all. */
  allowed: readonly number[] | null = null;
  private bindings: Bindings = defaultBindings;
  /** Double-tap forward starts a sprint that lasts until forward is released. */
  doubleTapSprint = true;
  private lastForwardPress = -Infinity;
  private sprintLatched = false;

  constructor(
    private readonly keys: Keyboard,
    private readonly look: MouseLook,
    target: Document,
  ) {
    target.addEventListener('mousedown', (e) => {
      if (!this.look.enabled) return;
      const code = mouseCode(e.button);
      if (code) this.pressed(code, e.timeStamp);
      if (e.button === 2) {
        this.aimHeld = true;
        this.aimLatched = true;
      }
      if (e.button !== 0) return;
      this.fireHeld = true;
      this.fireLatched = true;
    });
    target.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fireHeld = false;
      if (e.button === 2) this.aimHeld = false;
    });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    target.addEventListener(
      'wheel',
      (e) => {
        if (!this.look.enabled || e.deltaY === 0) return;
        this.select(wheelSlot(this.weapon, e.deltaY, this.allowed));
      },
      { passive: true },
    );
    target.addEventListener('keydown', (e) => {
      if (!e.repeat) this.pressed(e.code, e.timeStamp);
    });
  }

  /** A key or mouse button went down: weapon picks and the double-tap sprint. */
  private pressed(code: string, time: number): void {
    const b = this.bindings;
    if (b.weapon1.includes(code)) this.select(0);
    else if (b.weapon2.includes(code)) this.select(1);
    else if (b.weapon3.includes(code)) this.select(2);
    else if (b.weapon4.includes(code)) this.select(3);
    else if (b.lastWeapon.includes(code)) this.select(this.previousWeapon);
    if (!b.forward.includes(code)) return;
    if (this.doubleTapSprint && time - this.lastForwardPress < DOUBLE_TAP_MS) {
      this.sprintLatched = true;
    }
    this.lastForwardPress = time;
  }

  /** Selects weapon slot `slot` (the sim switches on the next tick). */
  select(slot: number): void {
    if (slot === this.weapon || slot < 0 || slot >= WEAPON_COUNT) return;
    if (this.allowed && !this.allowed.includes(slot)) return;
    this.previousWeapon = this.weapon;
    this.weapon = slot;
  }

  /** Aim down sights is held (right mouse). */
  get aiming(): boolean {
    return this.aimHeld;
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

  /** The command of the last sample (render-side poses, e.g. the sprinting weapon). */
  get last(): Readonly<InputCmd> {
    return this.cmd;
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
    if (!this.held('forward')) this.sprintLatched = false;
    if (this.sprintLatched || this.held('sprint')) buttons |= Buttons.sprint;
    if (this.fireLatched || this.fireHeld) buttons |= Buttons.fire;
    if (this.aimHeld || (this.aimLatched && this.weapon === WeaponId.knife)) buttons |= Buttons.aim;
    // The restart key reloads; it only restarts where magazines never empty (practice).
    if (this.heldOrTapped('restart')) buttons |= Buttons.reload;
    if (this.heldOrTapped('use')) buttons |= Buttons.use;
    if (this.heldOrTapped('heal')) buttons |= Buttons.heal;
    if (this.heldOrTapped('shieldUp')) buttons |= Buttons.shieldUp;
    // One key per supply (br-supplies): the first one held or tapped; all taps are used up.
    let supply = -1;
    for (let k = 0; k < SUPPLY_ACTIONS.length; k++)
      if (this.heldOrTapped(SUPPLY_ACTIONS[k] as Action) && supply < 0) supply = k;
    if (supply >= 0) buttons |= selectSupplyBits(supply);
    this.fireLatched = false;
    this.aimLatched = false;
    c.buttons = buttons | selectWeaponBits(this.weapon);
    return c;
  }

  /** Forgets presses that happened while paused. */
  clearLatched(): void {
    for (const code of [...this.bindings.jump, ...this.bindings.crouch, ...this.bindings.restart])
      this.keys.consumePress(code);
    this.fireLatched = false;
    this.aimHeld = false;
    this.aimLatched = false;
  }
}
