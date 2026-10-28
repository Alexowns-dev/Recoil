import { startServer } from './server';

const args = process.argv.slice(2);
const staticIndex = args.indexOf('--static');
const port = Number(process.env.PORT ?? 8787);
const staticDir = staticIndex >= 0 ? (args[staticIndex + 1] ?? 'dist') : null;

void startServer({ port, staticDir }).then((s) => {
  console.log(`KICKFLIP server on :${s.port}${staticDir ? `, serving ${staticDir}` : ''}`);
});
