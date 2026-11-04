import { defineConfig } from 'vitest/config';

export default defineConfig({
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
});
