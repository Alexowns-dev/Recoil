# Progress

## State

- **M0 (skeleton) done.** `check`, `build` and `test:e2e` green.
- Test room (`src/levels/testRoom.ts`) rendered as one merged mesh (1 draw call) with a procedural
  grid/edge shader and distance fog. Static camera at spawn eye height, mouse look every frame,
  pointer lock with `unadjustedMovement` fallback, pause overlay on lock loss, crosshair.
- Test mode `?test=1` (dev builds only) skips pointer lock; `window.__kickflip` exposes frame count,
  pause state, draw calls, `setLook` and a pixel sampler (proves WebGL actually rendered).
- Tests: FOV conversion, level validation, and ESLint purity rules for `src/sim` (each forbidden
  import/global/property is linted in a probe file and must be flagged). E2E: smoke test with
  console check and 3 screenshots in `artifacts/`.
- `npm run metrics` and `npm run bench` are placeholders until M1.

## Decisions

- Project root is the existing folder `BrowserGame/` instead of a `kickflip/` subfolder (the layout in
  SPEC section 4 applies relative to this root). Reason: avoids an extra nesting level.
- `docs/SPEC.md` is a byte-identical copy of the original brief `KICKFLIP_SPEC.md`.
- Default branch: `main`. `.gitattributes` forces LF line endings (matches Prettier, avoids CRLF churn
  on Windows).
- Toolchain as installed: TypeScript 6.0, Vite 8.3, Vitest 5.0, ESLint 10 (flat config with
  typescript-eslint strict), Playwright 1.64, three 0.186. `@types/node` added for config/test typing.
- Level shader outputs linear color and uses three's `colorspace_fragment`, so vertex colors, fog and
  `scene.background` share one color pipeline.
- In-game UI text is English (consistent with code); conversation with the user stays German.
- Yaw 0 looks along -Z; camera rotation order `YXZ`, pitch clamped to +-89 deg.
- Mouse sensitivity: 0.022 deg per count x sensitivity 2 (tunable later in M6 settings).
- E2E runs against the Vite dev server (test hook only exists in dev builds); Chromium uses
  SwiftShader flags.
- Vite chunk size warning limit raised to 800 kB: three.js alone is ~500 kB minified.
- `npm run format` added (Prettier write) as a convenience script.

## Known issues

- Floor and wall colors are close; readability of materials may need more contrast (revisit with the
  arena in M4).
- E2E runs only Chromium; Firefox pointer lock fallback is untested automatically.

## Next step

- M1 (movement core): propose plan, wait for approval.
