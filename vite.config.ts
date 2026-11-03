import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

/**
 * Names this build for caches kept across page loads (the menu's map pictures): the commit
 * in a build, a fresh name per dev server start (the looks change while working).
 */
function buildId(command: string): string {
  if (command !== 'build') return `dev-${Date.now().toString(36)}`;
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return `build-${Date.now().toString(36)}`;
  }
}

export default defineConfig(({ command }) => ({
  define: { __BUILD_ID__: JSON.stringify(buildId(command)) },
  // Relative asset paths: the build also works from a subfolder of another website.
  base: './',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // three.js alone is ~500 kB minified; one chunk is fine since there is no loading screen to split.
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 800 },
  test: {
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts'],
    environment: 'node',
  },
}));
