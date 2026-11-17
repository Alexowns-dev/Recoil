/**
 * `npx tsx tools/stutter.ts`: stutters in the built game, in Chrome and Firefox, on this PC's
 * GPU (user, 2026-11-17: mini lags after landing in a Battle Royale and now and then in the
 * match, the locker stutters when opened after a reload). A small server puts a probe into the
 * page (`tools/stutterProbe.ts`) that plays the scenario like a player and records every frame
 * over 33 ms with what WebGL did in it (shader programs, texture and buffer uploads).
 *
 * Per run one browser profile is kept, like a player's: visit 1 is a first visit (empty
 * storage), the others reload the page. Scenarios (`--scen=`, comma list):
 * - `royale`: Battle Royale, 30 hard bots; Fight after 2 s, then runs, turns, jumps and fires
 *   (`--secs`, default 180 after the first frame),
 * - `duel`, `brawl`: duel on Plaza, Brawl on Foundry, 60 s of play,
 * - `locker`: the menu, the locker opened 3 s after the first frame, every tab, skins clicked,
 * - `back`: a duel for 25 s, then the menu as a round's end loads it (only the menu counts).
 * Options: `--browser=chrome,firefox`, `--runs=3` (visits after the first), `--rate=4` (Chrome
 * CPU slowdown), `--dist=dist-perf` (build with `--build`, unminified with `--plain`), `--gl`
 * (time every WebGL call, stacks of slow ones), `--out=file.json` (all records),
 * `HEADED=1` (visible Chrome; Firefox is always visible).
 */
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { chromium } from '@playwright/test';
import { printWindows, startProfile } from './profileBursts';
import { printGecko } from './geckoProfile';
import { probeServer } from './stutterProbe';

