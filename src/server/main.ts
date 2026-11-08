import { startServer } from './server';

const args = process.argv.slice(2);
const staticIndex = args.indexOf('--static');
const port = Number(process.env.PORT ?? 8787);
const staticDir = staticIndex >= 0 ? (args[staticIndex + 1] ?? 'dist') : null;
// ALLOWED_ORIGINS="https://example.com,https://www.example.com": only these pages may connect.
const allowedOrigins =
  process.env.ALLOWED_ORIGINS?.split(',')
    .map((o) => o.trim())
    .filter((o) => o !== '') ?? null;
// TRUST_PROXY=1 only behind our reverse proxy, with the port closed to everyone else.
const trustProxy = process.env.TRUST_PROXY === '1';

void startServer({ port, staticDir, allowedOrigins, trustProxy }).then((s) => {
  console.log(`RECOIL server on :${s.port}${staticDir ? `, serving ${staticDir}` : ''}`);
  if (allowedOrigins) console.log(`Allowed origins: ${allowedOrigins.join(', ')}`);
  if (trustProxy) console.log('Behind a reverse proxy (TRUST_PROXY=1)');
  const stop = (): void => {
    void s.close().then(() => process.exit(0));
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
});
