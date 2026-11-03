import { FIGURES, FRAME, Part, type Block } from './figures';

/** The robots a player can be (v3 M30), and what the bots wear. */
export type RobotId = 'standard' | 'scout' | 'brute' | 'sentinel' | 'ronin' | 'warden';

export interface RobotInfo {
  id: RobotId;
  name: string;
  blurb: string;
  /** Player level that unlocks it (1: from the start). */
  level: number;
  /** Its glowing parts (eyes, core): the robot's own color. */
  glow: number;
}

export const ROBOTS: readonly RobotInfo[] = [
  {
    id: 'standard',
    name: 'Automaton',
    blurb: 'The classic stone plate frame.',
    level: 1,
    glow: 0xfff1b0,
  },
  {
    id: 'scout',
    name: 'Scout',
    blurb: 'Slim plates, two round eyes, an antenna.',
    level: 1,
    glow: 0x7ff5ff,
  },
  {
    id: 'brute',
    name: 'Brute',
    blurb: 'Broad shoulders and a heavy jaw.',
    level: 1,
    glow: 0xffb35c,
  },
  {
    id: 'sentinel',
    name: 'Sentinel',
    blurb: 'A crested helm and a cape plate.',
    level: 5,
    glow: 0x8fb8ff,
  },
  {
    id: 'ronin',
    name: 'Ronin',
    blurb: 'Horned helm, side blades, a red eye slit.',
    level: 10,
    glow: 0xff4d5e,
  },
  {
    id: 'warden',
    name: 'Warden',
    blurb: 'Full armor, a visor grid and a mast.',
    level: 20,
    glow: 0xb6ff7a,
  },
];

export function robotInfo(id: string): RobotInfo {
  return ROBOTS.find((r) => r.id === id) ?? (ROBOTS[0] as RobotInfo);
}

/** Robots the bots wear (the free ones): every bot looks a little different. */
export const BOT_ROBOTS: readonly RobotId[] = ['standard', 'scout', 'brute', 'sentinel'];

type Blocks = { body: Block[]; glow: Block[] };

/** Scales a block's width (x) and depth (z) and its x position (`side` to move it out). */
function widen(b: Block, w: number, d = 1, side = 1): Block {
  return [b[0], b[1] * w, b[2], b[3] * d, b[4] * side, b[5], b[6], b[7]];
}

/** The head blocks of the base robot, by their y (the head plate sits at 1.68). */
const isHeadPlate = (b: Block): boolean => b[0] === Part.head && b[5] === 1.68 && b[1] === 0.36;
const isChest = (b: Block): boolean => b[0] === Part.torso && b[5] === 1.33 && b[1] === 0.64;
const isShoulder = (b: Block): boolean => b[0] === Part.torso && b[5] === 1.48;
const isPad = (b: Block): boolean => b[0] === Part.torso && b[5] === 1.56;
const isVisor = (b: Block): boolean => b[0] === Part.head && b[5] === 1.7 && b[1] === 0.26;

/**
 * Each robot is the base automaton with some blocks reshaped and a few added. Looks only:
 * all stay inside the 0.8 x 1.8 m body (a crest or antenna at most a few cm above), so the
 * hit box still matches what you see.
 */
export function robotBlocks(id: RobotId): Blocks {
  const base = FIGURES.robot;
  const body = base.body.map((b) => [...b] as Block);
  const glow = base.glow.map((b) => [...b] as Block);
  const swap = (list: Block[], test: (b: Block) => boolean, f: (b: Block) => Block): void => {
    for (let i = 0; i < list.length; i++) if (test(list[i] as Block)) list[i] = f(list[i] as Block);
  };
  const remove = (list: Block[], test: (b: Block) => boolean): Block[] =>
    list.filter((b) => !test(b));
  switch (id) {
    case 'scout': {
      swap(body, isChest, (b) => widen(b, 0.84, 0.9));
      swap(body, isHeadPlate, () => [Part.head, 0.3, 0.22, 0.32, 0, 1.68, 0, 1]);
      swap(body, isPad, (b) => widen(b, 0.7, 0.8));
      body.push([Part.head, 0.03, 0.12, 0.03, 0.11, 1.82, 0.06, FRAME]);
      const g = remove(glow, isVisor);
      g.push([Part.head, 0.07, 0.05, 0.02, -0.07, 1.7, -0.165, 1]);
      g.push([Part.head, 0.07, 0.05, 0.02, 0.07, 1.7, -0.165, 1]);
      g.push([Part.head, 0.045, 0.045, 0.045, 0.11, 1.88, 0.06, 1]);
      return { body, glow: g };
    }
    case 'brute': {
      swap(body, isChest, (b) => widen(b, 1.14, 1.08));
      swap(body, isShoulder, (b) => widen(b, 1.15, 1.15));
      swap(body, isPad, (b) => [b[0], 0.26, 0.1, 0.44, b[4], 1.57, 0, 1.12]);
      swap(body, isHeadPlate, () => [Part.head, 0.4, 0.2, 0.38, 0, 1.64, 0, 1]);
      body.push([Part.head, 0.34, 0.08, 0.06, 0, 1.56, -0.19, FRAME]);
      swap(glow, isVisor, () => [Part.head, 0.32, 0.04, 0.02, 0, 1.67, -0.2, 1]);
      return { body, glow };
    }
    case 'sentinel': {
      body.push([Part.head, 0.06, 0.08, 0.34, 0, 1.83, 0.01, 1.12]);
      body.push([Part.torso, 0.5, 0.62, 0.03, 0, 1.08, 0.38, 0.8]);
      swap(glow, isVisor, () => [Part.head, 0.26, 0.035, 0.02, 0, 1.71, -0.19, 1]);
      glow.push([Part.head, 0.035, 0.12, 0.02, 0, 1.65, -0.19, 1]);
      return { body, glow };
    }
    case 'ronin': {
      body.push([Part.head, 0.04, 0.12, 0.04, -0.15, 1.83, -0.04, 1.12]);
      body.push([Part.head, 0.04, 0.12, 0.04, 0.15, 1.83, -0.04, 1.12]);
      body.push([Part.head, 0.38, 0.04, 0.4, 0, 1.79, 0, FRAME]);
      body.push([Part.armL, 0.03, 0.34, 0.16, -0.46, 0.98, 0, 1.12]);
      body.push([Part.armR, 0.03, 0.34, 0.16, 0.46, 0.98, 0, 1.12]);
      swap(glow, isVisor, () => [Part.head, 0.3, 0.03, 0.02, 0, 1.69, -0.19, 1]);
      return { body, glow };
    }
    case 'warden': {
      swap(body, isChest, (b) => widen(b, 1.08, 1.1));
      swap(body, isPad, (b) => [b[0], 0.24, 0.12, 0.42, b[4], 1.57, 0, 1.12]);
      body.push([Part.torso, 0.03, 0.34, 0.03, 0.14, 1.62, 0.33, FRAME]);
      body.push([Part.head, 0.38, 0.05, 0.38, 0, 1.79, 0, 1.12]);
      body.push([Part.fixed, 0.52, 0.12, 0.38, 0, 0.9, 0, 1.12]);
      const g = remove(glow, isVisor);
      for (const y of [1.66, 1.7, 1.74]) g.push([Part.head, 0.26, 0.02, 0.02, 0, y, -0.19, 1]);
      g.push([Part.torso, 0.04, 0.04, 0.04, 0.14, 1.8, 0.33, 1]);
      return { body, glow: g };
    }
    default:
      return { body, glow };
  }
}
