import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { GUN_SKINS, ROBOT_FINISHES } from '../game/economy/catalog';
import { ALL_CONTRACTS, MODE_LABELS } from '../game/economy/contracts';
import { ROBOTS } from '../render/robots';
import { ACTION_LABELS } from '../input/bindings';
import { QUALITY_LABELS } from '../render/quality';
import { CROSSHAIR_STYLES } from '../ui/crosshair';
import { TIER_NAMES } from '../game/modes/royaleLoot';
import { SUPPLY_NAMES } from '../game/modes/royaleSupplies';
import { TEAM_NAMES } from '../ui/tdmHud';
import { ARENAS, ROYALE_INFO } from '../levels/arenas';

/** Node only (tests and tools): every English text the game shows through `t()`. */

const CALL = /\bt\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [p] : [];
  });
}

function unescape(s: string): string {
  return s.replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n');
}

/** Literal `t('...')` texts in the source (template texts with `${}` are not keys). */
export function literalKeys(root: string): Set<string> {
  const keys = new Set<string>();
  for (const f of files(root)) {
    if (f.includes(join('src', 'i18n'))) continue;
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(CALL)) {
      const text = m[2] ?? '';
      if (m[1] === '`' && text.includes('${')) continue;
      keys.add(unescape(text));
    }
  }
  return keys;
}

/** Texts that reach `t()` as data: skins, finishes, contracts, modes, ledger lines. */
export function dataKeys(): Set<string> {
  const keys = new Set<string>();
  for (const s of GUN_SKINS) {
    keys.add(s.name);
    keys.add(s.blurb);
  }
  for (const f of ROBOT_FINISHES) keys.add(f.name);
  for (const r of ROBOTS) {
    keys.add(r.name);
    keys.add(r.blurb);
  }
  for (const l of ALL_CONTRACTS) {
    keys.add(l.title);
    for (const s of l.steps) keys.add(s.text);
  }
  for (const v of Object.values(MODE_LABELS)) keys.add(v);
  for (const v of Object.values(ACTION_LABELS)) keys.add(v);
  for (const v of Object.values(QUALITY_LABELS)) keys.add(v);
  for (const [, label] of CROSSHAIR_STYLES) keys.add(label);
  for (const v of [...TIER_NAMES, ...SUPPLY_NAMES, ...TEAM_NAMES]) keys.add(v);
  for (const a of [...ARENAS, ROYALE_INFO]) keys.add(a.blurb);
  for (const k of DATA_TEXTS) keys.add(k);
  return keys;
}

/** Other texts passed to `t()` from variables (gun names, ledger reasons, ...). */
export const DATA_TEXTS: readonly string[] = [
  'Pistol',
  'Sniper',
  'SMG',
  'Knife',
  'Kills',
  'Duel',
  'Brawl',
  'Team Deathmatch',
  'Battle Royale',
  'Online duel',
  'Time trial',
  'Aim training',
  'First win of the day',
  'Welcome credit',
  'Daily shop visit',
  'First bronze medal',
  'First silver medal',
  'First gold medal',
  'Weapons',
  'Robot',
  'Contracts',
  'Shop',
  'Common',
  'Rare',
  'Epic',
  'Legendary',
  'Easy',
  'Medium',
  'Hard',
  'Insane',
  'gold',
  'silver',
  'bronze',
  // Messages the game server sends (the client shows them through t()).
  'Friend request sent.',
  'You are friends now.',
  'That is your own code.',
  'No player has that code.',
  'You already added this player.',
  'That friends list is full.',
  'Please reload the page.',
  'Too many attempts. Wait a minute.',
  'Not on your list.',
  'Unknown arena.',
  'Your friend cannot play right now.',
  'You already have a request open.',
  'Busy with another request.',
  'Too many requests. Wait a minute.',
  'The server is full right now. Please try again in a few minutes.',
  'version mismatch: reload the page',
  'no room with that code',
  'already in a room',
  'unknown bot',
  'unknown arena',
  'room is full',
  'bad message',
  'Small',
  'Large',
  'Huge',
  'Dusk',
  'Golden hour',
  'Haze',
  'Morning',
  'Noon',
  'Sunset',
];
