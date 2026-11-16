import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

/** The release number lives in package.json only; the menus read it through `define`. */
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig({
  // Relative asset paths: the build also works from a subfolder of another website.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // three.js alone is ~500 kB minified; one chunk is fine since there is no loading screen to split.
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 800 },
  test: {
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts'],
    environment: 'node',
  },
});
