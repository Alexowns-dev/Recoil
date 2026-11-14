/**
 * Bindable actions (shooting stays on the left mouse button, aiming on the right). Keys and,
 * since v3 M29, the middle and side mouse buttons (`Mouse3`, `Mouse4`, `Mouse5`).
 */
export const ACTIONS = [
  'forward',
  'back',
  'left',
  'right',
  'jump',
  'sprint',
  'crouch',
  'restart',
  'weapon1',
  'weapon2',
  'weapon3',
  'weapon4',
  'lastWeapon',
  'debug',
  'clip',
  'use',
  'bandage',
  'medkit',
  'shieldCell',
  'battery',
  'heal',
  'shieldUp',
  'map',
] as const;
export type Action = (typeof ACTIONS)[number];

/** Up to two codes per action: `KeyboardEvent.code`s or mouse button codes. */
export type Bindings = Record<Action, string[]>;

export const MAX_KEYS_PER_ACTION = 2;

export const ACTION_LABELS: Record<Action, string> = {
  forward: 'Forward',
  back: 'Back',
  left: 'Left',
  right: 'Right',
  jump: 'Jump',
  sprint: 'Sprint (hold)',
  crouch: 'Crouch / slide',
  restart: 'Reload (duel) / restart run',
  weapon1: 'Pistol',
  weapon2: 'Sniper',
  weapon3: 'SMG',
  weapon4: 'Knife',
  lastWeapon: 'Last weapon',
  debug: 'Debug overlay',
  clip: 'Save clip (last 30 s)',
  use: 'Pick up / swap (Battle Royale)',
  bandage: 'Bandage (Battle Royale)',
  medkit: 'Medkit (Battle Royale)',
  shieldCell: 'Shield cell (Battle Royale)',
  battery: 'Shield battery (Battle Royale)',
  heal: 'Quick heal: picks bandage / medkit (Battle Royale)',
  shieldUp: 'Quick shield: picks cell / battery (Battle Royale)',
  map: 'Map (Battle Royale)',
};

/** SPEC 5.9 defaults. No Ctrl combinations (Ctrl+W closes the tab). */
export const defaultBindings: Bindings = {
  forward: ['KeyW'],
  back: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  jump: ['Space'],
  sprint: ['ShiftLeft'],
  crouch: ['KeyC'],
  restart: ['KeyR'],
  weapon1: ['Digit1'],
  weapon2: ['Digit2'],
  weapon3: ['Digit3'],
  weapon4: ['Digit4'],
  lastWeapon: ['KeyQ'],
  debug: ['KeyH'],
  clip: ['KeyK'],
  use: ['KeyF'],
  bandage: ['Digit5'],
  medkit: ['Digit6'],
  shieldCell: ['Digit7'],
  battery: ['Digit8'],
  heal: ['KeyX'],
  shieldUp: ['KeyV'],
  map: ['KeyM'],
};

/** Keys that never become game keys: menus, modifiers and browser shortcuts need them. */
const RESERVED = new Set([
  'Escape',
  'Tab',
  'ControlLeft',
  'ControlRight',
  'MetaLeft',
  'MetaRight',
  'AltLeft',
  'AltRight',
  'F5',
  'F11',
  'F12',
]);

/**
 * The code of a bindable mouse button (`MouseEvent.button`): middle (1) and the side
 * buttons back (3) and forward (4), named like most games do (Mouse 3/4/5). Left and right
 * stay shooting and aiming: null.
 */
export function mouseCode(button: number): string | null {
  return button === 1 ? 'Mouse3' : button === 3 ? 'Mouse4' : button === 4 ? 'Mouse5' : null;
}

export function isBindable(code: string): boolean {
  return code.length > 0 && !RESERVED.has(code);
}

export function cloneBindings(b: Bindings): Bindings {
  const out = {} as Bindings;
  for (const a of ACTIONS) out[a] = [...b[a]];
  return out;
}

