import { GUN_BLOCKS, GUN_GLOW, Part, Surface, type Block, type BlockDetail } from './figureParts';
import type { GarmentRing } from './figureShapes';

/**
 * The crew robots (2026-11-16, the user's "Recoil Sculpt V9" concept): one shared body with
 * a boxy cream head, dark eye slits, ear modules, elbows and gloves, dressed in one of three
 * outfits. Same joints and the same 0.8 x 1.8 m body as before: the clothes are looks only,
 * the hit box and the head zone stay where they were (the head plate keeps its size).
 */
export type OutfitKind = 'jersey' | 'jacket' | 'hoodie';
/**
 * What makes the second robot of an outfit its own silhouette: a long-sleeved jersey with a
 * headset, a jacket with a backpack, a hoodie with a neck warmer, side pockets and a hip bag.
 */
export type OutfitExtra = 'headset' | 'backpack' | 'cargo';

export interface Outfit {
  kind: OutfitKind;
  /** The dyed garment (torso and sleeves; finishes and team colors replace it). */
  jacket: number;
  /** Head, forearm shells and trim. */
  cream: number;
  extra?: OutfitExtra;
}

const FRAME_PAINT = 0x303039;
const YELLOW = 0xe8ab27;
const GLOVE = 0x20252c;
const STRIPE = 0x8cc3d6;
const CAP = 0x3c5779;
const KNEE_PATCH = 0xc5a57c;
const BADGE = 0xff8a23;

/** Cross-sections (`garmentGeometry`): height, width, depth, x shift, z shift. */
const RINGS = {
  pelvis: [
    [-0.5, 0.8, 0.88],
    [-0.1, 1, 1],
    [0.5, 0.88, 0.9],
  ],
  torso: [
    [-0.5, 0.87, 0.93],
    [-0.37, 0.97, 1, 0.01],
    [0.02, 1, 1],
    [0.3, 0.98, 0.97],
    [0.5, 0.76, 0.8],
  ],
  bareArm: [
    [-0.5, 0.58, 0.65],
    [-0.28, 0.94, 0.95],
    [0.15, 1, 1],
    [0.4, 0.83, 0.9],
    [0.5, 0.48, 0.64],
  ],
  forearm: [
    [-0.5, 0.7, 0.78],
    [-0.25, 0.88, 0.94],
    [0.25, 1, 1],
    [0.5, 0.78, 0.82],
  ],
  glove: [
    [-0.5, 0.67, 0.76],
    [-0.25, 0.95, 1],
    [0.24, 1, 1],
    [0.5, 0.72, 0.78],
  ],
  straight: [
    [-0.5, 1, 1],
    [0.5, 1, 1],
  ],
  shoe: [
    [-0.5, 0.97, 1],
    [-0.3, 1, 1],
    [0, 0.96, 0.94, 0, 0.015],
    [0.28, 0.8, 0.71, 0, 0.1],
    [0.5, 0.64, 0.51, 0, 0.18],
  ],
  sole: [
    [-0.5, 0.91, 0.96],
    [-0.23, 1, 1],
    [0.28, 1, 1],
    [0.5, 0.94, 0.96],
  ],
  // Just outside the sole where the shoe sits on it (the sole is 0.965 x 0.977 there).
  soleEdge: [
    [-0.5, 0.98, 0.99],
    [0.5, 0.975, 0.985],
  ],
  ankle: [
    [-0.5, 1, 1],
    [0.2, 0.92, 0.9],
    [0.5, 0.85, 0.85],
  ],
  pack: [
    [-0.5, 0.9, 0.8],
    [-0.35, 1, 1],
    [0.35, 1, 1],
    [0.5, 0.85, 0.7, 0, -0.05],
  ],
  cap: [
    [-0.5, 1, 1],
    [0.1, 0.95, 0.92],
    [0.5, 0.72, 0.7, 0, 0.035],
  ],
} satisfies Record<string, GarmentRing[]>;

/** Rings that lean outward or inward on one side: `side` -1 left, 1 right. */
const sleeve = (side: number): GarmentRing[] => [
  [-0.5, 0.64, 0.7],
  [-0.34, 0.8, 0.85, -side * 0.05],
  [0, 1, 1, side * 0.02],
  [0.28, 0.95, 0.94],
  [0.5, 0.61, 0.66],
];
const shorts = (side: number): GarmentRing[] => [
  [-0.5, 1.1, 1.02, side * 0.025],
  [-0.37, 1.05, 1.02],
  [0.05, 1.03, 1.04, -side * 0.02],
  [0.5, 0.83, 0.83],
];
const trousers = (side: number): GarmentRing[] => [
  [-0.5, 0.84, 0.86, side * 0.03],
  [-0.25, 1.1, 1.04, side * 0.04, -0.025],
  [0.1, 1.04, 1.04, -side * 0.02],
  [0.5, 0.83, 0.86],
];
const trouserLeg = (side: number): GarmentRing[] => [
  [-0.5, 0.65, 0.7],
  [-0.32, 0.76, 0.82, side * 0.05],
  [0.1, 1.05, 1.0, -side * 0.035],
  [0.5, 0.95, 0.94],
];

