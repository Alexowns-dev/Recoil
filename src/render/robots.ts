import { crewBlocks, type Outfit } from './crew';
import type { Block } from './figureParts';

/** The robots a player can be (v3 M30), and what the bots wear. */
export type RobotId = 'standard' | 'scout' | 'brute' | 'sentinel' | 'ronin' | 'warden';

export interface RobotInfo {
  id: RobotId;
  name: string;
  blurb: string;
  /** Player level that unlocks it (1: from the start). */
  level: number;
  /** Its glowing parts (eyes, gun strips): the robot's own color. */
  glow: number;
  /** What it wears (the crew robots, 2026-11-16). */
  outfit: Outfit;
}

const CREAM = 0xe7cba1;

export const ROBOTS: readonly RobotInfo[] = [
  {
    id: 'standard',
    name: 'Block',
    blurb: 'Teal jersey, cream trim and dark shorts.',
    level: 1,
    glow: 0xfff1b0,
    outfit: { kind: 'jersey', jacket: 0x25858c, cream: CREAM },
  },
  {
    id: 'scout',
    name: 'Flip',
    blurb: 'Cropped red jacket, diagonal stripe and relaxed trousers.',
    level: 1,
    glow: 0x7ff5ff,
    outfit: { kind: 'jacket', jacket: 0xb64033, cream: CREAM },
  },
  {
    id: 'brute',
    name: 'Block • Deep Teal',
    blurb: 'Deep teal long-sleeved jersey, a headset and wristbands.',
    level: 1,
    glow: 0xffb35c,
    outfit: { kind: 'jersey', jacket: 0x285b61, cream: CREAM, extra: 'headset' },
  },
  {
    id: 'sentinel',
    name: 'Flip • Violet',
    blurb: 'Violet jacket, an ice-blue stripe and a backpack.',
    level: 5,
    glow: 0x8fb8ff,
    outfit: { kind: 'jacket', jacket: 0x703d80, cream: CREAM, extra: 'backpack' },
  },
  {
    id: 'ronin',
    name: 'Patch',
    blurb: 'Dark jacket, yellow hood, blue cap and cargo trousers.',
    level: 10,
    glow: 0xff4d5e,
    outfit: { kind: 'hoodie', jacket: 0x383640, cream: CREAM },
  },
  {
    id: 'warden',
    name: 'Patch • Gold',
    blurb: 'Gold cargo trousers with side pockets, a neck warmer and a hip bag.',
    level: 20,
    glow: 0xb6ff7a,
    outfit: { kind: 'hoodie', jacket: 0x383640, cream: 0xbca77c, extra: 'cargo' },
  },
];

export function robotInfo(id: string): RobotInfo {
  return ROBOTS.find((r) => r.id === id) ?? (ROBOTS[0] as RobotInfo);
}

/** Robots the bots wear: one of each outfit and the violet jacket. */
export const BOT_ROBOTS: readonly RobotId[] = ['standard', 'scout', 'ronin', 'sentinel'];

/**
 * A robot's blocks. Looks only: all stay inside the 0.8 x 1.8 m body (the cap at most a few
 * cm above), so the hit box still matches what you see.
 */
export function robotBlocks(id: RobotId): { body: Block[]; glow: Block[] } {
  return crewBlocks(robotInfo(id).outfit);
}
