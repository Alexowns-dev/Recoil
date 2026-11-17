/**
 * The page side of `tools/stutter.ts`: a script put into `index.html` that records every frame,
 * names what the WebGL calls of each slow frame did (shader programs, texture and buffer
 * uploads) and plays a scenario like a player (keys and mouse as DOM events, pointer lock
 * faked so the game does not pause). The same script runs in Chrome and Firefox, so both play
 * the same plan. At the end it posts its record to `/r`.
 *
 * URL parameters read by the probe: `sp=<scenario>`, `spend=<ms after the first frame>`,
 * `spgl=1` (time every WebGL call, stacks of calls over 25 ms; costs a little per call).
 */
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

// A plain string: tsx would wrap a function in helpers the page lacks.
export const PROBE = String.raw`<script>
(function(){
const q = new URLSearchParams(location.search);
const scen = q.get('sp') || 'menu';
const END = Number(q.get('spend') || 60000);
const R = window.__sp = { frames: [], gl: [], ev: [], long: [], heap: [], cat: [], hud: [] };
const now = () => performance.now();
// Per frame: ms spent in WebGL calls by kind (program, texture, buffer, other slow).
let cat = { prog: 0, tex: 0, buf: 0, nProg: 0, nTex: 0, nBuf: 0 };
let last = 0;
(function frame(t) {
  const n = now();
  if (last) {
    const d = n - last;
    R.frames.push(Math.round(last * 10) / 10, Math.round(d * 10) / 10);
    if (d > 33) R.cat.push([Math.round(last), Math.round(d), Math.round(cat.prog), cat.nProg, Math.round(cat.tex), cat.nTex, Math.round(cat.buf), cat.nBuf]);
  }
  last = n;
  cat = { prog: 0, tex: 0, buf: 0, nProg: 0, nTex: 0, nBuf: 0 };
  requestAnimationFrame(frame);
})();
const KIND = { linkProgram: 'prog', getProgramParameter: 'prog', compileShader: 'prog', getShaderParameter: 'prog', getProgramInfoLog: 'prog', getShaderInfoLog: 'prog', useProgram: 'prog', getUniformLocation: 'prog', getActiveUniform: 'prog', getActiveAttrib: 'prog', getAttribLocation: 'prog',
  texImage2D: 'tex', texSubImage2D: 'tex', texImage3D: 'tex', texSubImage3D: 'tex', texStorage2D: 'tex', texStorage3D: 'tex', compressedTexImage2D: 'tex', compressedTexSubImage2D: 'tex', generateMipmap: 'tex',
  bufferData: 'buf', bufferSubData: 'buf' };
const all = q.get('spgl') === '1';
const C = window.WebGL2RenderingContext;
if (C) for (const k of Object.getOwnPropertyNames(C.prototype)) {
  const d = Object.getOwnPropertyDescriptor(C.prototype, k);
  if (!d || typeof d.value !== 'function' || k === 'constructor') continue;
  const kind = KIND[k];
  if (!kind && !all) continue;
  const f = d.value;
  C.prototype[k] = function () {
    const t = now();
    const r = f.apply(this, arguments);
    const dt = now() - t;
    if (kind) { cat[kind] += dt; cat['n' + kind[0].toUpperCase() + kind.slice(1)]++; }
    if (dt > 25) R.gl.push([Math.round(t), Math.round(dt), k, (new Error().stack || '').split('\n').slice(1, 9).map((l) => l.trim().split('@')[0].replace(/^at /, '').split(' (')[0]).join(' < ')]);
    return r;
  };
}
try {
  new PerformanceObserver((l) => { for (const e of l.getEntries()) R.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
} catch (e) {}
// Pointer lock faked: synthetic clicks carry no user activation, and an unlocked game pauses.
let lockEl = null;
Object.defineProperty(Document.prototype, 'pointerLockElement', { get() { return lockEl; }, configurable: true });
Element.prototype.requestPointerLock = function () {
  lockEl = this;
  setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  return Promise.resolve();
};
Document.prototype.exitPointerLock = function () {
  lockEl = null;
  setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
};
const ev = (n) => R.ev.push([Math.round(now()), n]);
const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
const mouse = (type, button) => document.dispatchEvent(new MouseEvent(type, { button, bubbles: true }));
const move = (x, y) => document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y, bubbles: true }));
const click = (sel, name) => { const el = document.querySelector(sel); ev((name || sel) + (el ? '' : ' (missing)')); if (el) el.click(); return !!el; };
const clickNth = (sel, i, name) => { const els = document.querySelectorAll(sel); const el = els[i % Math.max(1, els.length)]; ev(name + (el ? '' : ' (missing)')); if (el) el.click(); };
const at = (ms, fn) => setTimeout(fn, ms);
// A player in a match: runs, turns, jumps, fires short bursts.
function playFrom(t0, t1) {
  at(t0, () => { ev('run'); key('keydown', 'KeyW'); });
  let i = 0;
  const id = setInterval(() => {
    if (now() > boot + t1) { clearInterval(id); key('keyup', 'KeyW'); return; }
    i++;
    move(i % 7 === 0 ? 900 : 60, i % 5 === 0 ? (i % 10 === 0 ? 40 : -40) : 0);
    if (i % 12 === 0) { key('keydown', 'Space'); at(80, () => key('keyup', 'Space')); }
    if (i % 9 === 0) { mouse('mousedown', 0); at(260, () => mouse('mouseup', 0)); }
  }, 250);
}
const PLANS = {
  menu() {},
  match() {
    at(2000, () => { click('[data-flow="go"]', 'fight'); });
    // A duel asks for a gun first; Enter takes the offered one.
    at(2400, () => { if (document.querySelector('[data-flow="go"]')) { key('keydown', 'Enter'); key('keyup', 'Enter'); ev('enter'); } });
    playFrom(3000, END - 1000);
  },
  maps() {
    // Several map switches in a row, 1.2 s apart (picker opened, a different map clicked).
    for (let i = 0; i < 8; i++) {
      at(3000 + i * 1200, () => click('[data-click="pick-map"]', 'picker'));
      at(3250 + i * 1200, () => {
        const cards = [...document.querySelectorAll('[data-picker="map"] [data-arena]')].filter(
          (el) => !el.hidden && el.offsetParent && !el.classList.contains('random') && !el.classList.contains('active'),
        );
        const el = cards[i % Math.max(1, cards.length)];
        ev('map ' + (el ? el.dataset.arena : '(missing)'));
        if (el) el.click();
      });
    }
  },
  lockeropen() {
    at(3000, () => click('[data-click="locker"]', 'open locker'));
    at(9000, () => click('.locker-menu [data-click="back"]', 'back'));
  },
  locker() {
    let t = 3000;
    const step = (dt, fn) => { t += dt; at(t, fn); };
    step(0, () => click('[data-click="locker"]', 'open locker'));
    for (let i = 0; i < 6; i++) step(700, () => clickNth('[data-skin]', i * 3, 'skin'));
    step(700, () => clickNth('[data-gun]', 1, 'gun 2'));
    for (let i = 0; i < 4; i++) step(700, () => clickNth('[data-skin]', i * 4 + 1, 'skin'));
    step(700, () => clickNth('[data-gun]', 2, 'gun 3'));
    for (let i = 0; i < 3; i++) step(700, () => clickNth('[data-skin]', i * 5 + 2, 'skin'));
    step(900, () => click('[data-tab="robot"]', 'tab robot'));
    for (let i = 0; i < 3; i++) step(800, () => clickNth('[data-frame]', i + 1, 'frame'));
    for (let i = 0; i < 3; i++) step(800, () => clickNth('[data-finish]', i * 2 + 1, 'finish'));
    step(900, () => click('[data-tab="contracts"]', 'tab contracts'));
    for (let i = 0; i < 3; i++) step(700, () => clickNth('[data-line]', i + 1, 'line'));
    step(900, () => click('[data-tab="shop"]', 'tab shop'));
    for (let i = 0; i < 4; i++) step(800, () => clickNth('[data-offer]', i + 1, 'offer'));
    step(900, () => click('[data-tab="weapons"]', 'tab weapons'));
    step(1200, () => click('.locker-menu [data-click="back"]', 'back'));
  },
};
let boot = 0;
const start = () => {
  const m = performance.getEntriesByName('recoil-first-frame')[0];
  if (!m) { setTimeout(start, 20); return; }
  boot = m.startTime;
  (PLANS[scen] || PLANS.menu)();
  setInterval(() => {
    const txt = (sel) => (document.querySelector(sel)?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    R.hud.push([Math.round(now()), txt('.royale-top') + ' / ' + txt('.royale-hint') + ' / ' + txt('.royale-banner:not([hidden])')]);
  }, 5000);
  if (performance.memory) setInterval(() => R.heap.push([Math.round(now()), Math.round(performance.memory.usedJSHeapSize / 1048576)]), 1000);
  setTimeout(() => {
    const frames = [];
    for (let k = 0; k < R.frames.length; k += 2) if (R.frames[k + 1] > 33 && R.frames[k] >= boot) frames.push([R.frames[k], R.frames[k + 1]]);
    let n = 0;
    for (let k = 0; k < R.frames.length; k += 2) if (R.frames[k] >= boot) n++;
    const body = JSON.stringify({ url: location.search, origin: performance.timeOrigin, boot: Math.round(boot), nFrames: n, gaps: frames, gl: R.gl, ev: R.ev, long: R.long.filter((x) => x[0] >= boot - 3000), heap: R.heap, hud: R.hud, f20: (() => { const o = []; for (let k = 0; k < R.frames.length; k += 2) if (R.frames[k + 1] > 20 && R.frames[k] >= boot) o.push([R.frames[k], R.frames[k + 1]]); return o; })(), cat: R.cat, ua: navigator.userAgent });
    fetch('/r', { method: 'POST', body, keepalive: true }).catch(() => navigator.sendBeacon('/r', body));
  }, END);
};
start();
})();
</script>`;

const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.ktx2': 'application/octet-stream',
  '.woff2': 'font/woff2',
};

/** Serves `root` with the probe in `index.html`; every posted record goes to `onResult`. */
export function probeServer(root: string, port: number, onResult: (r: unknown) => void): Server {
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      let b = '';
      req.on('data', (c: Buffer) => (b += c.toString()));
      req.on('end', () => {
        res.end();
        try {
          onResult(JSON.parse(b));
        } catch {
          // A cut record: ignored.
        }
      });
      return;
    }
    let p = join(root, decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/'));
    if (!existsSync(p) || statSync(p).isDirectory()) p = join(root, 'index.html');
    let body: Buffer | string = readFileSync(p);
    if (p.endsWith('index.html')) body = body.toString().replace('<head>', `<head>${PROBE}`);
    res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
    res.end(body);
  });
  server.listen(port);
  return server;
}
