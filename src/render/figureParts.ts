import type { GarmentRing } from './figureShapes';

/**
 * Animated parts. Each rotates about the X axis (forward/back) around its own pivot;
 * head and arms also follow the torso, shins (with the feet) follow their thigh, forearms
 * (with the hands) follow their upper arm. Index = slot in the pose uniform.
 */
export const Part = {
  torso: 0,
  head: 1,
  /** Upper arms: swing at the shoulder. */
  armL: 2,
  armR: 3,
  legL: 4,
  legR: 5,
  /** Moves only with the whole figure (pelvis, classic block). */
  fixed: 6,
  /** Lower legs: bend at the knee (negative = heel back). */
  shinL: 7,
  shinR: 8,
  /**
   * The three guns in the right hand (M16). Their pose value is a scale (0 hidden, 1
   * shown) around the hand; they follow the right forearm.
   */
  gunPistol: 9,
  gunSniper: 10,
  gunSmg: 11,
  /** The knife (M22). */
  gunKnife: 12,
  /** Forearms with the hands (crew robots 2026-11-16): bend at the elbow (+ = forward). */
  forearmL: 13,
  forearmR: 14,
} as const;
export const PART_COUNT = 15;
/** First gun part; gun `WeaponId` w is part `FIRST_GUN + w`. */
export const FIRST_GUN = Part.gunPistol;
export const LAST_GUN = Part.gunKnife;
/** The right hand, where guns are held and scale from. */
const HAND: [number, number, number] = [0.36, 0.8, 0];
/** Hip height of the legs in design units (the shins' second joint). */
export const HIP_Y = 0.86;
/** Elbow height in design units (the forearms' joint). */
export const ELBOW_Y = 1.1;
/** Slot in the pose after the part angles: the upper body's twist about the vertical axis. */
export const TWIST = PART_COUNT;
/**
 * Slots for the arms turning in at the shoulder (radians about the vertical axis, M19):
 * aiming, the left hand reaches across to the gun (two-handed hold).
 */
export const ARM_YAW_L = PART_COUNT + 1;
export const ARM_YAW_R = PART_COUNT + 2;
export const POSE_SIZE = PART_COUNT + 3;

/** Where each part turns (design units: 1.8 m tall, 0.8 m wide body, origin at the feet). */
export const PIVOTS: readonly [number, number, number][] = [
  [0, 0.95, 0],
  [0, 1.52, 0],
  [-0.36, 1.42, 0],
  [0.36, 1.42, 0],
  [-0.15, HIP_Y, 0],
  [0.15, HIP_Y, 0],
  [0, 0, 0],
  [-0.15, 0.45, 0],
  [0.15, 0.45, 0],
  HAND,
  HAND,
  HAND,
  HAND,
  [-0.36, ELBOW_Y, 0],
  [0.36, ELBOW_Y, 0],
];

/** Material class of a crew part (`crewSurfaces.ts`); 0: the plain figure material. */
export const Surface = { plain: 0, fabric: 1, paint: 2, metal: 3, rubber: 4, glass: 5 } as const;

/** How a block is shaped and finished beyond a plain box. */
export interface BlockDetail {
  /** Tailored cross-sections (`garmentGeometry`) instead of a box. */
  shape?: 'garment' | 'panel' | 'cylinderX' | 'cylinderZ';
  rings?: readonly GarmentRing[];
  /** Panel: the cut corner (m in design units). */
  edge?: number;
  /** Radians the block turns about Z (a diagonal stripe). */
  roll?: number;
  /** 1: takes the finish / team color (`uCrewTint`). */
  dye?: number;
  surface?: number;
}

/**
 * [part, width, height, depth, x, y (center), z, shade, paint?, detail?]; -Z is the front.
 * Shade 1 = the figure's main color; a `paint` (sRGB hex) replaces it with its own color.
 */
export type Block = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  (number | undefined)?,
  BlockDetail?,
];

/** Shade of frame and joint parts relative to the main color. */
export const FRAME = 0.32;

/**
 * Guns, held along the forearm: they point forward when the arm aims (-Z in this rest pose
 * is up when aiming, +Z is down).
 */
export const GUN_BLOCKS: readonly Block[] = [
  [Part.gunPistol, 0.08, 0.34, 0.11, 0.36, 0.63, -0.04, FRAME],
  [Part.gunSniper, 0.06, 0.8, 0.08, 0.36, 0.42, -0.04, FRAME],
  [Part.gunSniper, 0.09, 0.2, 0.13, 0.36, 0.86, -0.02, 1],
  [Part.gunSniper, 0.06, 0.26, 0.07, 0.36, 0.62, -0.13, FRAME],
  [Part.gunSmg, 0.09, 0.42, 0.12, 0.36, 0.61, -0.04, FRAME],
  [Part.gunSmg, 0.06, 0.09, 0.17, 0.36, 0.7, 0.1, 1],
  [Part.gunKnife, 0.03, 0.1, 0.05, 0.36, 0.8, -0.02, 1],
  [Part.gunKnife, 0.014, 0.3, 0.06, 0.36, 0.6, -0.03, FRAME],
];

/** The guns' glowing strips. */
export const GUN_GLOW: readonly Block[] = [
  [Part.gunPistol, 0.03, 0.22, 0.012, 0.36, 0.6, -0.1, 1],
  [Part.gunSniper, 0.04, 0.02, 0.05, 0.36, 0.5, -0.13, 1],
  [Part.gunSniper, 0.025, 0.5, 0.012, 0.36, 0.4, -0.085, 1],
  [Part.gunSmg, 0.03, 0.3, 0.012, 0.36, 0.6, -0.105, 1],
  [Part.gunKnife, 0.016, 0.26, 0.008, 0.36, 0.6, 0.0, 1],
];
