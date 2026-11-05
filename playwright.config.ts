import { defineConfig, devices } from '@playwright/test';

const browser = {
  ...devices['Desktop Chrome'],
  ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  viewport: { width: 1280, height: 720 },
  // Software WebGL so the canvas renders in headless runs.
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
};

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: false,
  // Software WebGL is CPU-heavy; more parallel pages made timing-based tests flaky (M9).
  // v2 M23: 4 -> 3, the textured level shader made software WebGL busier.
  workers: 3,
  // Software WebGL renders the sky and clouds slowly under parallel load (M14: 34 tests).
  // v2 M23: the textured level shader is slower in software WebGL: 45 -> 60 s.
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1280, height: 720 },
  },
  projects: [
    {
      name: 'chromium',
      grepInvert: /@solo/,
      use: browser,
    },
    {
      // Real-time tests that need the machine to themselves (two software-rendered pages
      // online, real key timing): run after all others, one at a time (v2 M22).
      name: 'solo',
      grep: /@solo/,
      dependencies: ['chromium'],
      workers: 1,
      use: browser,
    },
  ],
  webServer: [
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      // Game server for the online tests (M8).
      command: 'npm run server',
      port: 8787,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
