# Unit 1 — PWR Simulator

A browser-based pressurized water reactor simulator that one person can operate. See [PLAN.md](PLAN.md) for the full design and milestones.

**Status:** M1 (reactor core physics) is complete. The core runs against a temporary **test harness** that stands in for the reactor coolant system: you set core inlet temperature, flow and a boron target directly. M2 replaces the harness with the real primary system.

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
| `src/sim/params.ts` | All plant constants (reactivity budget, kinetics data, rod worths, instrument ranges) |
| `src/sim/core/` | Core physics: point kinetics, rods, feedback, xenon/samarium, decay heat, fuel/clad heat transfer, nuclear instruments |
| `src/sim/initialConditions.ts` | Starting-state definitions (cold shutdown through 100 % power) |
| `src/sim/unit1.ts` | The Unit 1 `PlantModel`: core, test harness, interim trips, tags and inputs |
| `src/ui/debug/` | Developer panel: controls, tag table, trend and event log |

The simulation runs in a Web Worker. The UI sends commands to the worker and receives about 20 frames per second of tag values.

### Core model at a glance

| Item | Value |
|---|---|
| Rated power | 3000 MWt |
| Kinetics | 6 delayed-neutron groups, β = 650 pcm, Λ = 20 µs, implicit solver |
| Rods | 2 shutdown and 4 control banks (7000 pcm), S-curve worth, 100-step overlap, 2 s drop |
| Critical boron | about 1460 ppm at hot zero power (no xenon); about 1120 ppm at full power (equilibrium xenon) |
| Coefficients | MTC −23 pcm/K at HZP and −30 pcm/K at HFP; Doppler about −2.5 pcm/K |
| Xenon | −2700 pcm equilibrium at 100 %, peaks about 9 h after a trip |
| Decay heat | 8-group fit to Way–Wigner (about 6 % right after a trip) |
| Interim trips | Manual, high flux (109 %), high startup rate (5 DPM); the full RPS arrives in M4 |

**Try it:** start from **Hot standby**, set rod speed to 72, and hold **Rods OUT** at 20x. Watch the source range multiply as the control banks come out. Criticality is expected with control bank D near 120 steps.

### Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Pause / resume |
| `.` | Single step (while paused) |
| `1`–`4` | Time scale 1x / 5x / 20x / 100x |

## Deployment

Pushes to `main` deploy to GitHub Pages through `.github/workflows/pages.yml`. Before the first deploy, enable it once in the repository: **Settings → Pages → Source: GitHub Actions**.
