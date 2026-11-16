declare const __APP_VERSION__: string | undefined;

/**
 * Shown in the menus (main menu footer, settings credits). The number comes from
 * package.json at build time (vite.config.ts `define`): 0.x while the game is in development,
 * the minor number is the last finished milestone (M37), the patch counts fixes after it.
 */
export const VERSION = `v${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0'}`;
