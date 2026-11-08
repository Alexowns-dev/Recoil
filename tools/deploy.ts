/**
 * Puts a commit on the VPS and restarts the game: `npm run deploy -- <ssh-host> [commit]`.
 * The last commit by default; what is not committed does not go along. No GitHub needed: the
 * code travels as an archive over SSH. Setup: docs/VPS-ANLEITUNG.md.
 * `--dry-run` builds the archive and prints the server script without connecting.
 */
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const [host, ref = 'HEAD'] = args.filter((a) => a !== '--dry-run');
if (!host) {
  console.error('Usage: npm run deploy -- <ssh-host> [commit] [--dry-run]');
  process.exit(1);
}

function git(...gitArgs: string[]): string {
  const r = spawnSync('git', gitArgs, { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`git ${gitArgs.join(' ')} failed:\n${r.stderr}`);
    process.exit(1);
  }
  return r.stdout.trim();
}

const commit = git('rev-parse', '--short', `${ref}^{commit}`);
const subject = git('log', '-1', '--format=%s', commit);
if (git('status', '--porcelain') !== '') {
  console.warn('Note: uncommitted changes exist. They are NOT part of this deployment.');
}

// Runs on the server. A new folder replaces the old one, ~/recoil/.env stays untouched.
const serverScript = `
set -e
cd "$HOME/recoil"
if [ ! -f .env ]; then echo "Missing $HOME/recoil/.env (RECOIL_DOMAIN=...), see the guide."; exit 1; fi
rm -rf app.new app.old
mkdir app.new
tar -xzf incoming.tar.gz -C app.new
rm incoming.tar.gz
if [ -d app ]; then mv app app.old; fi
mv app.new app
cd app
echo "Building and starting (the first time takes a few minutes)..."
docker compose --env-file ../.env up -d --build --remove-orphans
docker image prune -f > /dev/null
echo "Waiting for the game server..."
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:8787/health; then echo; echo "Game server is running."; exit 0; fi
  sleep 2
done
echo "The game server does not answer. Last log lines:"
docker compose --env-file ../.env logs --tail 40 game
exit 1
`;

const dir = mkdtempSync(join(tmpdir(), 'recoil-deploy-'));
const archive = join(dir, 'app.tar.gz');
let exitCode = 0;
try {
  git('archive', '--format=tar.gz', '-o', archive, commit);
  const mb = (statSync(archive).size / 1024 / 1024).toFixed(1);
  console.log(`Deploying ${commit} "${subject}" to ${host} (${mb} MB)`);
  if (dryRun) {
    console.log(serverScript);
  } else {
    const file = openSync(archive, 'r');
    const upload = spawnSync(
      'ssh',
      [host, 'mkdir -p "$HOME/recoil" && cat > "$HOME/recoil/incoming.tar.gz"'],
      { stdio: [file, 'inherit', 'inherit'] },
    );
    closeSync(file);
    if (upload.status !== 0) throw new Error('Upload over SSH failed (see the message above).');
    const run = spawnSync('ssh', [host, 'bash -s'], {
      input: serverScript,
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    if (run.status !== 0) throw new Error('The server could not start the new version.');
    console.log(`Done: ${commit} is live.`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(exitCode);
