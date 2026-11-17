/**
 * The JS sampling profiler of a Chrome page, summed per burst of main-thread work: what took
 * the time of each stall (`tools/startperf.ts` and `tools/stutter.ts`).
 */
import type { CDPSession, Page } from '@playwright/test';

export async function startProfile(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  return cdp;
}

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
}
interface Burst {
  start: number;
  end: number;
  samples: number[];
}

/** Bursts of work (no idle sample for 4 ms, over 40 ms long) and what took their time. */
/** `zeroMs`: page time printed as 0 (the profile starts with the navigation). */
export async function printProfile(cdp: CDPSession, minMs = 40, zeroMs = 0): Promise<void> {
  const { profile } = (await cdp.send('Profiler.stop')) as unknown as {
    profile: { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[] };
  };
  await cdp.detach();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const label = (n: ProfileNode): string => {
    const f = n.callFrame;
    const file = f.url.split('/').pop()?.split('?')[0] ?? '';
    return `${f.functionName || '(anon)'} ${file}:${f.lineNumber + 1}`;
  };
  let t = 0;
  let burst: Burst | null = null;
  const bursts: Burst[] = [];
  profile.samples.forEach((id, i) => {
    t += profile.timeDeltas[i] ?? 0;
    if (byId.get(id)?.callFrame.functionName === '(idle)') return;
    if (!burst || t - burst.end > 4000) {
      if (burst) bursts.push(burst);
      burst = { start: t, end: t, samples: [] };
    }
    burst.end = t;
    burst.samples.push(id);
  });
  if (burst) bursts.push(burst);
  for (const b of bursts.filter((x) => x.end - x.start > minMs * 1000)) {
    const self = new Map<string, number>();
    const incl = new Map<string, number>();
    for (const id of b.samples) {
      const l0 = label(byId.get(id) as ProfileNode);
      self.set(l0, (self.get(l0) ?? 0) + 1);
      const seen = new Set<string>();
      for (let k: number | undefined = id; k !== undefined; k = parent.get(k)) {
        const l = label(byId.get(k) as ProfileNode);
        if (seen.has(l)) continue;
        seen.add(l);
        incl.set(l, (incl.get(l) ?? 0) + 1);
      }
    }
    const span = b.end - b.start;
    const ms = (c: number): string => ((c * span) / b.samples.length / 1000).toFixed(0);
    const top = (m: Map<string, number>, k: number): string =>
      [...m]
        .sort((x, y) => y[1] - x[1])
        .slice(0, k)
        .map(([l, c]) => `${ms(c)} ${l}`)
        .join(' | ');
    console.log(
      `  burst at ${(b.start / 1e6 - zeroMs / 1000).toFixed(2)}s, ${(span / 1000).toFixed(0)} ms`,
    );
    console.log(`    self: ${top(self, 8)}`);
    console.log(`    incl: ${top(incl, 16)}`);
  }
}

/**
 * What ran during each given window of page time (slow frames): `startedAt` is the page's
 * `performance.now()` when the profiler started. Prints the top functions per window.
 */
export async function printWindows(
  cdp: CDPSession,
  startedAt: number,
  windows: [number, number, string][],
): Promise<void> {
  const { profile } = (await cdp.send('Profiler.stop')) as unknown as {
    profile: { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[] };
  };
  await cdp.detach();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const label = (n: ProfileNode): string => {
    const f = n.callFrame;
    const file = f.url.split('/').pop()?.split('?')[0] ?? '';
    return `${f.functionName || '(anon)'}${file ? ` :${f.lineNumber + 1}` : ''}`;
  };
  const times: number[] = [];
  let t = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i] ?? 0;
    times.push(startedAt + t / 1000);
  }
  for (const [a, d, name] of windows) {
    const self = new Map<string, number>();
    const incl = new Map<string, number>();
    let n = 0;
    for (let i = 0; i < times.length; i++) {
      const at = times[i] as number;
      if (at < a || at > a + d) continue;
      const id = profile.samples[i] as number;
      const node = byId.get(id) as ProfileNode;
      if (node.callFrame.functionName === '(idle)') continue;
      n++;
      const l0 = label(node);
      self.set(l0, (self.get(l0) ?? 0) + 1);
      const seen = new Set<string>();
      for (let k: number | undefined = id; k !== undefined; k = parent.get(k)) {
        const l = label(byId.get(k) as ProfileNode);
        if (seen.has(l) || l === '(root)') continue;
        seen.add(l);
        incl.set(l, (incl.get(l) ?? 0) + 1);
      }
    }
    if (!n) continue;
    const ms = (c: number): string => ((c * d) / Math.max(n, 1)).toFixed(0);
    const top = (m: Map<string, number>, k: number): string =>
      [...m]
        .sort((x, y) => y[1] - x[1])
        .slice(0, k)
        .map(([l, c]) => `${((c / n) * 100).toFixed(0)}% ${l}`)
        .join(' | ');
    void ms;
    console.log(`  frame ${name} (${n} samples)`);
    console.log(`    self: ${top(self, 6)}`);
    console.log(`    incl: ${top(incl, 14)}`);
  }
}
