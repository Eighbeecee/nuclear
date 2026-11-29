# PWR Simulator — Design Plan

A browser-based simulator of a pressurized water reactor (PWR) that one person can run. It is simplified where realism would only add busywork, but detailed enough that transients, feedback and plant interactions behave plausibly.

## Decisions so far

| Topic | Choice |
|---|---|
| Reactor | "Unit 1": generic 2-loop PWR, about 3000 MWt / 1000 MWe |
| Start states | Cold shutdown and hot standby, plus hot zero power, 50% and 100% shortcuts |
| Burnup | Fixed core state for v1, with no BOL/MOL/EOL selection |
| Deployment | GitHub Pages through GitHub Actions |
| Platform | Browser: TypeScript, Vite, Canvas/SVG |
| Physics | Point kinetics (6 delayed groups), xenon/iodine, decay heat, Doppler and moderator feedback, lumped thermal-hydraulics |
| Usage | Sandbox, scenarios with faults, and grid demand with scoring |
| Automation | MAN/AUTO switch on every major subsystem |
| Time | Pause, 1x, and fast-forward up to 100x |
| UI | Two themes, Modern HMI and Retro analog, sharing one layout model |
| Testing | Vitest physics sanity tests |

---

## 1. Architecture

```
src/
  sim/          Pure TypeScript physics. No DOM. Deterministic. step(state, inputs, dt)
    kinetics.ts       point kinetics, reactivity summation, neutron source
    poisons.ts        I-135 / Xe-135 (and optionally Pm/Sm)
    decayHeat.ts      multi-group decay-heat fit
    core.ts           fuel / clad / coolant heat transfer
    primary.ts        loops, RCPs, flow and coastdown, transport delays
    pressurizer.ts    two-phase mass/energy balance, heaters, spray, relief
    steamGen.ts       SG secondary inventory, level (shrink/swell), steam pressure
    secondary.ts      feedwater, steam header, turbine/generator, steam dumps, condenser
    cvcs.ts           charging/letdown, boration and dilution
    eccs.ts           SI pumps, accumulators, simple containment
    instruments.ts    NI ranges, startup rate, sensor lag/noise
    params.ts         all plant constants in one place
  control/      Automatic controllers (PI loops) and the protection system
    rodControl.ts, pzrControl.ts, fwControl.ts, steamDump.ts, turbineControl.ts
    rps.ts            reactor trips, permissives, ESF actuation
    alarms.ts         annunciator logic (first-out, acknowledge, reset)
  game/         Scenarios, fault injection, grid demand, scoring, save/load
  engine/       Fixed-step loop, time scaling, Web Worker bridge, history buffers
  ui/
    layout/           theme-agnostic panel and widget descriptions bound to sim tags
    themes/modern/    flat HMI renderer
    themes/retro/     analog dials, chart recorders, lit tiles
tests/          Vitest physics and controller tests
```

Key principles:
- **The simulation core is pure and headless.** UI and tests drive it the same way: `step(state, operatorInputs, dt) → state`. This keeps it testable, lets it run in a **Web Worker** so fast-forward doesn't stall the UI, and makes save/load trivial (the state is plain JSON).
- **A tag database.** Every displayed value and control has a tag name such as `RCS.PZR.PRESS` or `ROD.BANK_D.POS`. Widgets bind to tags, which lets the two themes share one layout.
- **Integration:** a fixed 50 ms thermal step. Kinetics sub-steps with an implicit (stiff) solver, because the prompt neutron lifetime is about 2×10⁻⁵ s. At 100x that's roughly 2000 thermal steps per wall-second, which is cheap.

## 2. Physics model

### 2.1 Neutronics
- **Point kinetics** with 6 delayed-neutron groups, solved implicitly. Includes an **external neutron source**, so subcritical multiplication and source-range counts behave correctly during approach to criticality.
- **Total reactivity** is the sum of:
  - **Control rods:** 4 control banks (A–D) and 2 shutdown banks, with an S-shaped integral worth curve and bank overlap.
  - **Soluble boron:** about −10 pcm/ppm.
  - **Doppler (fuel temperature):** about −2.5 pcm/K.
  - **Moderator temperature coefficient (MTC):** a function of boron concentration. It becomes less negative at high boron and can go slightly positive at beginning of life (BOL), which is a real operational nuance.
  - **Xenon and samarium:** computed by the poison model in 2.2.
- **Power** is split into prompt fission power plus decay heat.

### 2.2 Fission products and decay heat
- **I-135 → Xe-135 chain** with burnout by flux. This produces equilibrium xenon, the post-trip xenon peak about 8–10 hours later, and the classic "xenon pit" restart challenge.
- **Sm-149 (optional, low priority).**
- **Decay heat** uses a roughly 6-group exponential fit to ANS-5.1: about 6–7% just after a trip, about 1% after an hour.