const arg = (name: string, d: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? d;
const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const PORT = Number(arg('port', '4191'));
const runs = Number(arg('runs', '3'));
const rate = Number(arg('rate', '1'));
const dist = resolve(arg('dist', 'dist-perf'));
const browsers = arg('browser', 'chrome').split(',');
const scens = arg('scen', 'royale').split(',');
const gl = flag('gl') ? '&spgl=1' : '';
const FIREFOX = 'C:\\Program Files\\Mozilla Firefox\\firefox.exe';

interface Rec {
  url: string;
  origin?: number;
  boot: number;
  nFrames: number;
  gaps: [number, number][];
  gl: [number, number, string, string][];
  ev: [number, string][];
  long: [number, number][];
  heap: [number, number][];
  cat: number[][];
  hud?: [number, string][];
  f20?: [number, number][];
  ua: string;
}

/** One page visit of a scenario: its query, how long it runs, whether it counts. */
interface Visit {
  query: string;
  ms: number;
  counts: boolean;
}

function visits(scen: string): Visit[] {
  const secs = Number(
    arg(
      'secs',
      scen === 'royale' ? '180' : scen === 'locker' ? '40' : scen === 'maps' ? '16' : '60',
    ),
  );
  const match = (q: string): Visit => ({ query: `${q}&sp=match`, ms: secs * 1000, counts: true });
  switch (scen) {
    case 'royale':
      return [match('level=royale&mode=royale&bot=hard')];
    case 'duel':
      return [match('level=duel-1&bot=hard')];
    case 'brawl':
      return [match('level=foundry&mode=brawl&bot=hard')];
    case 'maps':
      return [{ query: 'sp=maps', ms: secs * 1000, counts: true }];
    case 'lockeropen':
      return [{ query: 'sp=lockeropen', ms: 14000, counts: true }];
    case 'locker':
      return [{ query: 'sp=locker', ms: secs * 1000, counts: true }];
    case 'back':
      return [
        { query: 'level=duel-1&bot=hard&sp=match', ms: 25000, counts: false },
        { query: 'sp=menu', ms: 15000, counts: true },
      ];
    default:
      throw new Error(`unknown scenario ${scen}`);
  }
}

if (flag('build')) {
  await build({
    logLevel: 'warn',
    build: { outDir: dist, emptyOutDir: true, minify: !flag('plain') },
  });
}

// Chrome: one persistent context per profile directory, kept across visits.
let chrome: Awaited<ReturnType<typeof chromium.launchPersistentContext>> | null = null;
let chromeDir = '';
let waiting: ((r: Rec) => void) | null = null;
/** Profiles printed after each visit's report. */
const profiles: (() => Promise<void>)[] = [];
const server = probeServer(dist, PORT, (r) => waiting?.(r as Rec));
const all: { browser: string; scen: string; visit: number; rec: Rec }[] = [];
const result = (ms: number): Promise<Rec | null> =>
  new Promise((res) => {
    const timer = setTimeout(() => {
      waiting = null;
      res(null);
    }, ms);
    waiting = (r) => {
      clearTimeout(timer);
      waiting = null;
      res(r);
    };
  });

try {
  for (const scen of scens) {
    for (const browser of browsers) {
      const dir = mkdtempSync(join(tmpdir(), `stutter-${browser}-`));
      try {
        const seq = visits(scen);
        for (let v = 0; v <= runs; v++) {
          for (const vis of seq) {
            const url = `http://localhost:${PORT}/?${vis.query}&spend=${vis.ms}${gl}`;
            const rec =
              browser === 'firefox'
                ? await firefoxVisit(dir, url, vis.ms)
                : await chromeVisit(dir, url, vis.ms);
            const prof = profiles.splice(0).pop();
            if (!vis.counts) continue;
            if (!rec) {
              console.log(`${browser} ${scen} visit ${v}: no record`);
              continue;
            }
            all.push({ browser, scen, visit: v, rec });
            report(
              `${browser}${rate !== 1 && browser === 'chrome' ? ` ${rate}x` : ''} ${scen} ${v === 0 ? 'first' : `again ${v}`}`,
              rec,
            );
            await prof?.();
          }
        }
      } finally {
        await closeChrome();
        killFirefox(dir);
        rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
      }
    }
  }
} finally {
  server.close();
  await closeChrome();
}
if (arg('out', '')) writeFileSync(arg('out', ''), JSON.stringify(all));
summary();

async function chromeVisit(dir: string, url: string, ms: number): Promise<Rec | null> {
  if (!chrome || chromeDir !== dir) {
    await closeChrome();
    chrome = await chromium.launchPersistentContext(dir, {
      channel: 'chrome',
      headless: !process.env.HEADED,
      viewport: { width: 1600, height: 900 },
      args: [
        '--enable-gpu',
        '--ignore-gpu-blocklist',
        '--enable-precise-memory-info',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });
    chromeDir = dir;
  }
  const page = chrome.pages()[0] ?? (await chrome.newPage());
  if (rate !== 1) {
    const cdp = await chrome.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  }
  const got = result(ms * rate + 90000);
  await page.goto(url, { waitUntil: 'commit' });
  // The profile starts once the page runs (it is per page); page time when it started.
  let cdp = null;
  let startedAt = 0;
  if (flag('profile')) {
    startedAt = await page.evaluate<number>('performance.now()').catch(() => 0);
    cdp = await startProfile(page);
  }
  const rec = await got;
  if (cdp && rec) {
    const c = cdp;
    const zero = rec.ev.find(([, n]) => n === 'fight')?.[0] ?? rec.boot;
    const min = Number(arg('burst', '50'));
    const wins = rec.gaps
      .filter(([, d]) => d > min)
      .map(([t, d]): [number, number, string] => [
        t,
        d,
        `${((t - zero) / 1000).toFixed(1)}s ${d.toFixed(0)} ms`,
      ]);
    profiles.push(() => printWindows(c, startedAt, wins));
  }
  return rec;
}
async function closeChrome(): Promise<void> {
  const c = chrome;
  chrome = null;
  await c?.close().catch(() => undefined);
}

/** Firefox: started per visit on the kept profile (only our own processes are ended). */
async function firefoxVisit(dir: string, url: string, ms: number): Promise<Rec | null> {
  // Hidden-window throttling off, full timer precision, sound allowed without a click.
  writeFileSync(
    join(dir, 'user.js'),
    [
      'widget.windows.window_occlusion_tracking.enabled", false',
      'dom.timeout.enable_budget_timer_throttling", false',
      'browser.shell.checkDefaultBrowser", false',
      'privacy.reduceTimerPrecision", false',
      'media.autoplay.default", 0',
      'datareporting.policy.dataSubmissionEnabled", false',
      'browser.aboutwelcome.enabled", false',
      'browser.startup.homepage_override.mstone", "ignore"',
      'browser.sessionstore.resume_from_crash", false',
    ]
      .map((p) => `user_pref("${p});`)
      .join('\n'),
  );
  const got = result(ms + 90000);
  // `--ffprof`: Firefox's own sampling profiler from the start, written when it closes.
  const prof = flag('ffprof') ? join(dir, `prof-${Date.now()}.json`) : '';
  const env = prof
    ? {
        ...process.env,
        MOZ_PROFILER_STARTUP: '1',
        MOZ_PROFILER_STARTUP_INTERVAL: '1',
        MOZ_PROFILER_STARTUP_ENTRIES: '100000000',
        MOZ_PROFILER_STARTUP_FILTERS: 'GeckoMain,CanvasRenderer,Renderer,Compositor',
        MOZ_PROFILER_STARTUP_FEATURES: 'js,cpu',
        MOZ_PROFILER_SHUTDOWN: prof,
      }
    : process.env;
  const p = spawn(
    FIREFOX,
    ['-profile', dir, '-no-remote', '-width', '1600', '-height', '900', url],
    { stdio: 'ignore', detached: false, env },
  );
  p.on('error', () => undefined);
  const rec = await got;
  if (prof) {
    // A polite close (no /F) lets Firefox write the profile.
    closeFirefox(dir);
    for (let i = 0; i < 60 && firefoxPids(dir).length; i++) {
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (rec) {
      const zero = rec.ev.find(([, n]) => n === 'fight')?.[0] ?? rec.boot;
      const min = Number(arg('burst', '30'));
      const wins = rec.gaps
        .filter(([, d]) => d > min)
        .map(([t, d]): [number, number, string] => [
          t,
          d,
          `${((t - zero) / 1000).toFixed(1)}s ${d.toFixed(0)} ms`,
        ]);
      profiles.push(async () => printGecko(prof, rec.origin ?? 0, wins));
    }
  }
  killFirefox(dir);
  await new Promise((r) => setTimeout(r, 2500));
  return rec;
}
/** Firefox processes started with this profile directory (parents, not content processes). */
function firefoxPids(dir: string): number[] {
  const needle = dir.replace(/'/g, "''");
  try {
    return execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='firefox.exe'" | Where-Object { $_.CommandLine -like '*${needle}*' } | ForEach-Object { $_.ProcessId }`,
    ])
      .toString()
      .split(/\s+/)
      .filter(Boolean)
      .map(Number);
  } catch {
    return [];
  }
}
function closeFirefox(dir: string): void {
  for (const pid of firefoxPids(dir)) {
    try {
      execFileSync('taskkill', ['/PID', String(pid)], { stdio: 'ignore' });
    } catch {
      // Gone.
    }
  }
}
function killFirefox(dir: string): void {
  // Only processes started with this run's profile directory.
  const needle = dir.replace(/'/g, "''");
  try {
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='firefox.exe'" | Where-Object { $_.CommandLine -like '*${needle}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    ]);
  } catch {
    // None left.
  }
}

interface Row {
  over20: number;
  over33: number;
  over50: number;
  worst: number;
  sum: number;
}
function rows(rec: Rec): Row {
  const g = rec.gaps.filter(([t]) => t >= rec.boot);
  return {
    over20: (rec.f20 ?? []).filter(([t]) => t >= rec.boot).length,
    over33: g.length,
    over50: g.filter(([, d]) => d > 50).length,
    worst: Math.max(0, ...g.map(([, d]) => d)),
    sum: g.reduce((s, [, d]) => s + d, 0),
  };
}

function report(name: string, rec: Rec): void {
  const r = rows(rec);
  const fight = rec.ev.find(([, n]) => n === 'fight')?.[0];
  const zero = fight ?? rec.boot;
  const rel = (t: number): string => `${((t - zero) / 1000).toFixed(1)}`;
  console.log(
    `\n${name}: boot ${rec.boot} ms, ${rec.nFrames} frames, >20 ${r.over20}, >33 ${r.over33}, >50 ${r.over50}, worst ${r.worst.toFixed(0)}, sum ${r.sum.toFixed(0)} ms (times from ${fight ? 'Fight' : 'first frame'})`,
  );
  const cats = new Map(rec.cat.map((c) => [c[0], c]));
  const lines = rec.gaps
    .filter(([t]) => t >= rec.boot)
    .map(([t, d]) => {
      const c = cats.get(Math.round(t));
      const what = c
        ? [
            c[2] ? `prog ${c[2]}/${c[3]}` : '',
            c[4] ? `tex ${c[4]}/${c[5]}` : '',
            c[6] ? `buf ${c[6]}/${c[7]}` : '',
          ]
            .filter(Boolean)
            .join(' ')
        : '';
      return `${rel(t)}s:${d.toFixed(0)}${what ? `[${what}]` : ''}`;
    });
  if (lines.length) console.log(`  ${lines.join(' ')}`);
  const evs = rec.ev.filter(([, n]) => !['skin', 'frame', 'finish', 'line', 'offer'].includes(n));
  if (evs.length) console.log(`  events: ${evs.map(([t, n]) => `${n}@${rel(t)}`).join(' ')}`);
  for (const [t, d, k, s] of rec.gl) console.log(`  gl ${rel(t)}s ${d} ms ${k}: ${s}`);
  if (rec.long.length)
    console.log(`  long tasks: ${rec.long.map(([t, d]) => `${rel(t)}:${d}`).join(' ')}`);
  if (rec.hud?.length && rec.hud.some(([, h]) => h.replace(/[ /]/g, '')))
    console.log(
      `  hud: ${rec.hud
        .filter((_, i) => i % 3 === 0)
        .map(([t, h]) => `${rel(t)}s ${h}`)
        .join(' | ')}`,
    );
  const f20 = (rec.f20 ?? []).filter(([t, d]) => t >= rec.boot && d <= 33);
  if (f20.length)
    console.log(`  20-33 ms: ${f20.map(([t, d]) => `${rel(t)}:${d.toFixed(0)}`).join(' ')}`);
  if (rec.heap.length)
    console.log(
      `  heap MB: ${rec.heap
        .filter((_, i) => i % 10 === 0)
        .map(([, m]) => m)
        .join(' ')}`,
    );
}

function summary(): void {
  console.log('\nsummary (min-max over visits): >20 | >33 | >50 | worst | sum of frames >33 ms');
  const keys = [...new Set(all.map((a) => `${a.browser} ${a.scen}`))];
  for (const k of keys) {
    for (const which of ['first', 'again']) {
      const rs = all
        .filter((a) => `${a.browser} ${a.scen}` === k && (which === 'first') === (a.visit === 0))
        .map((a) => rows(a.rec));
      if (!rs.length) continue;
      const mm = (f: (r: Row) => number): string => {
        const v = rs.map(f);
        const lo = Math.min(...v).toFixed(0);
        const hi = Math.max(...v).toFixed(0);
        return lo === hi ? lo : `${lo}-${hi}`;
      };
      console.log(
        `${k.padEnd(18)} ${which.padEnd(6)} n=${rs.length} | ${mm((r) => r.over20)} | ${mm((r) => r.over33)} | ${mm((r) => r.over50)} | ${mm((r) => r.worst)} | ${mm((r) => r.sum)}`,
      );
    }
  }
}
