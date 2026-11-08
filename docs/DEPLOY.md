# Deploying RECOIL

**Setting up the VPS step by step (German, no prior knowledge needed): `docs/VPS-ANLEITUNG.md`.**
That is the recommended way: `compose.yaml` (game + Caddy with HTTPS) and `npm run deploy`.
This page is the general reference.

Two parts:

- **Client**: static files from `npm run build` (folder `dist/`). They work in any subfolder,
  because the build uses relative paths (`base: './'` in `vite.config.ts`).
- **Game server**: `src/server/main.ts`, a small Node process. It is only needed for online
  play (duel vs a friend, practice vs a server bot). The menu, playground, time trial and bot
  duel run fully in the browser.

## Step 1 (free): the game on your website, offline modes only

```bash
npm run build
```

Upload the contents of `dist/` into a subfolder of your website, for example
`https://example.com/games/kickflip/`. Any static hosting works, also the free ones (GitHub
Pages, Cloudflare Pages, Netlify, a plain web space). No server and no costs.

A build without a configured game server **hides the online entries** in the menu, so
visitors see no buttons that cannot work. Turning online on later is a new build (step 2).

## Step 2 (later): online play

The client finds the game server in this order:

1. `?server=wss://...` in the page URL (for testing; also shows the online entries).
2. `VITE_KICKFLIP_SERVER` at build time:
   - `wss://kickflip.example.com`: a separate game server (option A).
   - `same-host`: the page and the server share one host (option B, the Dockerfile sets it).
3. The page's own host (`ws://` or `wss://`, matching `http` or `https`). The Vite dev and
   preview ports (5173 and 4173) use `ws://<host>:8787` instead.

Online entries show in development, and in a build only when `VITE_KICKFLIP_SERVER` was set.

### Option A: the game in a subfolder of your website, the server separately

1. Build the client with the server address:
   ```bash
   VITE_KICKFLIP_SERVER=wss://kickflip.example.com npm run build
   ```
   On Windows PowerShell: `$env:VITE_KICKFLIP_SERVER='wss://kickflip.example.com'; npm run build`.
2. Upload the contents of `dist/` into the subfolder of the website.
3. Run the game server (any provider with Docker; 1 vCPU and 512 MB are plenty for a few
   rooms). Only your website may connect:
   ```bash
   docker build -t kickflip .
   docker run -d --restart unless-stopped -p 127.0.0.1:8787:8787 \
     -e ALLOWED_ORIGINS=https://example.com,https://www.example.com kickflip
   ```
4. Put a reverse proxy with TLS in front, because an `https` page may only open `wss://`.
   Caddy gets the certificate by itself:
   ```
   kickflip.example.com {
       reverse_proxy 127.0.0.1:8787
   }
   ```
5. Point the DNS name (`kickflip.example.com`) at the server.

### Option B: everything on one server

The Docker image serves the built client itself (`--static dist`, online on). The game is
then at `https://kickflip.example.com/`. Steps 3 to 5 from option A are all you need
(`ALLOWED_ORIGINS=https://kickflip.example.com`).

Without Docker:

```bash
npm ci
VITE_KICKFLIP_SERVER=same-host npm run build
npm run server -- --static dist
```

### What a game server costs

It must run all the time and keep WebSocket connections open, which plain web space and
static hosts cannot do. As of early 2026 (prices and free tiers change; check before
deciding):

- Small VPS (for example Hetzner, Netcup): about 4 to 6 EUR per month. Simplest and reliable.
- Free tiers that sleep when idle (for example Render): the first visitor waits up to a minute
  until the server wakes. Fine for tests with friends.
- Free VMs (for example Oracle Cloud "Always Free"): no costs, but more setup and a credit
  card for sign-up.

## Server settings

| Setting           | Meaning                                                                         |
| ----------------- | ------------------------------------------------------------------------------- |
| `PORT`            | Port (default 8787).                                                            |
| `ALLOWED_ORIGINS` | Comma-separated pages that may connect, e.g. `https://example.com`. Unset: any. |
| `TRUST_PROXY=1`   | Read the visitor's address from X-Forwarded-For. Only behind your own proxy.    |
| `DATA_DIR`        | Folder for friendships (`friends.json`). Unset: kept in memory only.            |
| `--static <dir>`  | Also serve the built client from `<dir>`.                                       |
| `GET /health`     | `{"ok":true,"rooms":n}` for uptime checks.                                      |

Limits (connections, rooms, messages, idle times) are in `src/server/limits.ts`. `npm run roomcost`
shows what a room costs on the machine it runs on.

## Checking it

- `https://<your page>/?online=create` should show a six-digit room code.
- `https://<your page>/?online=bot-medium` starts a practice duel against a server bot.
- A second browser (or a friend) opens the main menu, enters the code under "Online duel"
  and presses Join.
- `&lag=80&jitter=20` on any online URL delays all traffic on purpose (80 +- 20 ms each way),
  to feel internet conditions with the server on the same PC.
- If the panel says "Cannot reach the game server (...)", the address in brackets is the one
  the client tried.

## Not done yet (on purpose)

- There is no matchmaking, no accounts and no persistence: rooms live in memory and end when
  everybody leaves or the server restarts.
- The Dockerfile keeps the dev dependencies (`tsx` runs the TypeScript server directly). A
  slimmer image would compile the server first.