/** A crew block: its own paint (shade unused), material class and shape. */
function part(
  p: number,
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  paint: number,
  surface: number,
  detail: BlockDetail = {},
): Block {
  return [p, size[0], size[1], size[2], at[0], at[1], at[2], 1, paint, { ...detail, surface }];
}
const garment = (rings: readonly GarmentRing[], extra: BlockDetail = {}): BlockDetail => ({
  shape: 'garment',
  rings,
  ...extra,
});
const DYED: BlockDetail = { dye: 1 };

/** The body and glow blocks of a crew robot in `outfit`. */
export function crewBlocks(outfit: Outfit): { body: Block[]; glow: Block[] } {
  const { kind, jacket, cream, extra } = outfit;
  const jersey = kind === 'jersey';
  const hoodie = kind === 'hoodie';
  /** The headset jersey has sleeves like the jacket. */
  const sleeved = !jersey || extra === 'headset';
  const { fabric, paint, metal, rubber, glass } = Surface;
  const body: Block[] = [
    // Head: neck, the head plate (the head zone's size), ear modules.
    part(Part.head, [0.12, 0.06, 0.12], [0, 1.54, 0], FRAME_PAINT, paint),
    part(Part.head, [0.36, 0.24, 0.36], [0, 1.68, 0], cream, paint),
    // Pelvis and the short top: body, hem, collar at the back.
    part(
      Part.fixed,
      [0.44, 0.16, 0.3],
      [0, 0.9, 0],
      hoodie ? cream : FRAME_PAINT,
      paint,
      garment(RINGS.pelvis),
    ),
    part(Part.torso, [0.6, 0.43, 0.44], [0, 1.285, 0], jacket, fabric, garment(RINGS.torso, DYED)),
    part(Part.torso, [0.54, 0.065, 0.4], [0, 1.04, 0], jacket, fabric, DYED),
    part(Part.torso, [0.26, 0.055, 0.14], [0, 1.51, 0.22], jacket, fabric, DYED),
  ];
  for (const side of [-1, 1]) {
    const x = side * 0.36;
    const arm = side < 0 ? Part.armL : Part.armR;
    const forearm = side < 0 ? Part.forearmL : Part.forearmR;
    const leg = side < 0 ? Part.legL : Part.legR;
    const shin = side < 0 ? Part.shinL : Part.shinR;
    const shoe = jersey ? cream : FRAME_PAINT;
    body.push(
      // Eye slit (a dark recess; its light is in the glow) and ear module.
      part(Part.head, [0.07, 0.04, 0.012], [side * 0.075, 1.7, -0.187], FRAME_PAINT, glass, {
        shape: 'panel',
        edge: 0.007,
      }),
      part(Part.head, [0.065, 0.15, 0.15], [side * 0.205, 1.68, 0], FRAME_PAINT, rubber, {
        shape: 'cylinderX',
      }),
      // Upper arm: bare in the jersey, a sleeve otherwise (0.23 wide: its outward lean stays
      // inside the body).
      sleeved
        ? part(arm, [0.23, 0.32, 0.29], [x, 1.29, 0], jacket, fabric, garment(sleeve(side), DYED))
        : part(arm, [0.23, 0.32, 0.29], [x, 1.29, 0], FRAME_PAINT, paint, garment(RINGS.bareArm)),
      // Forearm: cuff, elbow joint, shell and glove.
      sleeved
        ? part(forearm, [0.17, 0.08, 0.23], [x, 1.105, 0], jacket, paint, DYED)
        : part(forearm, [0.17, 0.08, 0.23], [x, 1.105, 0], FRAME_PAINT, paint),
      part(forearm, [0.12, 0.16, 0.14], [x, 0.99, 0], FRAME_PAINT, paint),
      part(forearm, [0.16, 0.1, 0.12], [x, 1.1, 0], FRAME_PAINT, metal, { shape: 'cylinderX' }),
      part(forearm, [0.165, 0.16, 0.17], [x, 0.99, -0.015], cream, paint, garment(RINGS.forearm)),
      part(forearm, [0.17, 0.13, 0.21], [x, 0.845, -0.02], GLOVE, rubber, garment(RINGS.glove)),
      // Thigh: shorts with a cream hem in the jersey, trousers otherwise.
      part(
        leg,
        [0.255, 0.34, 0.29],
        [side * 0.15, 0.69, 0],
        hoodie ? cream : FRAME_PAINT,
        fabric,
        garment(jersey ? shorts(side) : trousers(side)),
      ),
      // Shin, shoe, sole and the sneaker's ankle, tongue and two straps.
      part(shin, [0.14, 0.26, 0.17], [side * 0.15, 0.34, 0], FRAME_PAINT, paint),
      part(shin, [0.25, 0.15, 0.34], [side * 0.15, 0.135, -0.04], shoe, paint, garment(RINGS.shoe)),
      part(
        shin,
        [0.26, 0.065, 0.36],
        [side * 0.15, 0.04, -0.05],
        hoodie ? YELLOW : cream,
        paint,
        garment(RINGS.sole),
      ),
      part(
        shin,
        [0.16, 0.14, 0.18],
        [side * 0.15, 0.22, 0.015],
        shoe,
        fabric,
        garment(RINGS.ankle),
      ),
      part(shin, [0.1, 0.115, 0.025], [side * 0.15, 0.22, -0.085], shoe, fabric, {
        shape: 'panel',
        edge: 0.01,
      }),
    );
    for (const y of [0.175, 0.215]) {
      body.push(
        part(
          shin,
          [0.135, 0.018, 0.028],
          [side * 0.15, y, -0.107],
          jersey ? FRAME_PAINT : cream,
          fabric,
          {
            shape: 'panel',
            edge: 0.005,
          },
        ),
      );
    }
    if (jersey) {
      body.push(
        part(
          leg,
          [0.28, 0.065, 0.25],
          [side * 0.15, 0.505, 0],
          cream,
          fabric,
          garment(RINGS.straight),
        ),
        // Cream piping down the jersey's front.
        part(Part.torso, [0.035, 0.28, 0.025], [side * 0.275, 1.245, -0.23], cream, fabric),
      );
    } else {
      body.push(
        part(
          shin,
          [0.23, 0.3, 0.25],
          [side * 0.15, 0.4, 0],
          hoodie ? cream : FRAME_PAINT,
          fabric,
          garment(trouserLeg(side)),
        ),
      );
    }
    if (hoodie) {
      body.push(
        part(
          leg,
          [0.18, 0.17, 0.055],
          [side * 0.16, 0.69, -0.17],
          KNEE_PATCH,
          fabric,
          garment(trousers(side)),
        ),
      );
    }
  }
  if (jersey) {
    body.push(
      part(Part.torso, [0.18, 0.18, 0.012], [0, 1.31, -0.228], cream, fabric, {
        shape: 'cylinderZ',
      }),
    );
  } else if (kind === 'jacket') {
    body.push(
      part(Part.torso, [0.024, 0.4, 0.025], [0, 1.28, -0.235], FRAME_PAINT, fabric),
      part(Part.torso, [0.55, 0.075, 0.018], [0, 1.28, -0.244], STRIPE, fabric, { roll: 0.36 }),
      part(Part.torso, [0.36, 0.1, 0.15], [0, 1.49, 0.2], jacket, fabric, DYED),
    );
  } else {
    body.push(
      part(Part.torso, [0.19, 0.4, 0.025], [0, 1.28, -0.235], cream, fabric),
      part(Part.torso, [0.4, 0.13, 0.18], [0, 1.49, 0.2], YELLOW, fabric),
      part(Part.armL, [0.13, 0.09, 0.025], [-0.36, 1.32, -0.16], BADGE, fabric),
    );
    if (extra !== 'cargo') {
      body.push(
        // The cap ends at the top of the body (1.8 m): nothing looks taller than the hit box.
        part(Part.head, [0.4, 0.06, 0.38], [0, 1.77, 0.01], CAP, paint, garment(RINGS.cap)),
        part(Part.head, [0.19, 0.035, 0.22], [-0.18, 1.76, 0.015], CAP, paint),
      );
    }
  }
  if (extra) body.push(...extraBlocks(extra, cream));
  for (const [p, w, h, d, x, y, z, shade] of GUN_BLOCKS)
    body.push([p, w, h, d, x, y, z, shade, FRAME_PAINT]);
  // Lit eyes (inside the dark slits) and the guns' strips: the robot's or finish's glow.
  const glow: Block[] = [...GUN_GLOW];
  for (const side of [-1, 1]) {
    glow.push(
      lit(Part.head, [0.058, 0.026, 0.004], [side * 0.075, 1.7, -0.1945], {
        shape: 'panel',
        edge: 0.005,
      }),
      // A glowing line around the sole's top edge (it shows the finish's glow at any distance):
      // the sole's own outline, a few mm larger.
      lit(
        side < 0 ? Part.shinL : Part.shinR,
        [0.26, 0.008, 0.36],
        [side * 0.15, 0.0705, -0.05],
        garment(RINGS.soleEdge),
      ),
    );
  }
  glow.push(...pipingGlow(kind, extra));
  return { body, glow };
}

