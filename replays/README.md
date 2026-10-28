# Regression replays

Runs exported from the game (pause menu, "Export last run") go here as `*.json`.
`src/game/replay.test.ts` re-simulates each one and fails if the finish time or a split
changes, which means the physics changed for a real run. If a change is intended (tuning,
level edit), re-record the run and replace the file; the level version guards level edits.
