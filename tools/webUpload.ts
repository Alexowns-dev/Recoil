/**
 * The game for plain web hosting, without the online server: `npm run webupload`.
 * Builds without VITE_KICKFLIP_SERVER (online entries stay hidden, everything else is the
 * same build), copies it to `web-upload/` without source maps, adds `.htaccess`
 * (deploy/webspace.htaccess) and packs `web-upload.zip` for the hosting's file manager.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const out = resolve(root, 'web-upload');
const zip = resolve(root, 'web-upload.zip');

delete process.env.VITE_KICKFLIP_SERVER;
await build({ root, logLevel: 'warn' });

rmSync(out, { recursive: true, force: true });
cpSync(dist, out, { recursive: true, filter: (src) => !src.endsWith('.map') });
copyFileSync(resolve(root, 'deploy/webspace.htaccess'), resolve(out, '.htaccess'));

rmSync(zip, { force: true });
// Windows' own bsdtar writes zip files (a Git Bash `tar` earlier on PATH cannot).
const tar =
  process.platform === 'win32'
    ? resolve(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'bsdtar';
const r = spawnSync(tar, ['-a', '-c', '-f', '../web-upload.zip', '.'], {
  cwd: out,
  stdio: 'inherit',
});
if (r.status !== 0 || !existsSync(zip)) {
  console.error('Packing failed; upload the folder web-upload/ instead.');
  process.exit(1);
}
console.log(`Folder: ${out}`);
console.log(`Zip:    ${zip} (${(statSync(zip).size / 1e6).toFixed(1)} MB)`);
