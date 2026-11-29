# Unit 1 — PWR Simulator

A browser-based pressurized water reactor simulator that one person can operate. See [PLAN.md](PLAN.md) for the full design and milestones.

**Status:** M0 (scaffolding) is complete. The plant is a placeholder "demo heated loop" that exercises the engine; M1 replaces it with real reactor physics.

## Development

```bash
npm install
npm run dev        # dev server at http://localhost:5173
npm run check      # lint + typecheck + tests
npm run build      # production build in dist/
```

## Architecture (so far)

| Path | Purpose |
|---|---|
| `src/engine/types.ts` | `PlantModel` contract, tag/input metadata, initial conditions, snapshots |
| `src/engine/engine.ts` | Timer-free fixed-step engine: time scaling, pause/step, slowdown events, input validation, save/restore |
| `src/engine/history.ts` | Multi-resolution ring-buffer trend history (1 s × 1 h, 30 s × 48 h) |
| `src/engine/host.ts` | Runs the engine for a remote UI: frames, history and save/load requests |
| `src/engine/worker.ts` / `client.ts` | Web Worker entry and UI-side client |
| `src/sim/` | Plant models; currently only the M0 placeholder |
| `src/ui/debug/` | Developer panel: controls, tag table, trend and event log |

The simulation runs in a Web Worker. The UI sends commands to the worker and receives about 20 frames per second of tag values.

### Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Pause / resume |
| `.` | Single step (while paused) |
| `1`–`4` | Time scale 1x / 5x / 20x / 100x |

## Deployment

Pushes to `main` deploy to GitHub Pages through `.github/workflows/pages.yml`. Before the first deploy, enable it once in the repository: **Settings → Pages → Source: GitHub Actions**.