### 2.3 Core heat transfer
- **Lumped nodes:** fuel → clad → coolant, with a gap conductance and a flow-dependent film coefficient.
- **Derived margins:** a simplified DNBR margin and the peak fuel centreline temperature. They feed the alarms and scoring and stay out of the operator's way.

### 2.4 Primary system (RCS)
- **2 loops,** each with a hot leg, SG tubes, a cold leg and an RCP. Two loops make asymmetric faults possible, such as a single pump trip or a single SG problem.
- **Coolant transport** is modelled as nodes with transport delays, so the temperature at the SG lags the core.
- **RCP behaviour:**
  - flow coastdown after a trip
  - natural circulation at low flow, simplified as a buoyancy-driven flow ∝ (ΔT)^(1/3)
- **Pressure** comes from the pressurizer model.

### 2.5 Pressurizer
- **Two-region model:** a steam space and a water space, at saturation. Pressure is derived from mass and energy balances.
- **Components:**
  - proportional and backup heaters
  - spray, taken from the cold leg
  - PORVs and code safety valves
  - surge flow driven by RCS thermal expansion and contraction (the main thing the operator fights)

### 2.6 Steam generators and secondary
- **SG secondary model:**
  - lumped water/steam inventory at saturation
  - heat transfer of UA × (T_primary − T_sat)
  - **shrink/swell** on level, which is the classic operator trap
- **Steam header and steam flow paths:** turbine control valve, steam dumps to the condenser, atmospheric dump valves, and MSIVs.
- **Turbine/generator:** steam flow → MWe through an efficiency curve. Includes grid synchronisation, a load setpoint with a ramp rate, and turbine trip.
- **Feedwater:** main FW pumps with regulating valves, plus auxiliary feedwater for low power and accidents.
- **Condenser:** simplified to an available/unavailable heat sink, with loss of vacuum as a fault.

### 2.7 Supporting systems (simplified)
- **CVCS:**
  - charging and letdown to control pressurizer level
  - boration and dilution, with mixing delay into the RCS
  - an auto-makeup mode
- **ECCS:** high-head SI, accumulators that inject below a set pressure, and low-head SI. Single lumped injection paths, with no piping detail.
- **Containment:** one lumped pressure/temperature node, used for LOCA scenarios.

### 2.8 Instrumentation
- **Nuclear instruments:** source range (counts per second), intermediate range (amps) and power range (%), with overlap and range-specific behaviour.
- **Startup rate** in decades per minute (DPM).
- **Realistic sensor lag and optional noise.** Indicated values can differ from true values, which allows instrument-failure faults.

### 2.9 Deliberately left out
- spatial flux shape (beyond an optional axial-offset indicator)
- detailed two-phase flow in the core
- piping and valve hydraulics
- electrical distribution beyond "offsite power available / diesels"
- chemistry other than boron
- refuelling
- full cold-shutdown detail: RHR is a single simplified heat exchanger (added in M2 so cold shutdown can hold steady), and there is no solid-pressurizer operation. Cold start begins at about 60 °C and 2.8 MPa with the pressurizer bubble already drawn; the operator heats up with RCP heat and pressurizer heaters, using the steam dumps for control.
- core burnup and cycle selection

## 3. Control and protection

### 3.1 Operator controls (each MAN/AUTO where it makes sense)

| Subsystem | Manual controls | Auto behaviour |
|---|---|---|
| Rods | Bank select, in/out, speed | Holds Tavg on the programmed Tref(load) |
| Boron | Borate/dilute volume, blend | Auto-makeup holds the volume control tank (VCT) level |
| Pressurizer | Heaters, spray, PORV | Holds pressure at 15.5 MPa and level on the programme |
| RCPs | Start/stop per pump | — |
| Feedwater | Valve position per SG, AFW | 3-element control (level, steam flow, feed flow) |
| Turbine | Load setpoint, ramp rate, sync, trip | Load follow to grid demand |
| Steam dumps | Valve demand | Tavg mode, or pressure mode at low power |
| Safety | Manual reactor trip, manual SI, MSIV close | — |

With every subsystem in AUTO, one person can supervise the plant; switching subsystems to MAN raises the difficulty.

### 3.2 Reactor protection system (simplified)
- **Trips:**
  - high flux (low and high setpoint)
  - high startup rate
  - simplified overtemperature ΔT and overpower ΔT
  - low and high pressurizer pressure
  - high pressurizer level
  - low RCS flow / RCP trip
  - low-low SG level
  - turbine trip above P-9
  - manual trip
- **Permissives,** simplified: P-6 (source range block), P-10 (low-power trip block) and P-9.
- **ESF actuation:** SI on low pressurizer pressure or high containment pressure, and AFW auto-start.
- **Trip response:** rods drop in about 2 s.

