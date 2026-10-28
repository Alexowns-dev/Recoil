/**
 * Where the game server is: `?server=` in the URL, else VITE_KICKFLIP_SERVER at build time
 * (for a static build on another website), else the page's own host. The Vite dev and
 * preview servers (5173 / 4173) talk to a local game server on 8787.
 * VITE_KICKFLIP_SERVER=same-host turns online play on for a build the game server serves itself.
 */
export function gameServerUrl(): string {
  const param = new URLSearchParams(window.location.search).get('server');
  if (param) return param;
  const fromBuild = buildServer();
  if (fromBuild && fromBuild !== 'same-host') return fromBuild;
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const { hostname, port, host } = window.location;
  if (port === '5173' || port === '4173') return `${scheme}://${hostname}:8787`;
  return `${scheme}://${host}`;
}

/**
 * Whether the menu offers online play: always in development, in a build only when a game
 * server was configured (so a static website without a server shows no dead buttons).
 */
export function onlineEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  if (buildServer()) return true;
  return new URLSearchParams(window.location.search).has('server');
}

function buildServer(): string | undefined {
  return import.meta.env.VITE_KICKFLIP_SERVER as string | undefined;
}