/** A glowing block (the glow mesh: the robot's or finish's glow color). */
function lit(
  p: number,
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  detail?: BlockDetail,
): Block {
  const [w, h, d] = size;
  const [x, y, z] = at;
  return detail ? [p, w, h, d, x, y, z, 1, undefined, detail] : [p, w, h, d, x, y, z, 1];
}

/** The jacket stripe's roll and half width: its two edges sit this far across the roll. */
const STRIPE_ROLL = 0.36;
const STRIPE_EDGE = 0.0435;

/** Thin glowing piping on each outfit (finishes show in more than the eyes). */
function pipingGlow(kind: OutfitKind, extra: OutfitExtra | undefined): Block[] {
  const glow: Block[] = [];
  if (kind === 'jersey') {
    // A rim around the chest emblem.
    glow.push(lit(Part.torso, [0.2, 0.2, 0.006], [0, 1.31, -0.2245], { shape: 'cylinderZ' }));
  } else if (kind === 'jacket') {
    // Both edges of the diagonal stripe and the zipper pull.
    for (const side of [-1, 1]) {
      const dx = -Math.sin(STRIPE_ROLL) * STRIPE_EDGE * side;
      const dy = Math.cos(STRIPE_ROLL) * STRIPE_EDGE * side;
      glow.push(
        lit(Part.torso, [0.55, 0.01, 0.006], [dx, 1.28 + dy, -0.252], { roll: STRIPE_ROLL }),
      );
    }
    glow.push(lit(Part.torso, [0.03, 0.045, 0.008], [0, 1.43, -0.25]));
  } else {
    // The hoodie's drawstrings.
    for (const side of [-1, 1]) {
      glow.push(lit(Part.torso, [0.012, 0.11, 0.006], [side * 0.05, 1.42, -0.251]));
    }
  }
  if (extra === 'backpack') glow.push(lit(Part.torso, [0.22, 0.012, 0.006], [0, 1.4, 0.343]));
  if (extra === 'cargo') glow.push(lit(Part.torso, [0.03, 0.03, 0.006], [0.2, 1.08, -0.263]));
  return glow;
}

