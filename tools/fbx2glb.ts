/**
 * `npx tsx tools/fbx2glb.ts <out-dir> <model.fbx=texture.png> ...` (dev server running):
 * converts FBX models with one base-color texture into GLB files, animations included.
 * Runs three's own FBXLoader and GLTFExporter in Chrome (no extra packages): the files go
 * in as base64, the GLB comes back. Textures are re-encoded as 1024 px JPEG. Prints each
 * model's size, mesh count and animation names.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { chromium } from '@playwright/test';

const [outDir, ...pairs] = process.argv.slice(2);
if (!outDir || pairs.length === 0) {
  console.error('usage: tsx tools/fbx2glb.ts <out-dir> <model.fbx=texture.png> ...');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

// Strings, not functions: tsx would wrap a function in helpers the page lacks.
const CONVERT = `async ([fbx64, png64]) => {
  const THREE = await import('/node_modules/three/build/three.module.js');
  const { FBXLoader } = await import('/node_modules/three/examples/jsm/loaders/FBXLoader.js');
  const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
  const bytes = Uint8Array.from(atob(fbx64), (c) => c.charCodeAt(0));
  const model = new FBXLoader().parse(bytes.buffer, '');
  const img = new Image();
  img.src = 'data:image/png;base64,' + png64;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  canvas.getContext('2d').drawImage(img, 0, 0, 1024, 1024);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  map.userData.mimeType = 'image/jpeg';
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.6, metalness: 0.35, name: 'mech' });
  let meshes = 0;
  model.traverse((o) => {
    if (o.isMesh) {
      meshes++;
      o.material = material;
    }
  });
  // FBX UVs expect flipY textures: flip the V coordinate once instead.
  const flipped = new Set();
  model.traverse((o) => {
    if (o.isMesh && !flipped.has(o.geometry)) {
      flipped.add(o.geometry);
      const uv = o.geometry.getAttribute('uv');
      if (uv) for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    }
  });
  // Quaternius FBX files carry every clip twice ("RobotArmature|Run" and "Run"): keep one.
  const clips = new Map();
  for (const clip of model.animations) {
    clip.name = clip.name.split('|').pop();
    if (!clips.has(clip.name)) clips.set(clip.name, clip);
  }
  model.animations = [...clips.values()];
  model.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  const glb = await new GLTFExporter().parseAsync(model, {
    binary: true,
    animations: model.animations,
    onlyVisible: true,
  });
  const out = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
  return {
    glb: btoa(s),
    meshes,
    size: [size.x, size.y, size.z],
    clips: model.animations.map((a) => a.name + ' ' + a.duration.toFixed(2) + 's'),
  };
}`;

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:5173/?sounds=1');
  for (const pair of pairs) {
    const [fbxPath, pngPath] = pair.split('=') as [string, string];
    // A string page function is evaluated as an expression: hand the files over first.
    const args = [
      readFileSync(fbxPath).toString('base64'),
      readFileSync(pngPath).toString('base64'),
    ];
    await page.evaluate(`window.__fbxArgs = ${JSON.stringify(args)}`);
    const r = await page.evaluate<{ glb: string; meshes: number; size: number[]; clips: string[] }>(
      `(${CONVERT})(window.__fbxArgs)`,
    );
    const name = basename(fbxPath).replace(/\.fbx$/i, '.glb');
    const buf = Buffer.from(r.glb, 'base64');
    writeFileSync(join(outDir, name), buf);
    console.log(
      `${name}: ${(buf.length / 1048576).toFixed(2)} MB, ${r.meshes} meshes, size ` +
        `${r.size.map((v) => v.toFixed(2)).join(' x ')}\n  clips: ${r.clips.join(', ')}`,
    );
  }
} finally {
  await browser.close();
}