/**
 * Puts `code` into `slot` of `action`. A key belongs to one action only, so it is
 * removed from wherever it was before. Returns a new object.
 */
export function rebind(b: Bindings, action: Action, slot: number, code: string): Bindings {
  if (!isBindable(code) || slot < 0 || slot >= MAX_KEYS_PER_ACTION) return b;
  const out = cloneBindings(b);
  for (const a of ACTIONS) out[a] = out[a].filter((c) => c !== code);
  const keys = out[action];
  if (slot < keys.length) keys[slot] = code;
  else keys.push(code);
  return out;
}

export function clearKey(b: Bindings, action: Action, slot: number): Bindings {
  const out = cloneBindings(b);
  out[action] = out[action].filter((_, i) => i !== slot);
  return out;
}

/** The item keys of br-supplies (one key per supply). */
const SUPPLY_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  'bandage',
  'medkit',
  'shieldCell',
  'battery',
]);

/**
 * Settings from before br-supplies: 5 and 6 were the heal and shield keys, now they are the
 * bandage and medkit keys (X and V stay the quick keys). Leaves other choices alone.
 */
function migrateSupplyKeys(raw: Record<string, unknown>): Record<string, unknown> {
  if ('bandage' in raw) return raw;
  const out = { ...raw };
  const drop = (a: string, code: string): void => {
    const v = out[a];
    if (Array.isArray(v)) out[a] = v.filter((c) => c !== code);
  };
  drop('heal', 'Digit5');
  drop('shieldUp', 'Digit6');
  return out;
}

/** Every code some stored action has. */
function storedCodes(stored: Record<string, unknown>): Set<string> {
  const codes = new Set<string>();
  for (const v of Object.values(stored))
    if (Array.isArray(v)) for (const c of v) if (typeof c === 'string') codes.add(c);
  return codes;
}

/** Turns stored data into valid bindings; anything unusable falls back to the default. */
export function sanitizeBindings(raw: unknown): Bindings {
  const out = cloneBindings(defaultBindings);
  if (typeof raw !== 'object' || raw === null) return out;
  const stored = migrateSupplyKeys(raw as Record<string, unknown>);
  const seen = new Set<string>();
  for (const a of ACTIONS) {
    const value = stored[a];
    if (!Array.isArray(value) && SUPPLY_ACTIONS.has(a)) {
      // New since br-supplies: its default only where no stored action has that key.
      out[a] = out[a].filter((c) => !seen.has(c) && !storedCodes(stored).has(c));
      out[a].forEach((c) => seen.add(c));
      continue;
    }
    if (!Array.isArray(value)) {
      // Missing (e.g. sprint in pre-M10 settings): the default, minus keys taken already.
      // Sprint comes before crouch, so the old crouch key Shift moves over to sprint.
      out[a] = out[a].filter((c) => !seen.has(c));
      out[a].forEach((c) => seen.add(c));
      continue;
    }
    const keys = value
      .filter((c): c is string => typeof c === 'string' && isBindable(c) && !seen.has(c))
      .slice(0, MAX_KEYS_PER_ACTION);
    keys.forEach((c) => seen.add(c));
    out[a] = keys;
  }
  return out;
}

export function boundCodes(b: Bindings): Set<string> {
  const codes = new Set<string>();
  for (const a of ACTIONS) for (const c of b[a]) codes.add(c);
  return codes;
}

/** Readable key name for menus, e.g. "KeyW" -> "W", "ShiftLeft" -> "Left Shift". */
export function keyLabel(code: string): string {
  if (code === 'Mouse3') return 'Mouse 3';
  if (code === 'Mouse4') return 'Mouse 4';
  if (code === 'Mouse5') return 'Mouse 5';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.endsWith('Left')) return `Left ${code.slice(0, -4)}`;
  if (code.endsWith('Right') && code !== 'ArrowRight') return `Right ${code.slice(0, -5)}`;
  return code.replace('Arrow', 'Arrow ');
}
