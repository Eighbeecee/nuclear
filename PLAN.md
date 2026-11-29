# RBMK Simulator — Design Plan

A browser-based simulator of an RBMK-1000, the Soviet graphite-moderated, water-cooled channel reactor, that one person can run. It is built on the framework of the Unit 1 PWR simulator ([Eighbeecee/nuclear-pwr](https://github.com/Eighbeecee/nuclear-pwr)): the same engine, multi-window support, modern and retro themes, scenarios, grid mode, tutorials, advisor and sounds. Only the plant model, its controls and its screens change.

The aim is the same fidelity as the PWR: simplified where realism would only add busywork, but detailed enough that the behaviours that make an RBMK different from a PWR appear naturally from the physics rather than being scripted:
- the positive void coefficient;
- a power coefficient that turns positive at low power;
- xenon "pits" after power reductions and axial xenon tilts;
- the operational reactivity margin (ORM);
- the positive scram effect of the original rod design.

This is a plan only. Nothing is built yet, and section 9 lists the questions to settle before R0.

## Decisions so far (proposed)

| Topic | Proposal |
|---|---|
| Reactor | "Unit 1", a generic RBMK-1000: about 3200 MWt, two turbine-generators of 500 MWe each, 1661 fuel channels, 211 control rods |
| Design variant | Selectable core: **1986 design** (large void coefficient, positive scram effect, low ORM limit) or **post-1986 upgrade** (extra absorbers, 2.4 % enrichment with erbium, faster scram, no positive scram effect) |
| Start states | Cold shutdown, hot standby (heated, subcritical), low power (about 5 %), 50 % and 100 %, same as the PWR |
| Platform | Browser: TypeScript, Vite, Canvas/SVG. Same toolchain, CI and GitHub Pages deployment as the PWR |
| Physics | Point kinetics for the power amplitude plus a 1D axial nodal shape model (section 2.1), xenon/iodine per axial node, decay heat, Doppler, void, graphite and coolant temperature feedback, boiling-channel thermal-hydraulics with IAPWS-97 water properties |
| Usage | Sandbox, scenarios with faults, grid demand with scoring, guided tutorials, advisor, as in the PWR |
| Automation | Routine plumbing is automatic. Manual/Auto choices only where they matter: automatic power regulator, drum level, turbine pressure control. About 30 operator controls |
| Time | Pause, 1×, 5×, 20×, 100× |
| UI | Modern HMI and Retro analog themes, per window, sharing one layout model. The retro theme gets an RBMK-style control desk, including the 211-dial rod position panel |
| Testing | Vitest: physics, control, protection, scenarios, layouts, as in the PWR |

---

## 1. Architecture and reuse

The PWR codebase already separates a model-agnostic engine and UI from the plant model. The RBMK keeps that split:

```
src/
  engine/       REUSED AS IS: fixed-step engine, history, hosts, workers, multi-window hub, client
  sim/
    water/      REUSED: IAPWS-97 tables and two-phase helpers (extended to 7 MPa boiling channels)
    core/       ADAPTED: point kinetics, decay heat, poisons and fuel are reused; rods and feedback are new;
                NEW axial.ts: 1D axial shape model (section 2.1)
    circulation/ NEW: fuel channels, main circulation pumps, headers, drum separators, downcomers
    steam/      ADAPTED from secondary/: steam lines, BRU-K / BRU-A relief, two turbines (from turbine.ts),
                condenser, deaerator, feed pumps
    rbmk/       NEW plant model (state, inputs, tags, init, step, read, protection, alarms, faults,
                scenarios, tutorials, advisor rules, grid hooks): same shape as sim/unit1/
  control/      NEW controllers: automatic power regulator (AR/LAR), drum level, pressure; protection (AZ-5 etc.)
                REUSED: annunciator logic
  ui/
    layout/     NEW screens for the RBMK (same widget kinds); new widgets for the core map and axial shape
    modern/, retro/, sounds/, debug/   REUSED; new widgets added where the RBMK needs them
tests/          REUSED harness; new physics and protection tests
```

**Repository approach (proposed):** start the RBMK repository from a copy of the PWR code at a tagged commit, delete the PWR plant (`sim/unit1`, `sim/primary`, PWR-specific controls and screens), and build the RBMK plant in its place. Generic modules (engine, UI renderers, sounds, scenario, tutorial and grid runners) stay byte-for-byte identical where possible, so fixes can be copied between repositories. Extracting a shared package is possible later but not needed now (question 1).

Generic pieces that today live inside `sim/unit1` (the scenario runner, tutorial runner, advisor framework and grid session logic) are lifted into a model-agnostic `sim/game/` folder in R0. Each plant then supplies only its content: scenarios, tutorial steps, advisor rules and grid profiles.

---

## 2. Physics model

### 2.1 Neutronics: point kinetics plus an axial shape

The RBMK core is large (about 11.8 m across and 7 m tall) and loosely coupled. A single-point model cannot show its most important behaviours:
- the positive scram effect, which is a local reactivity insertion at the bottom of the core;
- axial xenon tilts;
- bottom-peaked power at low power.

Full 3D neutronics would be far beyond "manageable", so the proposal is an **improved quasi-static method**:
- **Amplitude:** the PWR's point kinetics (6 delayed groups, implicit Euler, 5 ms substeps, external source), unchanged.
- **Shape:** one-group 1D axial diffusion over about 20 nodes (35 cm each), solved as an eigenvalue problem every 0.5 s of simulated time. A tridiagonal solve takes microseconds. Each node's cross sections depend on:
  - **rod insertion in that node:** absorber, graphite displacer, water column or empty channel;
  - **void fraction**, **fuel temperature** and **graphite temperature** in that node;
  - **xenon and samarium** in that node.
- **Coupling:** the reactivity seen by point kinetics is the change in the shape eigenvalue, so reactivity and power distribution stay consistent. Node power = amplitude × shape.
- **Radial:** one average channel plus a "hot channel" for limits. The core map on screen is a display of the rod pattern; it is not neutronically modelled (question 4). Radial tilts and the local automatic regulators (LAR) are approximated by their effect on average power.

### 2.2 Reactivity effects and their sizes (1986 design / upgrade)

| Effect | Behaviour | Notes |
|---|---|---|
| Void | Strongly positive: about +4 to +5 β for full voiding in the 1986 core, about +0.7 β after the upgrade | Dominant at low flow and high steam quality. The plant-specific number the game is tuned around |
| Doppler | Negative, ∝ √T fuel | Fast; the main stabilising effect |
| Graphite temperature | Positive and slow (hours) | Graphite runs at about 500–700 °C at power |
| Coolant temperature | Small | Below saturation only |
| Power coefficient | Sum of the above at equilibrium: negative at high power, near zero or positive below about 20–30 % | Emerges from the model and is tested, not set directly |
| Xenon | Per axial node; the xenon pit after a reduction lasts about a day | Restarts and power increases can be impossible without enough ORM |
| Samarium | As in the PWR | |

### 2.3 Control rods

The 211 rods are grouped for play:

| Group | Count (about) | Role |
|---|---|---|
| Manual rods (RR) | about 140, driven in about 8 groups | Bulk power and shape control by the operator |
| Automatic regulators (AR/LAR) | 12 + 12 | Hold reactor power at the setpoint |
| Short absorbers (USP) | 24, inserted from below | Axial shape control (bottom of the core) |
| Emergency rods (AZ) | 24 | Fast insertion. All rods also insert on AZ-5 |

Each rod is modelled axially:
- **1986 design:** an absorber section above a graphite displacer, which hangs above a water column. When a fully withdrawn rod starts to insert, the displacer pushes water out of the bottom of the channel, which adds reactivity at the bottom for the first seconds. That is the positive scram effect, and it emerges from the axial model rather than being scripted.
- **Upgrade:** longer displacers and a faster scram (about 12 s instead of 18–21 s).
- **Speeds:** about 0.4 m/s on AZ-5 for the 1986 design; manual drive is slower.

**ORM (operational reactivity margin):** the reactivity worth of the inserted rods, expressed as an equivalent number of fully inserted rods. It is the RBMK's key safety parameter:
- The operating rules required at least 15 rods in 1986; the upgrade raised this to 30 or more.
- **Display lag:** the real plant computed ORM periodically on its SKALA computer, so the operator saw a value several minutes old. The game reproduces that, with an option to show it live as an aid.

### 2.4 Decay heat, fuel and graphite

- **Decay heat:** the PWR model (8-group Way–Wigner) is reused.
- **Fuel and cladding:** the PWR fuel and cladding nodes, re-parameterised for RBMK assemblies (2 × 18 rods in a 7 m channel).
- **Graphite:** a new lumped heat-capacity node per axial zone, cooled through the channel walls. It is slow, which is what makes the graphite temperature coefficient matter on the timescale of hours.

### 2.5 Circulation circuit (replaces the RCS, pressurizer and steam generators)

The RBMK is a direct cycle: water boils in the fuel channels and the steam goes straight to the turbines.

- **Two halves of the core (loops):** each half has:
  - 4 main circulation pumps (MCPs), normally 3 running and 1 standby;
  - a pressure header and group distribution headers feeding the channels;
  - 2 drum separators;
  - downcomers back to the pump suction.
- **Fuel channels:** one average and one hot channel per half, with axial nodes matching the neutronics. Along the channel, water is heated, starts boiling as subcooled boiling, then boils in bulk. The void fraction uses a drift-flux correlation, and the axial void profile feeds back into each node's reactivity.
- **Channel flow:**
  - set by pump head minus the losses in the channels, risers and downcomers;
  - natural circulation when the pumps are stopped;
  - the flow drops as void rises, so the void–flow feedback is captured.
- **MCP cavitation margin:** a simplified check of subcooling at the pump suction, which depends on feedwater flow and drum pressure. It matters at low power with high flow, a known RBMK hazard.
- **Drum separators:**
  - water and steam inventory, saturated at about 7 MPa;
  - level shrink and swell, reusing the riser-void approach from the PWR steam generator;
  - level is the most demanding variable for the operator.
- **Pressure:** set by the steam balance between the drums and the turbines plus relief. Relief is through the BRU-K (steam dump to the condenser), the BRU-A (dump to atmosphere) and the main safety valves.

### 2.6 Steam and feedwater (adapted from the PWR secondary)

- **Turbines:** two turbine-generators of 500 MWe each, 3000 rpm at 50 Hz. Each reuses the PWR turbine and EHC model: latch, roll, synchronise, load, trip.
- **Steam lines:** steam goes to the turbines through stop valves, with the BRU-K steam dumps as the bypass.
- **Condenser and deaerator:** the deaerator is lumped. Feed comes from main feed pumps plus emergency feed pumps.
- **Feedwater:** 3-element control of drum level (steam flow, feed flow, level), reused from the PWR feedwater controller.
- **Rundown:** when a turbine trips, its coasting generator can keep powering two MCPs for a while. This is the "rundown" scenario, so the electrical bus that feeds each MCP is modelled simply.

### 2.7 Supporting systems (simplified, as in the PWR)

- **ECCS (SAOR):**
  - hydro-accumulators;
  - pumped injection into the group distribution headers;
  - operator-blockable, as it was in 1986.
- **Accident localisation system:** reduced to a containment-pressure indication and a leak destination for faults.
- **Purification and cooldown circuits:** these replace the PWR's RHR for heat-up and cooldown.
- **Not modelled:** cooling of the control and protection system channels, gas circuit of the graphite stack, and on-load refuelling. Refuelling could be shown as a slow burnup and ORM trend, which is question 6.

### 2.8 Instrumentation

- **Power measurement:**
  - **out-of-core:** ionisation chambers (wide range, with a period meter);
  - **in-core:** axial detectors give the measured axial power shape, which the operator watches;
  - **startup range:** source-range counts with a startup source, reusing the PWR's 1/M tools.
- **Hydraulic readings:** drum level, pressure, channel and MCP flows, feedwater flow and temperature, and steam quality.
- **SKALA-style values:** ORM, axial offset and hot-channel margins, updated periodically.

### 2.9 Deliberately left out

The plan leaves out:
- 3D neutronics;
- individual channel flows (1661 channels): there is one average and one hot channel per half;
- graphite oxidation and fire;
- severe accident progression beyond fuel failure: the simulator stops at "core damage". For a very large power excursion it reports fuel fragmentation and channel rupture, then ends the run;
- operator crew procedures.

---

## 3. Control and protection

### 3.1 Operator controls (about 30)

| Area | Controls |
|---|---|
| Reactor power | AR/LAR mode (Off / Auto), power setpoint (MW), manual rod groups (select group, IN / OUT, hold to move), USP group IN / OUT |
| Protection | AZ-5 (scram) button, AZ-5 reset, power-reduction (stepback) reset, ECCS block switch, ORM display: live or SKALA-delayed |
| Circulation | MCP 1–8 start/stop, MCP flow control valves (per half), purification/cooldown on/off |
| Drums and feed | Feedwater level control Manual/Auto, level setpoint, main feed pumps on/off, emergency feed |
| Steam and turbines | Turbine 1 and 2: latch, synchronise, load setpoint, trip. Pressure control mode (turbine regulator or BRU-K), BRU-K mode, BRU-A |
| General | Acknowledge alarms, plus the shared UI functions |

As in the PWR, routine valves and auxiliaries are automatic.

### 3.2 Protection and safety systems

- **AZ-5:** full scram. Every rod drives in. Triggered by:
  - excessive power;
  - short period (less than about 20 s);
  - low or high drum level;
  - high drum pressure;
  - loss of MCPs below a minimum;
  - loss of both turbines (with a power-dependent permissive);
  - high reactor-space pressure;
  - manual.
- **Power-reduction (stepback) signals:** fast partial insertions that bring power down to a fixed level, for example on the loss of one turbine or one MCP. Simplified to two levels.
- **ECCS actuation:** on low drum level combined with high reactor-space pressure, or on a header pressure difference (a pipe break).
- **Interlocks:**
  - the minimum ORM is an alarm and an advisor warning, not an automatic trip (as it was in 1986);
  - in the upgrade design, the minimum ORM can optionally trip the reactor.
- **Blockable trips:** the 1986 design let the operator block some trips, for example on the loss of both turbines during the test. The game models these blocks as switches on the Protection screen and records them in the debrief.

### 3.3 Alarms

About 40 annunciator windows, reusing the PWR annunciator logic and sounds. Groups:
- reactor (power, period, ORM, axial offset, AR saturation);
- circulation (MCP trip, low flow, cavitation margin, drum level, drum pressure);
- steam and turbines;
- feedwater;
- safety systems.

---

## 4. Game layer (reused framework, new content)

- **Sandbox, scenarios, faults, grid mode, tutorials and advisor:** the PWR runners are reused. Only the content is new.
- **Scenarios (draft list):**
  1. Startup to minimum controllable power (1/M approach, period control, ORM).
  2. Power ascension to 50 % with one turbine on line.
  3. Load following and the xenon pit: reduce to 50 % overnight and return.
  4. Restart in a xenon pit: possible or not, depending on ORM.
  5. MCP trip and standby pump start.
  6. Turbine trip with power reduction.
  7. Loss of feedwater and drum level control.
  8. BRU-K failure and pressure control.
  9. Axial xenon tilt correction with the USP rods.
  10. **Historical: April 1986 turbine rundown test.** The 1986 core, starting from the documented pre-test state: low power, a deep xenon pit, low ORM, extra MCPs running and some protection blocked.
     - **Following the 1986 procedure** reproduces the excursion: the void feedback rises, then pressing AZ-5 makes it worse through the positive scram effect.
     - **Learning goal:** the debrief explains what happened and which decisions led to it.
     - **Safe path:** the scenario can be passed by refusing to run the test and shutting down safely.
     - **Optional:** see question 5.
- **Grid mode:**
  - 50 Hz, two units of 500 MWe each, with the same scoring idea as the PWR;
  - a higher multiplier for running the AR in manual or the drums in manual level control;
  - penalties for violating the ORM.
- **Tutorials:** the same four arcs, rewritten for the RBMK:
  1. Heat-up and circulation.
  2. Approach to criticality and minimum controllable power.
  3. Raising power and putting a turbine on line.
  4. Shutting down.

  A fifth tutorial covers ORM and xenon.
- **Advisor rules:** RBMK-specific hints:
  - low ORM;
  - running at low power with a positive power coefficient;
  - MCP cavitation margin;
  - drum level;
  - axial offset;
  - AR at the end of its travel;
  - the xenon pit.

---

## 5. User interface

The same shell is used: header, tabs, sidebar with the advisor, alarms and event log, the Plant menu, keyboard shortcuts, multi-window and sounds. The screens are new:

| Screen | Content |
|---|---|
| Overview (`1`) | Mimic: core and channels, 4 drum separators, 8 MCPs, both turbines and generators, condenser, deaerator, feed pumps, BRU-K/BRU-A |
| Reactor (`2`) | Power (wide-range and in-core), period, ORM (with its SKALA age), rod groups, AR/LAR status, **axial power shape** chart (new widget), reactivity breakdown, xenon per zone |
| Core map (`3`) | **New widget.** A cartogram of the 211 rod positions in their channel lattice, colour-coded by group. In the retro theme it is drawn as the famous circular-dial rod position panel |
| Circulation (`4`) | MCPs (per half), flows, headers, channel steam quality and void, drum levels and pressures, cavitation margin |
| Turbines & feed (`5`) | Two turbine-generators, steam and BRU valves, feedwater and deaerator |
| Protection (`6`) | AZ-5 and stepback status, first-out, blockable trips, ECCS |
| Trends (`7`), Learn & scenarios (`8`), Grid (`9`), Debug (`0`) | As in the PWR |

**Retro theme:** in the style of a 1970s–80s Soviet control desk:
- the existing analog widgets in grey-green, with labels in Russian abbreviations plus English (question 3);
- the 211-dial rod panel;
- AZ-5 as a guarded red button;
- recorder strip charts for power and drum level.

---

## 6. Testing strategy

Vitest, as in the PWR, plus RBMK-specific tests:
- **Kinetics and the axial shape:**
  - the shape converges;
  - the reactivity from a uniform perturbation matches point kinetics;
  - rod worth curves.
- **Void coefficient:** the reactivity from voiding the core matches the target for each design variant.
- **Power coefficient:** negative at 100 %, near zero or positive at low power (1986 core).
- **Positive scram effect:**
  - 1986 core: inserting fully withdrawn rods from the top gives a transient positive reactivity at the bottom of the core;
  - upgrade: none.
- **Xenon:** depth and timing of the xenon pit after a reduction from 100 % to 50 %; an axial oscillation develops without USP control.
- **Thermal-hydraulics:**
  - channel void profile;
  - natural circulation;
  - drum level shrink and swell on a turbine trip;
  - MCP coastdown.
- **Protection:** every trip and stepback, ECCS actuation, and the blocks.
- **Steady states:** every initial condition holds steady for 1 h, as in the PWR.
- **Scenarios and tutorials:** each one is completed by a scripted bot. The 1986 test scenario reproduces the qualitative sequence:
  - power falls into the xenon pit;
  - the operators withdraw rods to recover power;
  - the void feedback rises as the pumps coast down;
  - AZ-5 inserts positive reactivity first.
- **UI layout tests:** reused.

---

## 7. Milestones

| # | Milestone | Deliverable |
|---|---|---|
| R0 | Fork and generalise | PWR code copied in; PWR plant removed; scenario, tutorial, advisor and grid runners lifted into `sim/game/`; RBMK skeleton model with a debug screen; CI and Pages deploy |
| R1 | Neutronics | Point kinetics plus the axial shape model, rods (with displacers), Doppler and graphite feedback, xenon per node, decay heat; tests |
| R2 | Circulation | Fuel channels with boiling and void, MCPs, headers, drum separators, natural circulation; void feedback coupled to the neutronics; tests |
| R3 | Steam and feed | Two turbines, BRU-K/BRU-A, condenser, deaerator, feed pumps, drum level control; full-power steady state; tests |
| R4 | Control and protection | AR/LAR power regulator, pressure control, AZ-5 and stepbacks, ECCS, interlocks and blocks, ORM with SKALA lag, alarms; tests |
| R5 | Screens | All screens in the modern theme; axial shape and core map widgets |
| R6 | Retro desk | Retro versions of the new widgets: 211-dial rod panel, Soviet desk styling |
| R7 | Scenarios and faults | Scenario list (section 4) including the 1986 test, fault library, save/load |
| R8 | Grid and tutorials | Grid profiles at 50 Hz, five tutorials, advisor rules |
| R9 | Balance and polish | Tuning both design variants, performance, documentation and operator guide |

Each milestone ends with something runnable, as with the PWR.

---

## 8. Key numbers (initial targets, to be refined)

| Parameter | Target |
|---|---|
| Thermal power | 3200 MWt |
| Electrical | 2 × 500 MWe, 3000 rpm, 50 Hz |
| Fuel channels | 1661, 7 m active height |
| Fuel | UO₂, 2.0 % (1986) or 2.4–2.8 % with erbium (upgrade), about 190 t U |
| Drum separator pressure | about 6.9 MPa (saturation about 284 °C) |
| Channel inlet temperature | about 270 °C |
| Mean outlet steam quality | about 14 % |
| Coolant flow | about 37 000–48 000 t/h (about 10 000–13 000 kg/s) |
| Steam flow | about 5 600 t/h (about 1 560 kg/s) |
| MCPs | 8 (6 running, 2 standby) |
| Drum separators | 4 |
| Control rods | 211 |
| Full scram time | about 18–21 s (1986), about 12 s (upgrade) |
| ORM limit | 15 rods (1986 rules), 30 or more after the upgrade |
| Graphite temperature at power | about 500–700 °C |

---

## 9. Open questions for you

1. **Repository approach:** copy the PWR code into this repository and evolve it separately (recommended, and simplest), or extract a shared framework package used by both?
2. **Design variant:** offer both the 1986 core and the post-upgrade core (recommended, because comparing them is the educational point), or only one?
3. **Retro desk labelling:** English only, or Russian abbreviations (АЗ-5, ОЗР, ГЦН, БС) with English underneath?
4. **Radial detail:** axial-only neutronics with a cosmetic core map (recommended for v1), or a coarse radial model as well (for example 4 quadrants, for LAR and radial tilts) at extra cost and complexity?
5. **1986 test scenario:** include the historical rundown-test scenario with an explanatory debrief, or leave it out?
6. **Refuelling:** ignore it (fixed core, as in the PWR), or show slow burnup with on-load refuelling as a background ORM and economics factor in grid mode?
7. **Plant name:** "Unit 1" again, or something else to tell the two simulators apart?