/** The blocks of an outfit's extra (its own silhouette; all inside the body). */
function extraBlocks(extra: OutfitExtra, cream: number): Block[] {
  const { fabric, paint, rubber } = Surface;
  const out: Block[] = [];
  if (extra === 'headset') {
    // A band over the head between the ear modules (its top at 1.8 m) and wristbands.
    out.push(part(Part.head, [0.44, 0.025, 0.06], [0, 1.7875, 0], FRAME_PAINT, rubber));
    for (const side of [-1, 1]) {
      const forearm = side < 0 ? Part.forearmL : Part.forearmR;
      out.push(
        part(
          forearm,
          [0.175, 0.04, 0.18],
          [side * 0.36, 0.92, -0.015],
          cream,
          fabric,
          garment(RINGS.straight),
        ),
      );
    }
  } else if (extra === 'backpack') {
    // A pack on the back, two shoulder straps in front.
    out.push(
      part(
        Part.torso,
        [0.38, 0.34, 0.12],
        [0, 1.29, 0.28],
        FRAME_PAINT,
        fabric,
        garment(RINGS.pack),
      ),
      part(Part.torso, [0.26, 0.09, 0.03], [0, 1.2, 0.35], STRIPE, fabric),
    );
    for (const side of [-1, 1]) {
      out.push(
        part(Part.torso, [0.045, 0.36, 0.02], [side * 0.13, 1.3, -0.236], FRAME_PAINT, fabric),
      );
    }
  } else {
    // A neck warmer, side pockets on the thighs and a bag on the right hip with its strap.
    out.push(
      part(Part.torso, [0.3, 0.09, 0.3], [0, 1.53, 0.01], YELLOW, fabric, garment(RINGS.straight)),
    );
    for (const side of [-1, 1]) {
      const leg = side < 0 ? Part.legL : Part.legR;
      out.push(part(leg, [0.05, 0.13, 0.15], [side * 0.29, 0.65, 0], KNEE_PATCH, fabric));
    }
    out.push(
      part(Part.torso, [0.6, 0.04, 0.012], [0, 1.28, -0.246], FRAME_PAINT, fabric, { roll: -0.7 }),
      part(
        Part.torso,
        [0.17, 0.13, 0.08],
        [0.2, 1.08, -0.22],
        FRAME_PAINT,
        paint,
        garment(RINGS.pack),
      ),
    );
  }
  return out;
}
