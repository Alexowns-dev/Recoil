import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: false,
  // Software WebGL is CPU-heavy; more parallel pages made timing-based tests flaky (M9).
  workers: 4,
  // Software WebGL renders the sky and clouds slowly under parallel load (M14: 34 tests).
  timeout: 45_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    viewport: { width: 1280, height: 720 },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
        // Software WebGL so the canvas renders in headless runs.
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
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