### 3.3 Alarms
- **Annunciator:** about 40–60 windows with first-out indication and acknowledge/reset.
- **Audio:** an optional horn.

## 4. Game layer

- **Sandbox:** pick a starting state (cold shutdown, hot standby, hot zero power, 50% power or 100% power) and play freely.
- **Scenarios:** scripted initial conditions, objectives and timed or conditional events. Planned scenarios:
  1. Heatup from cold shutdown to hot standby (long, so it's best played at high time acceleration)
  2. Approach to criticality from hot standby, using an inverse count-rate (1/M) plot
  3. Power ascension to 100%
  4. Load following a daily curve
  5. Restart after a trip, racing the xenon peak
  6. Faults: RCP trip, turbine trip, loss of main feedwater, stuck or dropped rod, PORV stuck open, SG tube rupture, small-break LOCA, loss of offsite power, instrument failures
- **Fault injection:** faults can be triggered from a menu in sandbox mode, or randomly on harder difficulties.
- **Grid demand mode:** follow a demand and price curve over a simulated day or week.
  - **Earns:** revenue in MWh × price.
  - **Penalties:** deviation from demand, trips, safety-limit violations (DNBR, fuel temperature, pressure) and extra boron waste.
  - **Difficulty multiplier:** scales with how many subsystems are in MAN.
- **Save/load:** the full state as JSON in localStorage, plus file export.

### 4.1 Guided tutorials

Step-by-step lessons played inside the simulator, plus a written operator guide covering the same ground.

**How a tutorial works:**
- It builds on the scenario engine (M6). Each tutorial is a sequence of **steps**, and each step has:
  - an instruction
  - a short "why" explanation of the physics or reason
  - a completion condition checked against plant tags
  - optional hints, shown if the player is stuck for a while
- **Show me:** highlights the relevant control or indication on screen, switching to its screen if needed. Widgets get a tag/input marker so any of them can be highlighted.
- **Pacing:**
  - The tutorial can pause the plant at each new step.
  - It suggests a time speed for slow stretches (for example 100× during a heat-up).
  - It returns to 1× for anything delicate.
- **Panel:** a docked tutorial panel shows the current step, progress, the step list and Back/Skip. It works alongside multi-window use.
- **Completion:** finished tutorials are remembered locally and marked in the library.
- **New aids the tutorials need:**
  - an inverse count-rate (1/M) plot for the approach to criticality
  - an estimated critical position / critical boron readout

**Tutorials:**

1. **Cold shutdown to hot standby (heat-up)**
   - **Orientation:** the screens, alarm panel, time controls and the plant mimic.
   - **Starting point:** RCPs running, RHR in service, pressure at 2.8 MPa, and low-pressure SI blocked.
   - **Start the heat-up:** take RHR out of service. Pump heat raises temperature by about 30 K/h.
   - **Raise pressure ahead of temperature** to keep core exit subcooling above 15 K. The tutorial suggests pressure steps against temperature, for example:

     | Temperature | Pressure |
     |---|---|
     | about 150 °C | 5 MPa |
     | about 230 °C | 10 MPa |
     | about 280 °C | 15.5 MPa |

   - **SI block:** it clears by itself above 13.8 MPa.
   - **Dilute during the heat-up** toward the boron needed for the startup (about 1460 ppm). Dilution takes hours, so start it early.
   - **Finish at hot standby:** Tavg 291.7 °C and 15.5 MPa, with the steam dumps holding no-load steam pressure (7.6 MPa).
2. **Hot standby to criticality and hot zero power**
   - **Before starting:** shutdown banks fully out; check boron against the estimated critical position (ECP).
   - **Withdraw the control banks in stages,** waiting for the source range to settle after each pull. Plot 1/M to predict where criticality will come.
   - **Recognise criticality:** a steady positive startup rate with the rods still.
   - **Hold about 0.5 DPM,** then level off in the intermediate range (about 1e-8 A). That is hot zero power (0 %).
3. **Hot zero power to full power (raising power)**
   - **First few percent:** raise power with rods or dilution, and watch heat-up of the coolant and the moderator feedback.
   - **Feedwater:** start main feedwater before AFW runs out of capacity (about 4 %).
   - **Turbine:** latch it (it rolls to 1800 rpm), then synchronise before 25 % power, which is the power-range low-setpoint trip.
   - **Load:** raise the load setpoint at a sensible ramp rate. Put rods in automatic above 15 % turbine load.
   - **Xenon and boron:** xenon builds as power rises, so dilute to keep the rods in a good band, above the insertion limit.
   - **Finish:** reach 100 % power at about 996 MWe.
4. **Reducing power and shutting down**
   - **Reduce load** with automatic rods. Borate to keep the rods above the insertion limit.
   - **Xenon after a reduction:** it builds up for several hours. Learn what that means for returning to power.
   - **Below about 15 %:** take rods to manual, unload the turbine and trip it, and let the steam dumps take the steam.
   - **Shut down:** insert rods to make the reactor subcritical, reaching hot standby.
   - **Optional cool-down to cold shutdown:**
     - steam-dump cooldown
     - block SI below 13.8 MPa
     - place RHR in service below 180 °C and 3.1 MPa

**Written operator guide:** `docs/operator-guide.md` covers the same procedures for reading outside the game. It includes the key numbers (setpoints, trip limits, ECP and rates), and the in-game panel can link to it.

## 5. User interface

- **Screens, as tabs or a grid:**
  1. **Overview:** a plant mimic diagram with key values and the alarm panel.
  2. **Reactor:** rod positions, NI channels, startup rate, the reactivity breakdown, xenon and boron.
  3. **Primary:** loops, RCPs, pressurizer and CVCS.
  4. **Secondary:** SGs, feedwater, turbine/generator and steam dumps.
  5. **Trends:** configurable charts from a ring-buffer history (hours of data, decimated).
  6. **Scenario / grid:** objectives, demand curve and score.
- **Themes:** the layout is described once with widget types (gauge, bar, trend, switch, annunciator tile, mimic element). The modern renderer shipped in M5; the retro renderer is milestone M9 and will be selectable from the header. There are two renderers:
  - **Modern HMI:** flat dark panels, digital readouts, colour-coded mimic and canvas trends.
  - **Retro analog:** needle dials, strip-chart recorders, illuminated annunciator tiles and rotary switches.
- **Time controls** are always visible: pause, 1x, 5x, 20x and 100x. Fast-forward limits itself automatically during fast transients (for example, after a trip it drops to 1x).
- **Keyboard shortcuts** for rods, trip and time.

## 6. Testing strategy (Vitest)

- **Steady state:** at 100% power with all subsystems in AUTO, the plant holds within tight bands for 1 simulated hour.
- **Kinetics:** a step reactivity insertion matches the analytic period (inhour equation). Prompt jump/drop behaves correctly.
- **Scram:** power falls to decay-heat levels, and decay heat matches the fit within tolerance.
- **Xenon:** equilibrium value is correct, and the post-trip peak lands about 8–10 hours out.
- **Feedback:** the power defect has the right sign and rough magnitude. A boron change yields the expected reactivity.
- **Pressurizer:** an insurge raises pressure, and heaters and spray move pressure the right way.
- **Conservation:** RCS mass and energy balance within tolerance, with no flows.
- **Controllers:** step responses settle without sustained oscillation.

## 7. Milestones

**Progress:** M0–M6 are complete.

**Design direction (from M4 on):** the plant should be playable by one person. Physics stays detailed, but the operator surface stays small: routine plumbing is automatic, and controls exist only where the decision is interesting (rods, boron, load, pumps, turbine, safety systems). New features should follow this rule.

| # | Milestone | Deliverable |
|---|---|---|
| M0 | Scaffolding | Vite + TS + Vitest + lint, engine loop, time control, Web Worker, debug tag viewer |
| M1 | Neutronics | Kinetics, reactivity, rods, boron, poisons, decay heat, fuel temperature, with tests |
| M2 | Primary | RCS loops, RCPs, pressurizer, CVCS, with tests |
| M3 | Secondary | SGs, feedwater, steam header, turbine, steam dumps, with tests |
| M4 | Control and protection | All AUTO controllers, RPS/ESF, alarms; full-power steady-state test passes |
| M5 | Modern UI | All screens, mimic, trends, annunciator |
| M6 | Scenarios and faults | Scenario engine, fault library, save/load |
| M7 | Grid and scoring | Demand/price curves, scoring, difficulty |
| M8 | Tutorials | Guided tutorials 1–4 (section 4.1): step engine, tutorial panel, "show me" highlighting, 1/M plot, ECP readout, written operator guide |
| M9 | Retro theme | Analog renderer for the same layout (needle dials, strip-chart recorders, lit annunciator tiles, rotary switches), switchable from the header |
| M10 | Balance and polish | Tuning, contextual hints outside the tutorials, keyboard shortcuts, performance |

Each milestone ends with something runnable, so you can steer as we go. M1–M4 can each have a minimal debug UI before the real UI arrives in M5.

## 8. Resolved questions

1. **Plant identity:** "Unit 1".
2. **Start states:** both cold shutdown and hot standby are available.
3. **Loops:** 2 loops for now.
4. **Burnup selection:** not in scope.
5. **Deployment:** GitHub Pages.
