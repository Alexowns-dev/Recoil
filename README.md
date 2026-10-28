# KICKFLIP

Fast desktop browser FPS where the weapon is also your main movement tool.

## Start

```bash
npm install
npx playwright install chromium
npm run dev
```

Then open http://localhost:5173 in Chrome, Edge or Firefox (a normal tab, not an embedded
preview). The main menu starts the playground or a time trial; settings (mouse, FOV, volume,
keys) are in the menu and in the pause menu (Esc). Direct links: the test room is at
http://localhost:5173/?level=test-room and the time trial at
http://localhost:5173/?level=course-1. On Windows PowerShell, use `npm.cmd` if `npm` is blocked.

Controls: WASD move, mouse aim, left click shoot, Space jump / wall-kick, Shift or C crouch /
slide, R restart, H debug overlay, Esc pause (with tuning panel).

## Development

- `npm run check`: typecheck, lint, unit tests
- `npm run build`: production build into `dist/`
- `npm run test:e2e`: browser tests, screenshots in `artifacts/` (level views in
  `artifacts/levels/`)
- `npm run metrics`: movement numbers for the current config
- `npm run bench`: sim tick time with player + 6 dummies
- `npm run duels`: headless bot-vs-bot duels with exchange statistics
- `http://localhost:5173/?test=1`: test mode without pointer lock (dev builds only)

Project brief: `docs/SPEC.md`. Current state: `docs/PROGRESS.md`.
