/**
 * `npm run netsim`: online duels between two bots over simulated links (SPEC M8). Reports
 * how often and how far the own predicted position had to be corrected, split into
 * corrections with no hit before (should be none: the prediction is exact) and after
 * being hit (the known core problem: impacts arrive with latency).
 */
import { TICK_RATE, type BotLevel } from '../src/sim/config';
import type { CorrectionCause } from '../src/net/client/netClient';
import { runNetDuel } from '../src/net/testing/netHarness';

const SECONDS = 60;
const SEEDS = [1, 2, 3, 4, 5];
const SNAP = 6; // m, larger corrections (and deaths/respawns) are shown at once
const SMOOTH_TAU_MS = 120;
const LINKS: [string, number, number, BotLevel?][] = [
  ['40 +- 10 ms', 40, 10],
  ['80 +- 20 ms (SPEC)', 80, 20],
  ['150 +- 30 ms', 150, 30],
  ['80 +- 20 ms vs server bot (medium)', 80, 20, 'medium'],
];

function pct(sorted: number[], p: number): number {
  return sorted.length === 0
    ? 0
    : (sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] as number);
}

const frameShare = 1 - Math.exp(-1000 / TICK_RATE / SMOOTH_TAU_MS);
const rows: Record<string, string | number>[] = [];
for (const [label, latency, jitter, serverBot] of LINKS) {
  const byCause: Record<CorrectionCause, number[]> = { hit: [], life: [], late: [], other: [] };
  let late = 0;
  for (const seed of SEEDS) {
    const r = runNetDuel({
      seconds: SECONDS,
      latencyMs: latency,
      jitterMs: jitter,
      seed,
      serverBot,
    });
    late += r.lateInputs;
    for (const c of r.clients)
      for (const corr of c.corrections) byCause[corr.cause].push(corr.distance);
  }
  const hits = [...byCause.hit].sort((a, b) => a - b);
  const mean = hits.reduce((s, d) => s + d, 0) / Math.max(1, hits.length);
  rows.push({
    link: label,
    'late inputs': late,
    'after hit': hits.length,
    'hit mean m': mean.toFixed(2),
    'hit p50 m': pct(hits, 0.5).toFixed(2),
    'hit p90 m': pct(hits, 0.9).toFixed(2),
    'hit max m': (hits[hits.length - 1] ?? 0).toFixed(2),
    'max shown/frame m': ((hits[hits.length - 1] ?? 0) * frameShare).toFixed(2),
    'death/respawn': byCause.life.length,
    'late input': byCause.late.length,
    unexplained: byCause.other.length,
  });
}
console.log(
  `Own-position corrections in online duels (${SEEDS.length} x ${SECONDS} s per link, medium bots on the clients; one client in the server-bot row).
` +
    `Knockback corrections (up to ${SNAP} m) are smoothed over ~${SMOOTH_TAU_MS} ms: at most ${(frameShare * 100).toFixed(0)} % of one shows per frame; deaths/respawns are shown at once.
`,
);
console.table(rows);
