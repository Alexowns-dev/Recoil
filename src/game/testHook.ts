/**
 * Test hook (`window.__kickflip`), only in dev and test builds. Lets Playwright
 * read state and drive the game without a pointer lock. Grows with each milestone.
 */
export interface KickflipTestHook {
  /** Rendered frames since start. */
  frame: number;
  paused: boolean;
  drawCalls: number;
  setLook(yaw: number, pitch: number): void;
  /** Renders a frame and returns the number of distinct colors at a 5x5 sample grid. */
  sampleDistinctColors(): number;
}

declare global {
  interface Window {
    __kickflip?: KickflipTestHook;
  }
}

export const testHookEnabled = import.meta.env.DEV || import.meta.env.MODE === 'test';

export function isTestMode(): boolean {
  return testHookEnabled && new URLSearchParams(window.location.search).get('test') === '1';
}
