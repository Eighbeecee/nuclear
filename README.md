# Unit 1 — PWR Simulator

A browser-based pressurized water reactor simulator that one person can operate. See [PLAN.md](PLAN.md) for the full design and milestones.

**Status:** M3 (secondary plant) is complete. The whole plant is now modelled: core, reactor coolant system, pressurizer, CVCS, simplified RHR, steam generators, steam header, turbine-generator, steam dumps, relief valves, and main and auxiliary feedwater. Automatic rod control and the full protection system come in M4.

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
| `src/sim/primary/` | RCS loops and pumps (`rcs.ts`), pressurizer (`pressurizer.ts`), CVCS (`cvcs.ts`) |
| `src/sim/water/` | IAPWS-97 water/steam property tables and the two-phase solver (`scripts/gen_water_tables.py` regenerates them) |
| `src/sim/secondary/` | Steam generator shell side (`steamGenerator.ts`), steam header and MSIVs (`steamHeader.ts`), turbine-generator and EHC (`turbine.ts`), plant wiring, inputs and tags (`secondary.ts`) |
| `src/control/pzrControl.ts` | Pressurizer pressure and level controllers (MAN/AUTO) |
| `src/control/secondaryControl.ts` | Steam dumps (pressure and Tavg modes), ARVs, 3-element feedwater, AFW |
| `src/sim/initialConditions.ts` | Starting-state definitions (cold shutdown through 100 % power) |
| `src/sim/unit1.ts` | The Unit 1 `PlantModel`: wiring, interlocks, interim trips, tags and inputs |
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
| Interim trips | Manual, high flux (109 %), high startup rate (5 DPM), pressurizer pressure high (16.55 MPa) and low (13.4 MPa), low flow (87 %); low pressure and low flow are blocked below 10 % power. The full RPS arrives in M4 |

### Primary system at a glance

| Item | Value |
|---|---|
| Loops | 2 loops of 8300 kg/s; 9 well-mixed nodes; 190 m³ of coolant plus 700 MJ/K of metal |
| RCPs | 6 MW of heat each; 12 s coastdown time constant; one pump running gives 57.5 % flow; natural circulation when both are stopped; cannot start below 2.2 MPa |
| Pressurizer | 45 m³ in saturated equilibrium, with a stratified insurge layer (about 0.07 MPa per % level on insurge). Heaters 0.5 + 1.3 MW; spray up to 25 kg/s; PORVs at 16.2 MPa; safety valves at 17.2 MPa |
| Programmes | Tavg 291.7 → 307 °C and pressurizer level 25 → 55 % from 0 to 100 % power; nominal pressure 15.51 MPa |
| CVCS | Letdown 0, 4.5 or 7.5 kg/s; charging set by the level controller; VCT with auto makeup and holdup diversion; dilute and borate batches (boric acid 7000 ppm) |
| RHR | Simplified heat exchanger for cold shutdown; interlocked off above 3.1 MPa and 180 °C |
| Full-load steam pressure | About 6.8 MPa; no-load 7.6 MPa |

### Secondary plant at a glance

| Item | Value |
|---|---|
| Steam generators | 300 m³ shell side in saturated equilibrium; narrow-range level includes riser voids, so it **swells** on load increases and **shrinks** on trips; heat transfer falls as the tube bundle uncovers |
| Steam header | MSIVs (5 s stroke); header pressure solved each step from SG supply against turbine and dump demand |
| Turbine-generator | About 996 MWe at 100 % (33 % efficiency). Latch, roll at 300 rpm/min, synchronise within ±5 rpm, then load control with a ramp rate. Overspeed trip at 1980 rpm |
| Steam dumps | 40 % capacity. Pressure mode holds header pressure at hot standby; Tavg mode arms on a trip or load rejection |
| Relief | ARV per SG (auto at 7.85 MPa); SG safety valves at 8.2 MPa |
| Feedwater | 2 main feed pumps (one carries about 65 % power), 3-element level control per SG, feed heating with turbine load (227 °C at full power) |
| Auxiliary feedwater | 80 kg/s from the condensate storage tank at 40 °C; auto-starts on SG low-low level or loss of both main feed pumps |
| Interim trips added | SG low-low level (15 %); turbine trip above 50 % power. A reactor trip trips the turbine; SG high-high level (85 %) trips the turbine |

**Try it:**
- **Approach to criticality:** start from **Hot standby**, set rod speed to 72, and hold **Rods OUT** at 20x. Criticality is expected with control bank D near 120 steps.
- **Reactor trip:** start from **100% power** and press **Reactor trip**. The turbine trips, the steam dumps open and SG levels shrink, then everything settles at no-load.
- **Load change:** at **50% power** raise the turbine **Load setpoint**. Watch the SG level swell, then 3-element control restore it. With rods in manual, Tavg falls below Tref.
- **Turbine trip and re-sync:** at **50% power** trip the turbine (the reactor stays up and the dumps carry the steam). Then latch, wait for 1800 rpm, synchronise and reload.
- **Heatup:** start from **Cold shutdown**, switch off **RHR in service**, and run at 100x. The plant heats up at about 30 K/h on pump heat. Raise the pressure setpoint ahead of temperature to keep subcooling margin.

### Keyboard shortcuts

| Key | Action |
|---|---|
| Space | Pause / resume |
| `.` | Single step (while paused) |
| `1`–`4` | Time scale 1x / 5x / 20x / 100x |

## Deployment

Pushes to `main` deploy to GitHub Pages through `.github/workflows/pages.yml`. Before the first deploy, enable it once in the repository: **Settings → Pages → Source: GitHub Actions**.
