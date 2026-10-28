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

void startServer({ port, staticDir, allowedOrigins }).then((s) => {
  console.log(`KICKFLIP server on :${s.port}${staticDir ? `, serving ${staticDir}` : ''}`);
  if (allowedOrigins) console.log(`Allowed origins: ${allowedOrigins.join(', ')}`);
});
