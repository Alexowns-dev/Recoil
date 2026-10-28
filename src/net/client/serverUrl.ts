/**
 * Where the game server is: `?server=` in the URL, else VITE_KICKFLIP_SERVER at build time
 * (for a static build on another website), else the page's own host. The Vite dev and
 * preview servers (5173 / 4173) talk to a local game server on 8787.
 */
export function gameServerUrl(): string {
  const param = new URLSearchParams(window.location.search).get('server');
  if (param) return param;
  const fromBuild = import.meta.env.VITE_KICKFLIP_SERVER as string | undefined;
  if (fromBuild) return fromBuild;
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const { hostname, port, host } = window.location;
  if (port === '5173' || port === '4173') return `${scheme}://${hostname}:8787`;
  return `${scheme}://${host}`;
}
