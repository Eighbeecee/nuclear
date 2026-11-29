# RBMK Simulator

"Unit 2": a browser-based simulator of an RBMK-1000 graphite-moderated channel reactor that one person can run. It is built on the framework of the [Unit 1 PWR simulator](https://github.com/Eighbeecee/nuclear-pwr): the same engine, multi-window support, modern and retro themes, scenarios, grid mode, tutorials, advisor and alarm sounds, with a new plant model.

**Status:** R0 (framework) is complete. The PWR code has been copied in and its plant removed; the game layer (scenarios, faults, tutorials, advisor, grid mode) is now plant-agnostic in `src/sim/game/`; and a skeleton Unit 2 model runs in the app with AZ-5, alarms and a test reactivity input. See [PLAN.md](PLAN.md) for the design and milestones.

## Development

```bash
npm ci
npm run dev        # http://localhost:5173
npm run check      # lint + typecheck + tests
npm run build
```

## Layout

| Path | Contents |
|---|---|
| `src/engine/` | Model-agnostic runtime: fixed-step engine, history, Web Worker hosts, multi-window hub, client |
| `src/sim/game/` | Plant-agnostic game layer: scenarios, faults, tutorials, advisor, grid mode (`game.ts` wires them into a model) |
| `src/sim/core/` | Reusable core physics: point kinetics, decay heat, poisons, fuel |
| `src/sim/water/` | IAPWS-97 water and steam tables |
| `src/sim/rbmk/` | The Unit 2 plant model |
| `src/control/` | Controllers and protection logic (annunciator) |
| `src/ui/layout/` | Screens as data (`screens.ts`) and the plant-specific shell settings (`plant.ts`: header readings, trip status, keys) |
| `src/ui/modern/`, `src/ui/retro/` | The two renderers |
| `src/ui/sounds/` | Alarm sounds |
| `tests/` | Vitest |

## Deployment

Pushes to `main` deploy to GitHub Pages through `.github/workflows/pages.yml` once Pages is enabled (**Settings → Pages → Source: GitHub Actions**).
