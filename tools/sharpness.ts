import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

/**
 * How sharp the menu's Battle Royale backdrop is: mean Laplacian magnitude (edge detail) of the
 * picture and of frames of the loop through its length, at the video's own size. Higher is
 * sharper. `npx tsx tools/sharpness.ts [video] [picture]`.
 */
const video = process.argv[2] ?? 'src/assets/menu/royale-loop.webm';
const picture = process.argv[3] ?? 'src/assets/menu/royale-backdrop.jpg';
const server = createServer((req, res) => {
  const file = req.url === '/v' ? video : req.url === '/p' ? picture : null;
  if (!file) {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><body></body>');
    return;
  }
  res.writeHead(200, { 'content-type': file.endsWith('.webm') ? 'video/webm' : 'image/jpeg' });
  res.end(readFileSync(file));
}).listen(0);
const port = (server.address() as { port: number }).port;
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
});
const page = await browser.newPage();
await page.goto(`http://localhost:${port}/`);
const result = await page.evaluate<{
  size: string;
  duration: number;
  picture: number;
  frames: [number, number][];
}>(`(async () => {
  const sharp = (src, w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data; const y = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) y[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    let sum = 0, n = 0;
    for (let r = 1; r < h - 1; r++) for (let x = 1; x < w - 1; x++) {
      const i = r * w + x; sum += Math.abs(4 * y[i] - y[i - 1] - y[i + 1] - y[i - w] - y[i + w]); n++;
    }
    return sum / n;
  };
  const v = document.createElement('video'); v.muted = true; v.src = '/v'; v.preload = 'auto';
  await new Promise((r) => (v.onloadeddata = r));
  const w = v.videoWidth, h = v.videoHeight;
  // MediaRecorder's WebM has no cues to seek by: play it once and sample frames as they show.
  const frames = [];
  let next = 0;
  await new Promise((done) => {
    const look = (_now, meta) => {
      if (meta.mediaTime >= next) { frames.push([meta.mediaTime, sharp(v, w, h)]); next += 2.5; }
      if (!v.ended) v.requestVideoFrameCallback(look);
    };
    v.requestVideoFrameCallback(look);
    v.onended = done;
    v.playbackRate = 2;
    v.play();
  });
  const duration = v.duration;
  const img = new Image(); img.src = '/p'; await img.decode();
  return { size: w + 'x' + h, duration, picture: sharp(img, w, h), frames };
})()`);
console.log(
  `video ${result.size}, ${result.duration.toFixed(1)} s; picture sharpness ${result.picture.toFixed(2)}`,
);
for (const [t, s] of result.frames)
  console.log(
    `  t ${t.toFixed(1)} s: ${s.toFixed(2)} (${((s / result.picture) * 100).toFixed(0)} % of the picture)`,
  );
await browser.close();
server.close();
