# Deploying KICKFLIP

Two parts:

- **Client**: static files from `npm run build` (folder `dist/`). They work in any subfolder,
  because the build uses relative paths (`base: './'` in `vite.config.ts`).
- **Game server**: `src/server/main.ts`, a small Node process. It is only needed for the
  online duel. The menu, playground, time trial and bot duel work without it.

The client finds the game server in this order:

1. `?server=wss://...` in the page URL (for testing).
2. `VITE_KICKFLIP_SERVER` at build time, for example
   `VITE_KICKFLIP_SERVER=wss://kickflip.example.com npm run build`.
3. The page's own host (`ws://` or `wss://`, matching `http` or `https`). The Vite dev and
   preview ports (5173 and 4173) use `ws://<host>:8787` instead.

## Option A: the game in a subfolder of your website, the server separately

This fits a website with several projects, for example `https://example.com/projects/kickflip/`.

1. Build the client with the server address:
   ```bash
   VITE_KICKFLIP_SERVER=wss://kickflip.example.com npm run build
   ```
   On Windows PowerShell: `$env:VITE_KICKFLIP_SERVER='wss://kickflip.example.com'; npm run build`.
2. Upload the contents of `dist/` into the subfolder of the website (FTP, Git deploy, and so on).
3. Run the game server on a small VPS (any provider with Docker; 1 vCPU and 512 MB are plenty
   for a few rooms):
   ```bash
   docker build -t kickflip .
   docker run -d --restart unless-stopped -p 127.0.0.1:8787:8787 kickflip
   ```
4. Put a reverse proxy with TLS in front, because an `https` page may only open `wss://`.
   Caddy gets the certificate by itself:
   ```
   kickflip.example.com {
       reverse_proxy 127.0.0.1:8787
   }
   ```
5. Point the DNS name (`kickflip.example.com`) at the VPS.

Static hosting alone (GitHub Pages, Netlify, a shared host without Node) is enough for the
client. Only the online duel needs the VPS.

## Option B: everything on one server

The Docker image serves the built client itself (`--static dist`). The game is then at
`https://kickflip.example.com/`, and it finds the server automatically (same host). Steps 3 to
5 from option A are all you need.

Without Docker:

```bash
npm ci
npm run build
npm run server -- --static dist
```

## Checking it

- `https://<your page>/?online=create` should show a six-digit room code.
- A second browser (or a friend) opens the main menu, enters the code under "Online duel"
  and presses Join.
- If the panel says "Cannot reach the game server (...)", the address in brackets is the one
  the client tried.

## Not done yet (on purpose)

- The server accepts connections from any origin. To restrict that to your website, check
  the `Origin` header in `src/server/server.ts`.
- There is no matchmaking, no accounts and no persistence: rooms live in memory and end when
  both players leave or the server restarts.
- The Dockerfile keeps the dev dependencies (`tsx` runs the TypeScript server directly). A
  slimmer image would compile the server first.
