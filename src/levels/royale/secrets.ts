import type { Vec3 } from '../../sim/types';

/**
 * Where Halcyon Isle's secrets are (island life, map coordinates): render-only props the
 * Battle Royale's secrets (src/game/modes/royaleSecrets.ts) react to. None of them collides:
 * the island's boxes and bot graph stay as they were.
 */
export const ISLAND_SECRETS = {
  /** Ember Chapel: a bronze bell in a belfry on the bell tower's roof (13.6 m): the bell's middle, above head height. */
  bell: { x: 159.5, y: 16.1, z: 225.5 },
  /** Fire bowls (rim height): Stone Ring's east lintel, Frostkeep's gate, Sandspire's top. */
  bowls: [
    { x: 5, y: 6.65, z: -155.5 },
    { x: -199.5, y: 6.85, z: -139.8 },
    { x: -218.5, y: 8.85, z: 231.5 },
  ] as readonly Vec3[],
  /** Last Light: the lamp (the beacon's beam turns here) and where its gold chest appears. */
  lamp: { x: 0, y: 21.9, z: 276 },
  beaconChest: { x: -3.6, y: 20.4, z: 276 },
  /** Mirror Lake's duck: body and head (centre, radius), and where its golden egg is laid (its back). */
  duck: {
    body: { x: -109, y: 1.6, z: 113, r: 5 },
    head: { x: -106, y: 5, z: 113, r: 2.6 },
    egg: { x: -110.5, y: 3.6, z: 115 },
  },
  /** Crash Site: the saucer's dome top (feet height) and its beam's radius. */
  saucer: { x: -252, y: 4.6, z: 148, r: 2.4 },
  /** Echo Mesa: where shots ring back off the cliffs (middle, radius). */
  mesa: { x: -92, z: -112, r: 70 },
} as const;
