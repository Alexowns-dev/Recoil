# KICKFLIP

Fast desktop browser FPS where the weapon is also your main movement tool.

## Start

```bash
npm install
npx playwright install chromium
npm run dev
```

Then open http://localhost:5173 and click into the window. Esc pauses.

## Development

- `npm run check`: typecheck, lint, unit tests
- `npm run build`: production build into `dist/`
- `npm run test:e2e`: browser smoke test, screenshots in `artifacts/`
- `http://localhost:5173/?test=1`: test mode without pointer lock (dev builds only)

Project brief: `docs/SPEC.md`. Current state: `docs/PROGRESS.md`.
