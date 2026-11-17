/**
 * Reads a Firefox profile written at shutdown (`MOZ_PROFILER_SHUTDOWN`, see `tools/stutter.ts
 * --ffprof`) and prints, per slow frame, what the page's main thread ran: the top functions
 * by own time and by time including callees. Windows are page times (`performance.now()`);
 * `origin` is the page's `performance.timeOrigin`.
 */
import { existsSync, readFileSync } from 'node:fs';

interface Table {
  schema: Record<string, number>;
  data: unknown[][];
}
interface Thread {
  name: string;
  processType?: string;
  samples: Table;
  stackTable: Table;
  frameTable: Table;
  stringTable: string[];
}
interface Profile {
  meta: { startTime: number };
  threads: (Thread | string)[];
  processes?: (Profile | string)[];
}

function threadsOf(p: Profile, out: { start: number; t: Thread }[]): void {
  for (const t of p.threads) {
    const th = typeof t === 'string' ? (JSON.parse(t) as Thread) : t;
    out.push({ start: p.meta.startTime, t: th });
  }
  for (const c of p.processes ?? [])
    threadsOf(typeof c === 'string' ? (JSON.parse(c) as Profile) : c, out);
}

export function printGecko(
  file: string,
  origin: number,
  windows: [number, number, string][],
): void {
  if (!existsSync(file)) {
    console.log(`  (no Firefox profile at ${file})`);
    return;
  }
  const all: { start: number; t: Thread }[] = [];
  threadsOf(JSON.parse(readFileSync(file, 'utf8')) as Profile, all);
  // The page's main thread: the one whose frames name the game's scripts most.
  let best: { start: number; t: Thread } | null = null;
  let bestN = -1;
  for (const x of all) {
    const n = x.t.stringTable.filter((s) => s.includes('localhost:')).length;
    if (n > bestN) {
      best = x;
      bestN = n;
    }
  }
  if (!best) return;
  console.log(`  threads: ${all.map((x) => `${x.t.name}/${x.t.processType ?? ''}`).join(', ')}`);
  const others = all.filter((x) => x !== best && /Canvas|Renderer|Compositor/.test(x.t.name));
  for (const [a, d, name] of windows) {
    console.log(`  frame ${name}`);
    printThread(best, 'page', origin + a, d);
    for (const o of others) printThread(o, o.t.name, origin + a, d);
  }
}

function printThread(x: { start: number; t: Thread }, title: string, at: number, d: number): void {
  const { t, start } = x;
  const S = t.samples.schema;
  const st = t.stackTable;
  const ft = t.frameTable;
  const label = (frame: number): string => {
    const raw = t.stringTable[ft.data[frame]?.[ft.schema.location as number] as number] ?? '?';
    // "fn (http://localhost:4191/assets/index-x.js:123:4)" -> "fn :123"
    const m = /^(.*?) \(.*?:(\d+):\d+\)/.exec(raw);
    return m ? `${m[1] || '(anon)'} :${m[2]}` : raw.slice(0, 60);
  };
  const stackFrames = (stack: number): string[] => {
    const out: string[] = [];
    for (let s: number | null = stack; s !== null && s !== undefined;) {
      const row = st.data[s];
      if (!row) break;
      out.push(label(row[st.schema.frame as number] as number));
      s = row[st.schema.prefix as number] as number | null;
    }
    return out;
  };
  const lo = at - start;
  const hi = lo + d;
  const self = new Map<string, number>();
  const incl = new Map<string, number>();
  let n = 0;
  for (const row of t.samples.data) {
    const time = row[S.time as number] as number;
    if (time < lo || time > hi) continue;
    const stack = row[S.stack as number] as number | null;
    if (stack === null || stack === undefined) continue;
    const frames = stackFrames(stack);
    n++;
    const leaf = frames[0] ?? '?';
    self.set(leaf, (self.get(leaf) ?? 0) + 1);
    for (const f of new Set(frames)) incl.set(f, (incl.get(f) ?? 0) + 1);
  }
  if (!n) {
    return;
  }
  const top = (m: Map<string, number>, k: number): string =>
    [...m]
      .sort((x, y) => y[1] - x[1])
      .slice(0, k)
      .map(([l, c]) => `${((c / n) * 100).toFixed(0)}% ${l}`)
      .join(' | ');
  console.log(`    ${title} (${n} samples)`);
  console.log(`      self: ${top(self, 7)}`);
  console.log(`      incl: ${top(incl, 16)}`);
}
