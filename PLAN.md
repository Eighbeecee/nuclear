# Control room simulators: plan

Unit 1 (PWR) and Unit 2 (RBMK) were built separately and are now one app. Their own plans, with every milestone and design decision up to the merge, are in [docs/pwr-plan.md](docs/pwr-plan.md) (M0–M13) and [docs/rbmk-plan.md](docs/rbmk-plan.md) (R0–R12). This plan covers the combined app.

**Progress:** C0–C5 are complete (what each has done is under its milestone below). C6, a fusion plant, is under way: stages 1–4 are done.

## Milestones: one combined simulator, crew features, a course, and a fusion plant (C0–C6)

| # | Milestone | Outcome |
|---|---|---|
| C0 | One repository, one site | Both plants in one app, with an opening screen to choose the RBMK or the PWR |
| C1 | Alarm-flood handling | First-out indication, priorities, grouping of consequential alarms, expected-alarm suppression, shelving, an alarm list |
| C2 | Procedures | Checklists and flowcharts with live condition checks and shared placekeeping; a critical safety function status tree for the PWR |
| C3 | Instructor mode | Hidden malfunctions and instrument failures, triggers, backtrack, lesson plans, grading and a debrief timeline |
| C4 | Grid dispatcher | A grid control centre that balances frequency across both units and other generators, as a crew role |
| C5 | Reactor school | A course on how reactors work, taught through what the two plants share and where they differ, ending at the controls |
| C6 | Unit 3: a fusion plant | A futuristic burning-plasma tokamak with a screen-based control room, on the same framework as Units 1 and 2 |

C0 comes first: C1–C3 would otherwise be built twice, and C4 needs both plants in one app.

### C0: one repository, one site

**Where things stand.** The engines, the session layer and the shared physics (kinetics, decay heat, poisons) are already identical, or nearly. The RBMK copy is the more general of the two: its game layer (scenarios, faults, tutorials, advisor, grid mode) is plant-agnostic in `sim/game/`, and its UI shell reads plant settings from `ui/layout/plant.ts`. The PWR keeps these inside `sim/unit1/` and hard-codes its shell. The widget sets have drifted the most (about 170 changed lines in the modern widgets, 290 in the retro widgets, 130 in the retro CSS), mostly RBMK additions such as the lamp-tile rod panel.

**Which repository survives.** Keep `nuclear-pwr`: it has the Pages site, the history and the pull requests. Rename it to something plant-neutral (for example `nuclear`). GitHub redirects the old name. Bring the RBMK history in with a subtree merge, so `git log` and blame keep working for both plants. Then archive `nuclear-rbmk`, and replace its Pages site with a redirect to the combined site with `?plant=rbmk`, so old links and bookmarks still work. Merge the open pull requests in both repositories first.

**Layout.**

```
src/engine/              shared runtime and sessions (already identical)
src/sim/shared/          kinetics, decay heat, poisons, fuel, water tables
src/sim/game/            plant-agnostic game layer (the RBMK's, with the PWR moved onto it)
src/plants/pwr/sim/      the PWR model (today's unit1, primary, secondary, core, control)
src/plants/pwr/ui/       PWR screens, mimic, axial widget, plant settings, session areas
src/plants/rbmk/sim/     the RBMK model
src/plants/rbmk/ui/      RBMK screens, rod panel and desk, plant settings, session areas
src/ui/shell/            one app shell and one widget set for both themes
src/ui/home/             the opening screen
src/ui/session/          crew panel and join screen
```

**Steps.**
1. **Bring both into one tree and keep both test suites green** before changing any code (two `src/` trees side by side for one commit).
2. **Shared code first.**
   - Take the RBMK's general shell and game layer.
   - Move the PWR's scenarios, tutorials, advisor and grid mode onto `sim/game/`.
   - Give the PWR a `plant.ts` settings file like the RBMK's.
   - Merge the widget sets into one registry, keeping every widget kind from both.
   - Merge the water tables: the PWR's pressure-dependent table is the superset.
3. **Starting states belong to each plant.** Today `InitialCondition` is one global list with different names per plant (`hot-zero-power` against `low-power`). Each model should declare its own starting states and labels in its metadata.
4. **One worker that loads a plant on demand.** The worker gets the plant id when it starts and imports only that plant, so the opening screen loads neither model. The shared-worker name includes the plant, so a PWR window and an RBMK window never share a simulation.
5. **Keep people's data.**
   - Storage keys stay as they are (`unit1.*` for the PWR, `unit2.*` for the RBMK), so saved games, quick saves and settings survive the move.
   - The save format becomes plant-neutral. Old saves still load.
   - Loading a save from the other plant offers to switch to it rather than failing.
6. **Sessions across plants.**
   - Room codes use one shared namespace, and the host's welcome says which plant it is.
   - The join screen becomes plant-neutral: it loads that plant's interface after the host lets the person in.
   - Control areas and open controls come from the plant.
7. **The opening screen.**
   - Two large cards in the retro panel style, one per unit, each with a live miniature mimic, a short description and the key facts.
   - **Continue**, with the last plant and the time of its quick save.
   - **Join a session**, with the room-code field right there.
   - The theme choice, and links to both operator guides.
   - `?plant=pwr` or `?plant=rbmk` skips it, and so do join links.
   - **Plant ▾ → Switch plant** returns to it, after a confirmation, because the running plant stops.
8. **CSS:** plant-specific styles are scoped under `.plant-pwr` and `.plant-rbmk`, so the two retro boards cannot clash.
9. **Docs:**
   - One README, with a section per plant.
   - The two operator guides, kept as `docs/pwr-operator-guide.md` and `docs/rbmk-operator-guide.md`.
   - One PLAN with both histories (M0–M13 and R0–R12) and then this C series.
10. **Tests and CI:**
    - Tests in `tests/shared`, `tests/pwr` and `tests/rbmk`.
    - CI runs the plants in parallel jobs; the RBMK suite alone takes about four minutes.
    - The two-browser session check runs for both plants.
    - A layout test checks that every screen of each plant only references its own tags.
11. **Bundle check:** each plant loads as its own chunk, and the opening screen stays small.

**Risks.** The widget merge is the largest job, and the retro board is the most likely place for regressions. Screenshot both themes of every screen of both plants before and after, and compare them.

**What C0 did.**
- The RBMK repository's history was merged in (subtree merge); both plants' files moved into the layout above, with every relative import rewritten. `git log` on the RBMK side of the import commit shows the RBMK's own history.
- One shell for both plants: a plant definition (`src/plants/*/ui/def.ts`) supplies the header settings, screens, crew areas, storage prefix and the renderers for the plant's own widgets (Unit 1: rod banks, reactivity balance, permissives, trip breakers, mimic, axial shape, 1/M plot; Unit 2: rod panel, rod dials, zone map, selected rods, mimic, axial shape). The shared widget sets are the RBMK's (the more general), so both plants gained its improvements (selector key banks, decade labelling).
- Each plant declares its starting states; the worker loads only the chosen plant (`src/plants/models.ts`), and each plant's interface is its own chunk.
- Storage keys are unchanged (`unit1.*`, `unit2.*`), so saves and settings survived. A save from the other plant offers to switch and loads there.
- Shared sessions work across plants: one session id and one room namespace; the joiner learns the plant from the host and takes on its control areas. Crew settings moved to one key (the old ones are still read).
- The opening screen, **Switch plant**, combined docs and tests (`tests/shared`, `tests/pwr`, `tests/rbmk`), and the two-browser session check for both plants.
- Screenshots of every screen of both plants in both themes match the separate apps, pixel for pixel apart from the clock.

**Left for later (not needed for C1–C4 to start):**
- *Unit 1 onto the shared game layer.* Unit 1 still runs its own scenarios, tutorials, advisor and grid mode (`src/plants/pwr/sim/unit1/`); Unit 2 uses `src/sim/game/`. The UI is shared already (Unit 1's grid state is published in the shared format). Moving Unit 1 over lets C3's malfunctions and triggers be written once; do it at the start of C3.
- *Kinetics, decay heat and poisons, shared properly.* The two plants' copies were identical code reading different constants (delayed-neutron fraction 0.0065 against 0.0048, generation time 2e-5 s against 8e-4 s), so each plant keeps its own copy for now. Parameterising them (constants passed in, as the kinetics already allows) would leave one copy.
- *CI in parallel jobs*, one per plant, once the suite's run time matters (about 5 minutes together).

### C1: alarm-flood handling

A trip raises dozens of alarms at once. The first one tells you why; the rest are consequences.

- **First-out.** Each first-out group (reactor trip, turbine trip, and for the RBMK, AZ-5) marks the alarm that came in first with a distinct fast flash and a "1st" tag, until reset. This is the most useful single change.
- **Priorities.** Every alarm gets a priority from 1 to 3, with its own colour and tone. The annunciator tiles keep their layout and show the priority as a band.
- **Consequential grouping.** After a trip, alarms that are an expected result of it (for example "turbine tripped" and "generator off line" after a reactor trip) fold under the cause: "Reactor trip + 14 consequential". They can be expanded.
- **Expected-alarm suppression by plant mode.** Alarms that are normal in the current mode are shown dimmed as *expected* rather than alarming. Examples are low loop flow at cold shutdown with the pumps off, or the generator off line during heat-up. A suppressed alarm comes back the moment the mode no longer explains it.
- **Shelving.** An operator can shelve a nuisance alarm for a set time. A shelved alarm reappears when the time runs out, and the alarm list keeps a "shelved" count. In a crew session, only the supervisor can shelve.
- **Alarm list.** A chronological list alongside the tiles, with times to the tenth of a second, priority, state (new, acknowledged, cleared), who acknowledged it in a crew session, and filters by priority and area. A *sequence of events* view shows the first 30 seconds after a trip.
- **Sound.** One tone per priority. In a flood (more than ten alarms in ten seconds) single chimes give way to one flood tone, so the room does not become noise.
- **Crew sessions.** Each operator acknowledges the alarms in their own area; anyone can acknowledge all of them.
- **Measures.** The alarm rate (alarms per 10 minutes) and the peak flood size go into the grid score and the debrief. The industry guideline (EEMUA 191) is about one alarm per 10 minutes in normal operation.
- **Tests:**
  - The first-out alarm is the true first cause in each trip scenario.
  - Suppression never hides an alarm whose condition the mode does not explain. For example, low flow with a pump that tripped rather than one stopped by the operator.
  - Shelving expires.

**What C1 built.**
- `control/annunciator.ts` (shared by both plants):
  - two new window states, *expected* and *shelved*;
  - priorities;
  - first-out groups, which look back 30 minutes (a slow leak's first alarm can come in minutes before the trip), and can require a member to come in strictly before the trigger (a reactor trip is the turbine's first out only if it tripped first);
  - consequences, filed under the first cause that explains them, never under a cause that is itself a consequence, and never under the trigger a window set off;
  - a recent-event list in the state (saved with the game);
  - flood and rate statistics;
  - the `alarm.shelve` and `alarm.unshelve` commands;
  - the alarm tags.

  Saves from before C1 load: the new fields are filled in.
- Each plant's `alarms.ts` holds its priorities, first-out groups, consequences and the rules for expected alarms. Each rule checks the operator's own control, so a failure is never hidden. Unit 2 gained two windows its root causes needed: *Offsite power lost* and *Main circulation pump tripped*. Its *Main feed pumps off at power* window now alarms even when emergency feed has started.
- Interface: the tiles, the list's three views, shelving from a tile, who acknowledged (matched from the named entries in the event log), sounds by priority and the flood tone, and statistics in the grid report and scenario results.
- Tests:
  - the annunciator logic;
  - first-out on real trips of both plants: Unit 1 lost feedwater, offsite power, turbine trip, pump trip and small LOCA; Unit 2 offsite power, lost feed and spurious AZ-5;
  - expected alarms never hiding a failure;
  - shelving through commands;
  - steady plants raising no alarms;
  - the sound cues.
- Changed from the plan: anyone acknowledges all alarms (one Acknowledge, as before) rather than each operator their own area's. The alarm groups and the crew's control areas do not map one to one, and a shared acknowledge is how most control rooms work.

### C2: procedures as checklists and flowcharts

- **Procedures are data**, as tutorials are, with a schema test that checks:
  - every tag a procedure reads exists;
  - every branch leads somewhere;
  - no step is unreachable.
- **Kinds of step:**
  - *Action*: do something, with an expected response.
  - *Check*: verify a condition, with a *response not obtained* branch, as in the two-column layout of real emergency procedures.
  - *Decision*: if or else.
  - *Continuous action*: a condition watched for the whole procedure, for example "if subcooling falls below 15 K, stop the reactor coolant pumps".
  - *Transition*: go to another procedure.
- **Live checks, manual placekeeping.** Each condition shows a live tick or cross from the plant tags, but the crew marks steps done; procedures never advance themselves (unlike tutorials). This is the difference between a procedure and a tutorial.
- **Two views of the same data.**
  - A checklist, in the two-column layout.
  - A flowchart drawn as SVG, with the current step lit and the path taken so far traced.
  - Both themes: on the retro panel it looks like a laminated procedure card on a clipboard.
- **PWR critical safety function status tree:** subcriticality, core cooling, heat sink, integrity, containment and inventory, each green, yellow, orange or red from live tags. Each colour beyond green points to its recovery procedure. This makes a good panel in its own right.
- **Library.**
  - PWR normal procedures, from the operator guide: heat-up, approach to criticality, power ascension, shutdown.
  - PWR abnormal procedures: dropped rod, reactor coolant pump trip, steam generator level, loss of feed.
  - PWR emergency procedures, for the events the model covers: reactor trip or safety injection, trip recovery, loss of secondary heat sink.
  - RBMK: start-up, the response to AZ-5, main circulation pump trip, low ORM, drum level. Also **the April 1986 test programme**, set out as a procedure, so that the 1986 scenario's debrief can compare the steps with what was actually done.
  - The texts are written for this simulator, in the style of real procedures, not copied from any.
- **Crew sessions.** Placekeeping lives in the simulation, so everyone sees the same marked steps. The supervisor reads; operators act. Marking a step is logged with a name.
- **Ties to the rest.**
  - Advisor hints link to the relevant procedure.
  - Scenarios can ask for the right procedure to be entered.
  - The debrief shows the steps marked against the plant's history.

**What C2 built.**
- `sim/procedures/`:
  - procedures as data, with six kinds of step and continuous actions;
  - conditions on tags (and/or/not), evaluated in the interface;
  - placekeeping in the simulation state, through the `proc.*` commands (saved with the game, shared by a crew);
  - a validator: real tags, controls and screens, every branch leads somewhere, no unreachable step, every procedure ends. It caught two mis-ordered branches while the libraries were written.
- Libraries:
  - Unit 1 (10): E-0, ES-0.1, FR-S.1, FR-C.1, FR-H.1, FR-P.1, FR-I.1, AOP-RCP, AOP-ROD, NOP-2.
  - Unit 2 (6): EOP-AZ5, AOP-MCP, AOP-ORM, AOP-DRUM, NOP-1, TEST-1986.
- Unit 1's critical safety function status (`CSF.*` tags) and its board.
- The Procedures screen in both themes: the checklist, the flowchart, and the record of marks. The retro theme shows a laminated card on a clipboard.
- Advisor hints link to their procedure.
- In a crew session any operator may mark steps (`openCommands`), and the hub names who did.

**C2, completed:**
- More library:
  - Unit 1 (now 16 procedures): NOP-1 heat-up, NOP-3 power ascension, NOP-4 shutdown, AOP-FW loss of main feed, AOP-SGL steam generator level, AOP-SGTR tube leak.
  - Unit 2 (now 8): NOP-2 power ascension and NOP-3 shutdown.
- Each mark records the step's live condition at that moment; a mark the plant contradicted ("as expected" while the condition was false, or the reverse) is flagged in the checklist and the record.
- Scenarios with a procedure for the fault now ask for it to be entered:
  - Unit 1: RCP trip, loss of feed, tube rupture, small LOCA, loss of offsite power.
  - Unit 2: circulation pump trip, drum level channel.
- A scenario's result lists the procedures entered and any marks against the plant. For 1986, the TEST-1986 programme's live checks are the comparison: marking its conditions "as expected" that night is flagged.

### C3: instructor mode

How real simulator training works: an instructor runs the scenario, and the crew does not know what has been done to the plant.

- **The instructor role.**
  - In a crew session, the host can take the instructor role. The supervisor role then passes to a crew member.
  - The instructor gets a private **instructor station** screen.
  - The crew never sees it.
- **What must stay hidden.**
  - Fault and scenario tags.
  - Instructor events in the event log.
  - The debug screen.
  - All of these are stripped from what joiners receive (the session layer already filters per person, so this extends it).
  - A test checks that no joiner frame contains an instructor-only tag.
- **Malfunctions.**
  - The existing faults.
  - **Instrument failures**: a reading failing high, low or as-is, drifting, or noisy, so a gauge can lie while the plant is fine. This needs a small layer between the model's true values and the indicated tags.
  - Each malfunction can have a severity, a ramp time, and a trigger: at a time, when a tag crosses a value (such as "when power exceeds 50 %"), or when the instructor presses it.
  - A malfunction can be removed again.
- **Freeze, snapshots and backtrack.**
  - The plant can be frozen.
  - A snapshot is taken automatically every five minutes, keeping the last twelve.
  - The instructor can go back to any snapshot and replay from there: "let's try that again from before the leak".
- **Lesson plans:**
  - a sequence of malfunctions;
  - the expected crew actions, with *critical tasks* and time limits (for example "stop the reactor coolant pumps within 5 minutes of losing subcooling");
  - notes for the instructor.
- **Grading:**
  - time to diagnose;
  - critical tasks met or missed;
  - procedure use (C2);
  - alarm handling (C1).
- **Debrief timeline.**
  - What the instructor inserted, what the plant did, what each person did, and which procedure steps were marked, on one time axis.
  - It can be exported as a file.
- **Remote functions.** The instructor plays the field operators: the crew asks in the chat for a local action (open a drain, rack out a breaker), and the instructor performs it with a realistic delay.
- **Solo practice.** A *hidden fault* mode where the simulator plays instructor: a random malfunction at a random time, then a graded debrief. It builds on the random faults in grid mode.

**What C3 built first.**
- *Decision:* the instructor layer is written once, as a wrapper over any plant model (`sim/instructor/`), rather than moving Unit 1 onto `sim/game` first. Both plants get it through the plant loader.
- Malfunctions:
  - a plant fault, or an instrument failure (high, low, as is, drift, noise), with severity, ramp, an optional delay and an instructor's note;
  - triggers: now, at a time, when a condition on the tags holds (checked once a simulated second), or by hand;
  - cancel or remove; removing a one-shot fault does not repeat it.
- Instrument failures sit between the model's true values and the indicated tags. Screens, trends, the header and the procedures' live checks show the failed value; the plant's protection and alarms keep the true one. The station shows both.
- The malfunctions are part of the plant state, so saves, snapshots and backtracking carry them.
- `instr.*` commands, silent in the hub's attribution; every instructor message is marked private.
- The host keeps automatic snapshots (every five simulated minutes, the last twelve, plus any taken by hand) and goes back to one on request, keeping the freeze state.
- The instructor station screen (Instructor, key `I`): malfunctions with live reading and truth, new malfunction form, time (freeze, snapshots, go back), and the instructor's log with notes. It is supervisor-only: hidden from joiners.
- Crew sessions in instructor mode:
  - the host is the instructor;
  - a joiner can be the crew's *shift supervisor* (an operator who may also shelve alarms);
  - joiner frames lose the `FAULT.*`, `INSTR.*` and `SCN.STATE` tags, private messages and the snapshot list;
  - history requests for those tags are filtered;
  - saving, snapshots and backtracking are refused to the crew.

  A test checks that no crew frame carries an instructor-only tag or message.

**C3, completed:**
- Lesson plans as data (`src/plants/*/instructor.ts`):
  - starting state, crew briefing, instructor notes, malfunctions;
  - critical tasks: start on a condition or when a named malfunction takes effect; met on a `done` condition, missed on `fail` or at the time limit; tasks the plant cannot check are marked by the instructor;
  - the diagnosis procedures.

  Two lessons per unit:
  - Unit 1: small LOCA; RCP trip with a frozen pressure gauge.
  - Unit 2: loss of main feed; failed drum level channel.

  A test checks every lesson names real faults, tags, controls and procedures. Tests also play a good crew through a lesson on each unit.
- Grading (`sim/instructor/grade.ts`): critical tasks, time to diagnose, procedure use with contradicted marks (C2), and how long priority 1 alarms were left flashing (C1, measured once a simulated second).
- The debrief timeline:
  - the engine's new `observe` hook tells the model of every plant message and every person's action, named or not; the hub passes actions from unnamed (solo) windows to it too, without logging them;
  - the instructor layer keeps the timeline in the plant state;
  - the station merges it with the procedure record, filters it, and exports text or JSON (the full record comes from a save of the plant).
- The field operators:
  - `field.request` from any operator;
  - each plant has a list of local actions (`instr.remote`), mostly clearing a fault, one setting a control; each runs after a realistic delay and is reported to the crew;
  - free-text replies.
- Solo hidden-fault practice:
  - a seeded random fault, or a failure of one of the plant's practice indications, at a random time in a chosen window;
  - the practice malfunction is hidden: left out of the station's summary, with no messages, and the fault list hidden;
  - a diagnosis or giving up ends it with a grade;
  - each plant maps its faults to the procedures expected for them.

**Not done:** alarms acting on failed instruments (a lying gauge raising its own alarm), which would need each plant's alarm logic to read indicated values. More lesson plans can be added as data.

### C4: grid dispatcher

A third kind of panel: the grid control centre that both units feed.

- **Grid model:**
  - one control area, whose frequency follows the swing equation (system inertia and load damping);
  - a daily load profile with noise and events (a large load lost, a cold snap);
  - other generators: fast but expensive gas turbines, hydro with a water budget, slow coal, and wind and solar with their own forecasts and errors;
  - a tie-line to a neighbouring area with a scheduled flow;
  - the area control error, and automatic generation control;
  - under-frequency load shedding in stages.
- **The units are real generators on it.**
  - The PWR and the RBMK run their full models: their generator output feeds the grid, and grid frequency feeds back to their turbine governors (droop).
  - A unit trip is the real plant tripping, and the dispatcher sees the frequency fall.
  - Dispatch instructions reach a unit's crew as orders they must acknowledge ("Unit 2: 700 MWe by 14:30").
- **Frequency.** The PWR was built as a 60 Hz unit (1800 rpm) and the RBMK as a 50 Hz unit (3000 rpm). On a shared grid, turbines and grid work in per-unit, the grid's nominal frequency is set per scenario, and each unit's speed scales to it. *Decision needed:* show each unit's own rpm, or simply call them "rated speed".
- **Running both plants at once.** A dispatcher session runs the grid and both units in one worker: every model steps at its own time step, and the grid couples them every step. Both models together cost roughly 0.5 ms of computing per 0.05 s plant step, so speed is limited to about 20× in these sessions. Solo dispatchers can let simple automatic crews run the units, or switch between the three desks.
- **Dispatcher interface:**
  - a large frequency meter and a frequency strip chart;
  - the area control error;
  - the units, with output, limits, ramp rate, cost and status;
  - the reserve margin;
  - the load forecast;
  - a one-line diagram of the grid;
  - instructions to units.
  - In the retro theme, a wall-sized mimic board with lit lines and breakers, and pen recorders.
- **Game:**
  - Keep frequency within ±0.2 Hz.
  - Hold reserve.
  - Avoid shedding load.
  - Do it at the lowest cost.
  - Scenarios include a morning ramp, a unit trip at peak, a wind collapse, an islanded area, and a black start from hydro.
  - Units are scored on following instructions; the dispatcher on frequency, cost and energy not served.
- **Crew role.** *Dispatcher* becomes a control area in sessions, alongside the existing areas of each unit.

**What C4 built.**
- `sim/grid/`:
  - the area model: swing equation on the rotating energy on line, load damping, governors with droop and lag, ramp limits, no-load losses;
  - a tie-line by phase angle with the neighbour's frequency response, tripping on overload;
  - ACE and two-second AGC (PI) on chosen generators; three-stage UFLS; collapse below 94 %;
  - a weekday load profile with a random walk; wind and solar forecasts with their errors; hydro's water budget;
  - orders with acknowledgement and tolerance;
  - scoring against a merit-order benchmark.

  The fleet: 2 × 600 MW coal, 800 MW hydro (black start), 4 × 160 MW gas, 700 MW wind, 450 MW solar.
- Turbine coupling in both plants:
  - grid frequency per unit (`freqPu`) sets the speed when synchronised;
  - 5 % droop on the load reference, within ±10 %;
  - synchronising against the grid's speed, and refused on a dead grid;
  - the breaker opens on loss of grid voltage, and the turbine trips below 95 % frequency.

  Unit 2 in turbine-pressure mode gives no droop response, as its pressure regulator sets the valves.
- `plants/grid/sim/system.ts`:
  - both units (each with its instructor layer) and the grid in one model;
  - prefixed tags, controls and commands; units' messages tagged by source;
  - automatic crews; scenario events injecting plant faults.

  The engine got a per-model starting state and a time-scale cap (20×).
- Desk views in the client (`ClientOptions.view`): a unit desk shows that plant's own interface, rewriting ids both ways and keeping only that unit's messages. Crew policy runs on the whole system's ids, so the dispatcher and each unit's existing areas work unchanged.
- The dispatcher's interface: frequency meter, generation table, one-line diagram (a wall mimic in retro), forecast, area controls, orders and scenarios. Unit desks have a grid-frequency chip and an order chip with *Acknowledge*. The Plant menu moves a window between desks or opens one in a new window.
- Five scenarios: morning ramp, unit trip at the peak (60 Hz), wind collapse, island, black start from hydro.
- Tests: the grid alone (balance, trip and AGC recovery, island and UFLS, collapse and black start, tie overload, orders, morning ramp, determinism), the system with both plants, every scenario, desk views, and a joiner at a unit desk.
- **Retro layout:** four panel columns on wide screens, slightly smaller dials and tighter spacing. Scrolling is cut by a quarter to a half (for example Unit 2's circulation screen from 3500 to 2000 px), and the protection and trend screens now fit on one screen.

**After C4:**
- A tutorial for the dispatcher, using the shared tutorial engine and panel, with a playthrough test on the real system.
- AGC now shares its correction by each generator's room in the direction needed. Before, a machine at its limit held back the others.
- The grid scenarios screen got result and progress cards in both themes.
- Unit 2's core is chosen with the unit on the start menu (the 1986 or upgraded design, `?plant=rbmk&core=…`, applied with `core.design`). The choice persists across restarts, and saves keep their own.

**Not done:** separate rpm and frequency readouts per unit beyond the per-unit scaling; an islanded unit house-load mode; scoring a unit's crew beyond order compliance.

### C5: Reactor school

A fourth entry on the opening screen, **Reactor school**, for someone who has never seen a reactor. It teaches the theory a reactor operator needs, using the two plants as two answers to the same questions. By the end the learner can take a plant from shutdown to power with understanding, not by following steps.

**Approach.**
- **One question per chapter, two answers.** A water-moderated pressurised reactor and a graphite-moderated boiling one obey the same physics. Each chapter asks one question (how does the chain reaction stay steady? what happens when the water boils?) and shows how each plant answers it. A chapter ends with a two-column comparison.
- **Small benches, not the full plants.** Each idea gets a purpose-built *bench*: a few-variable simulation with one or two controls and a live chart, small enough that cause and effect are obvious.
  - Examples: a neutron population with a k slider; a fuel channel with a flow slider; xenon after a trip.
  - The benches reuse the plants' physics code (point kinetics, the feedback models, xenon and iodine, decay heat, the IAPWS-97 water tables), so what the school teaches is what the plants do.
- **Then the real plant.** Each chapter ends with a *bridge*: a short task on Unit 1 or Unit 2, opened at the right screen with the relevant instruments highlighted ("show me"). It is checked live, like the existing tutorials, often reusing their steps.
- **Learn by doing, then check.** Each chapter has three to six short cards (text and an SVG diagram), one or two benches, and a check of two to five questions. Some questions are answered on a bench: "make the period 60 s".
- **Optional depth.** The formulas (period, reactivity, decay heat) sit behind a "deeper" toggle, so the course works without the mathematics and rewards it.

**Chapters.**

1. **Fission and the chain reaction.**
   - Neutrons and fission; the energy per fission and where it goes.
   - The multiplication factor k; critical, subcritical, supercritical; reactivity and its units (pcm, dollars).
   - Bench: a population of neutrons, generation by generation, with a k slider.
   - Bridge: the source-range count rate on either unit at shutdown.
2. **Slowing neutrons down: moderation.**
   - Why slow neutrons; water and graphite as moderators; the moderator-to-fuel ratio.
   - Under- and over-moderated lattices.
   - This is the root of the void coefficient, and the chapter's main idea:
     - The PWR's water is both coolant and moderator: losing it removes moderation.
     - The RBMK's graphite stays when the water boils: losing water mostly removes an absorber.
   - Bench: k against moderator density for both lattices, with a "boil the coolant" button.
3. **Delayed neutrons and the reactor period.**
   - Prompt and delayed neutrons; β (0.0065 in Unit 1's fuel, 0.0048 in Unit 2's in these models).
   - Why a reactor is controllable at all; period and startup rate; prompt critical, a dollar of reactivity.
   - Bench: point kinetics with a rod step, the period readout and an inverse-count-rate plot.
   - Bridge: the approach to criticality on Unit 1 (1/M plot) and on Unit 2.
4. **Control: rods, boron and margins.**
   - Absorbers; rod worth and the S-curve; shutdown margin.
   - The PWR's banks and soluble boron; the RBMK's 211 rods, rod groups, automatic regulators and the operating reactivity margin (ORM).
   - Bench: the worth of one rod against its depth.
   - Bridge: withdraw a bank and read the reactivity balance (Unit 1); the ORM on SKALA (Unit 2).
5. **Feedback: how the core answers back.**
   - Doppler (both, negative), moderator temperature (PWR, negative), void (PWR negative, RBMK positive), and the power coefficient; stability.
   - Bench: the same step of reactivity in two cores side by side. One settles; one runs away unless held.
   - Bridge: Unit 2 with the 1986 core and the upgraded core (the core switch), at low power.
6. **Taking the heat away.**
   - Power density; the temperature from fuel centre to coolant; pressurised and boiling coolant; subcooling and saturation.
   - Departure from nucleate boiling and dryout; natural circulation.
   - Bench: one fuel channel with flow and power sliders, temperatures across it and the onset of boiling, on a pressure–temperature chart from the water tables.
   - Bridge: subcooling margin on Unit 1; channel steam quality on Unit 2.
7. **From steam to the grid.**
   - Steam generators against direct cycle; turbine, condenser, generator; efficiency (about a third).
   - Load following; grid frequency and droop.
   - Bridge: raise a unit's load, then one step of the grid control centre's tutorial.
8. **Poisons: xenon and samarium.**
   - Fission products that absorb neutrons; xenon after a power change; the iodine pit after a shutdown; xenon oscillations across a large core.
   - Bench: xenon against time after a trip from full power, with a "restart now" button that fails inside the pit.
   - Link: how xenon ate Unit 2's operating margin in April 1986.
9. **Decay heat.**
   - Why a shut-down reactor still needs cooling: about 6 % at once, falling over days.
   - Bench: the decay-heat curve, with "stop the pumps" at different times.
   - Bridge: Unit 1 after a trip (auxiliary feed); Unit 2's emergency feed.
10. **Safety: defence in depth.**
    - Barriers (fuel, cladding, coolant boundary, containment); protection systems and trip setpoints; emergency core cooling; critical safety functions.
    - The two plants differ: the PWR's containment and negative feedback against the RBMK's fast scram, ORM rules and the post-1986 changes.
    - Case study: the April 1986 test, step by step, replayed on Unit 2 with the programme's live checks (TEST-1986). What each step did to the margins, and what the upgraded core changes.
11. **At the controls.**
    - Reading a control board: indications, alarms (C1), procedures and placekeeping (C2), three-way communication.
    - A guided first shift on each unit, joining the existing tutorials: heat-up, start-up, power ascension and shutdown on both units, plus the ORM tutorial on Unit 2.
    - A final check mixing questions and plant tasks, with a certificate page.

**Structure and code.**
- Content is data, like tutorials and procedures (`src/school/chapters/*.ts`): cards, benches, checks and bridges, with a validator test. The validator checks that every tag, control, screen and tutorial a chapter names exists, every question has an answer, and every bench control is in range.
- Benches are `PlantModel`s in one small "school" model, run in the worker like the plants, so the trend and history widgets work as they are. A bench is chosen by command, and each is cheap (a few variables).
- The school's interface is a reading view: a chapter list, cards, the bench beside them, and a "Try it on the plant" button. A bridge opens the plant in a new window (or the same one) at the right screen and starts a checked task.
- Progress is kept in the browser per chapter (cards read, checks passed, bridges done). Chapters 1–3 come first; later ones show what they build on but are not locked.
- The opening screen offers "New here? Start with Reactor school"; each plant's Learn screen links back to the chapter behind each tutorial.
- Both themes: the modern theme as a clean reading layout, the retro theme as a training-centre binder.
- Tests: bench physics against textbook results (the period from the inhour relation, xenon peak time and size, decay heat against the standard curve), content validation, and one playthrough per bridge.

**Milestones within C5.**
1. The framework (reading view, benches in the worker, progress, content validator) and chapters 1–3.
2. Chapters 4–6 (control, feedback, heat removal), with the core switch as a bridge.
3. Chapters 7–9 (grid, poisons, decay heat).
4. Chapters 10–11, the 1986 case study, the final check, and links from the plants' Learn screens.

**Decided.**
- **Mathematics:** behind a *deeper* toggle, off by default and remembered.
- **Checks:** a chapter's checks are simply marked done when answered right, with as many tries as needed; only the final check (chapter 11) is scored.
- **1986:** a replay on Unit 2 with the 1986 core. Where a tutorial's instructions would sit, a narrated text explains each moment as it is reached: what the operators did, what the plant did, and why it mattered.

**What C5 built (stage 1).**
- `src/school/`:
  - the course as data: chapters, cards with *deeper* text, checks of three kinds (choice, number, bench), the two-plant comparison, bridges;
  - the benches model (`school-benches`): chain, moderation and kinetics. It runs in the worker like a plant, so the shell's sliders, readouts and trends draw the benches.
  - Kinetics uses the plants' solver and each unit's delayed-neutron data. Moderation uses the plants' void effects.
- Chapters 1–3 written. Checking them against the models corrected the text in places: the period at 100 pcm is 55 s in Unit 1's fuel, and Unit 2's neutron lifetime is 40 times Unit 1's.
- The reading view, as a fourth "plant":
  - a Course tab with progress and the *deeper* toggle, then a tab per chapter: cards, bench, comparison, checks and bridges;
  - no sidebar, and a training-binder look in the retro theme.
- Bridges open a plant in a new window with `screen=`, `focus=` (highlighted indications) and `tutorial=` (started on arrival). The shell now accepts the last two in any plant link.
- Progress lives in the browser. A tutorial bridge is done when that plant's tutorial is completed, read from the plant's own record of completed tutorials.
- The opening screen has a card each for the grid and the school, and points first-time visitors to the school.
- Tests: chapter content against the real plants' tags, screens and tutorials; every answer valid; each bench against the physics the text quotes (k^g growth, S/(1 − k), the void effects, the inhour period, the prompt runaway), including the bench checks themselves.

**Stage 2 (chapters 4–6).**
- **Chapter 4, Control: rods, boron and margins.** Bench (`rods`): Unit 1's control bank D (1000 pcm) on the cosine S-curve, with an integral and differential chart; boron at Unit 1's −10 pcm/ppm; a 4000 pcm excess; net reactivity, critical, and the shutdown margin with all 7000 pcm of rods in. Bridges: Unit 1's reactivity balance; Unit 2's ORM tutorial.
- **Chapter 5, Feedback.** Bench (`feedback`): three cores on their own kinetics, each with a fast Doppler term and a slower moderator/void term.
  - Coefficients: Unit 1 −14.5 pcm/%; Unit 2 upgraded −6; the 1986 core +2 at low power and −2 at full, from the operator guide.
  - Result: at 20 % a +20 pcm step trips the 1986 core while the others settle; at full power it settles about 10 % higher.
- **Chapter 6, Taking the heat away.** Bench (`channel`): one channel of either unit at its own pressure.
  - Outlet temperature and quality from the IAPWS-97 tables.
  - Cladding and fuel temperatures.
  - An illustrative margin to the boiling crisis (1.9 and 1.5 at nominal), which falls with power and rises with flow.
  - Unit 2's channel dries out near 70 % flow at full power.
- Checking against the models corrected two claims: Unit 1 has two coolant pumps, and Unit 2 steps its power back on losing a pump rather than tripping.
- Tests: each bench against the text and against its own check.

**Stage 3 (chapters 7–9).**
- **Chapter 7, From steam to the grid.** Bench (`droop`): both units on a small grid of their own, with their rotating energy, governors with a lag, load damping, and droop off, 5 % or 4 %.
  - A +100 MW load step settles 0.12 Hz low at 5 % droop, and over 2 Hz low without governors.
  - The heat each unit needs comes from its efficiency (33 % and 30 %).
  - The text says plainly that Unit 2 normally runs its turbines on pressure control and gives little primary response.
  - Bridges: the grid's tutorial, and Unit 1 following its load.
- **Chapter 8, Poisons.** Bench (`xenon`): Unit 1's own poison equations at 1 s = 10 min, with a restart reserve.
  - After a shutdown from full power xenon peaks at about 8–11 h at about twice its operating worth.
  - The iodine pit lasts several hours.
  - Samarium rises and stays.
  - The ORM and April 1986 are told through xenon.
- **Chapter 9, Decay heat.** Bench (`decay`): the plants' eight decay-heat groups, with a clock from 1 s = 1 s to 1 s = 1 day, stopping at 30 days where the groups are still sound.
  - Shows % and MW for each unit, and the time to heat and to boil off 250 t of water.
  - Three Mile Island and Fukushima are given as decay heat with nowhere to go.
- Shell: a trend can fix its own span (`span` on the trend widget). Short spans are labelled in seconds. Tabs wrap instead of running off the screen. A plant can drop the Debug tab.
- Tests: each bench against the figures quoted in the text, and against its own check. The validator caught a bridge naming a Unit 2 tag that does not exist.

**Stage 4 (chapters 10–11, the replay and the final check).**
- **Replays** in the game layer (`replay` on a tutorial): steps press buttons themselves (`press`, held for the step's first second through `tutorialInputs` before the physics) and move on by themselves (`after`, or their check). Each step can carry a time of day (`clock`). A trip or a destroyed core is part of the story. A replay cannot be wound back or hurried past a step that acts on the plant. Tutorial setups now receive the inputs as well as the state.
- **The 1986 replay** (`replay-1986`, Unit 2): from the pre-test state of the April 1986 scenario.
  - The setting: power, margin, pumps and blocked trips.
  - 01:23:04: the turbine trip. 01:23:40: AZ-5.
  - Then the positive scram (power past 25 %), the runaway (past 150 %), the destroyed core, and what changed afterwards.
  - In the panel, the narration replaces the instructions: a clock, "Why it mattered", and Continue. The plant pauses at each moment and the panel opens the screen that moment concerns.
  - The model destroys the core about 5.5 s after AZ-5.
- **Chapter 10, Safety.**
  - Covers: the three safety functions, the barriers, defence in depth (with the arithmetic of independence and of common cause), trips and setpoints, emergency cooling and the critical safety functions, the two plants' answers, and April 1986 layer by layer.
  - Bridges: the replay; AZ-5 in both cores at low power (upgraded: power falls at once; 1986 with a full margin: a brief rise, about 15 %, then down); Unit 1's trip and safety functions.
- **Chapter 11, At the controls.**
  - Covers: reading a board, alarms, procedures and placekeeping, three-way communication, a shift, and the first shift itself.
  - Bridges: every tutorial on both units and the grid, in order.
- **The final check** (`school/final.ts`):
  - 12 new questions across the course, answered once each, one point each;
  - four plant tasks (two tutorials per unit) worth 2 each, counted only when completed on the plant;
  - pass at 80 %. A printable certificate with the reader's name; "Start again" clears the answers but keeps the tasks.
- Each plant's Learn screen links each tutorial to the chapters that use it, and to the school.
- Tests:
  - the replay plays by itself to the destroyed core, showing every moment in order, and cannot be wound back;
  - AZ-5 in both cores at low power;
  - chapters 10–11 against the plants (the grid tutorial included);
  - the final check's content and scoring.

C5 is complete.

### C6: Unit 3, a fusion plant

A third unit, set a few decades ahead: a compact tokamak burning deuterium and tritium and selling electricity to the same grid. It runs on the same engine, shell, alarms, procedures, instructor station, crew sessions, tutorials and scenarios as Units 1 and 2. Its physics is a zero-dimensional plasma with a few profile factors, about as detailed as the other units' point kinetics. Where real fusion physics is unknown or too fast to simulate, the model takes a stated leap (listed below) so that it can be operated, and still behaves like a tokamak for the reasons a tokamak does.

**The machine (fictional, plausible for about 2060).**
- **Tokamak:** major radius 4 m, aspect ratio 3, elongation 1.8, a single-null divertor at the bottom.
- **Magnets:** 16 high-temperature superconducting toroidal-field coils at 20 K giving 6 T on axis, a central solenoid, and 6 poloidal-field coils.
- **Power:**
  - 2000 MW of fusion power at full burn: 400 MW in alpha particles heating the plasma, 1600 MW in neutrons;
  - 60 MW of external heating and current drive: 8 gyrotrons and 2 neutral beams;
  - Q ≈ 30.
- **Blanket:** lithium–lead, breeding tritium (ratio about 1.1) and multiplying the neutron energy by about 1.15. It is cooled by helium at 8 MPa, 400 °C in and 600 °C out.
- **Power conversion:** a supercritical-CO₂ Brayton cycle, 2400 MW of heat, about 1000 MWe gross.
- **Recirculating power:** cryoplant, heating wall-plug, pumps and tritium plant, about 300 MW. That leaves about 700 MWe net, so the unit is the same size on the grid as the other two.

**Model (`src/plants/fusion/sim`).** One `PlantModel` stepping at 0.05 s, with sub-steps where the plasma needs them.

*The plasma:*
- **State:** ion and electron temperature, density, the deuterium–tritium mix, helium ash, impurity content (Zeff), plasma current, stored energy, the vertical position and its velocity, and the confinement mode (L or H).
- **Fusion power:** n_D n_T ⟨σv⟩(T) E V, using the Bosch–Hale fit for ⟨σv⟩ and a peaking factor for the profile.
- **Power balance:**
  - dW/dt = P_α + P_aux + P_ohm − P_rad − W/τ_E;
  - radiation is bremsstrahlung, impurity line radiation and synchrotron;
  - τ_E follows the IPB98(y,2) scaling, times an H-factor of 1 in H-mode and about 0.5 in L-mode.
- **The L–H transition:** at the Martin threshold power, with hysteresis. H-mode brings ELMs, periodic bursts of heat onto the divertor that pellet pacing or resonant magnetic perturbation (RMP) coils can suppress.
- **Particles:**
  - fuelling by gas puffing and pellets, removed by the pumps;
  - the helium ash is held about five times longer than the energy, and it chokes the burn if not pumped out;
  - neon or nitrogen seeding radiates power before it reaches the divertor.
- **Limits, from the operating envelope:**
  - the Greenwald density limit;
  - the Troyon beta limit (β_N);
  - q95 above 3;
  - a radiation-collapse limit;
  - the vertical-stability growth rate.
  
  Near a limit, a *disruptivity* index rises; past one, the plasma disrupts.
- **Disruptions:**
  - a thermal quench (stored energy dumped onto the wall in milliseconds);
  - a current quench with halo currents and forces on the vessel;
  - runaway electrons if the quench is unmitigated.
  
  Mitigation by shattered-pellet injection (automatic or by hand) spreads the energy and suppresses runaways. Each disruption costs first-wall and divertor life.
- **Current drive:**
  - steady-state operation needs the plasma current carried by the bootstrap current (rising with β_p) plus electron-cyclotron and beam current drive;
  - whatever they don't carry is drawn from the central solenoid's flux budget, in volt-seconds;
  - when the solenoid's flux runs out, the plasma must be ramped down. This is the fusion equivalent of xenon: a slow budget the crew must manage.

*Plant systems:*
- **Divertor:** heat flux = power across the separatrix ÷ wetted area. Tile temperatures follow a thermal node; detachment by seeding cuts the flux, and too much seeding collapses the plasma.
- **Magnets:**
  - each coil's temperature and margin to quench;
  - nuclear heating that rises with fusion power;
  - a cryoplant with a fixed cooling capacity.
  
  Quench detection and protection discharge a coil's energy (about 40 GJ in all) into dump resistors, which also ends the plasma.
- **Heating:** gyrotrons and neutral beams, each of which can trip, with their wall-plug efficiency counting as recirculating power.
- **Fuel cycle:** tritium bred in the blanket, extracted at some rate, stored in beds and burned in the plasma. The plant's inventory is a budget, and running low limits the burn.
- **Heat to the grid:**
  - blanket and divertor helium loops, heat exchangers, and the CO₂ Brayton turbine-generator;
  - the turbine reuses the shared governor, droop and grid coupling from C4;
  - a small decay-heat model of the activated structure, using the existing decay-heat machinery.
- **Automatic control** (each in automatic or manual, like Unit 2's regulators): plasma position and shape, density, burn (fusion power held by the fuel mix and the heating), divertor detachment, and the current profile.
- **Protection:**
  - the plasma termination system (fast shutdown by massive injection);
  - magnet quench protection;
  - cryoplant and vacuum trips;
  - blanket coolant leaks into the vessel;
  - tritium confinement.

*Leaps taken, so the plant can be run:*
- Millisecond events (the thermal quench, the vertical instability, ELMs) are event models with their own sub-steps, not resolved physics.
- One temperature profile shape. The current profile is lumped into the bootstrap fraction and the internal inductance.
- Times are compressed where they would make a shift tedious: magnet energising, pump-down and cool-down take minutes, not days.
- The disruption triggers are deterministic functions of the limits, with a warning index in front of them, so a careful crew can always avoid them.
- Material damage is a "life used" budget, not a stress model.

*The worst case.* A fusion plasma cannot run away the way a fission core can: lose control and it goes out in milliseconds. The end-of-run screen (C5's fade to black) is therefore kept for machine-destroying events:
- an unmitigated disruption at full current whose runaway-electron beam burns through the first wall and floods the vessel;
- or a magnet quench without protection, damaging a coil.

The school chapter says plainly why fusion's worst case is a broken machine rather than a meltdown, and also where the tritium inventory matters.

**Operation.** The standard starting states map onto the plant:

| Starting state | Fusion plant |
|---|---|
| Cold shutdown | Vessel under vacuum, magnets cold and not energised |
| Hot standby | Magnets at field, heating ready, no plasma |
| Low power | L-mode plasma on flat-top with heating only, no burn |
| Half power / full power | A burning H-mode plasma at 1000 or 2000 MW of fusion power |

Labels become per plant: `PlantDef.icLabels` overrides `INITIAL_CONDITION_LABELS`.

A start-up runs through these steps:
- energise the field coils and precharge the solenoid;
- prefill the gas, then break the gas down into plasma with gyrotron assist;
- ramp the current up at a limited rate;
- heat the plasma through the L–H transition;
- raise the density and the tritium fraction until alpha heating takes over;
- hand over to burn control.

The ramp-down reverses it, ending in a soft landing, because a hard stop is a disruption.

**The control room.** Its own theme, *Glass*: still a control room of fixed panels, readouts, switches and alarm tiles, but on screens.
- **Look:** dark blue-black glass panels with corner brackets and thin vector graphics; tabular numerals; cyan for normal, amber for caution and magenta for alarms; arc and segmented gauges, and sparkline strips under key values.
- **Built from:** the shared layout, widgets and annunciator, restyled by theme tokens (a `theme-glass` class, like `theme-retro`). The old-style panels stay available with T as the modern theme; a retro look is not planned for Unit 3.
- **New widgets:**
  - **Plasma cross-section:** the vessel's poloidal section with the live plasma shape, separatrix and X-point. The plasma glows with its temperature, moves with its vertical position, and lights the divertor strike points with their heat flux.
  - **Operating envelope:** β_N against q95 and density against the Greenwald limit, with the operating point, the limit lines and the disruptivity shading.
  - **Power flow:** from wall plug to heating, fusion, blanket, turbine and grid, with the recirculating power.
  - **Magnet ring:** the 16 field coils with temperature and quench margin.
  - **Heating bank:** gyrotron and beam tiles with power, state and trip.
  - **Tritium ledger:** bred, burned, stored and days left.
  - **Shot sequencer:** the start-up and ramp-down as a timeline, with holds, readiness checks and a countdown.
  - **Divertor heat strip.**
- **Screens:**
  1. Overview
  2. Plasma
  3. Magnets & cryo
  4. Heating & current drive
  5. Fuel cycle
  6. Blanket & power conversion
  7. Protection
  8. Trends
  9. Learn & scenarios
  
  Then Procedures and Grid, as on the other units.

**Content**, in the same forms as Units 1 and 2:
- **Alarms:** priorities, and a first-out group for plasma terminations and magnet trips. A disruption floods the alarms like a reactor trip.
- **Procedures:** start-up, ramp-down, a disruption or plasma termination, a magnet quench, a loss of blanket coolant, and a tritium plant outage.
- **Tutorials:**
  1. Vessel and magnets.
  2. First plasma.
  3. H-mode.
  4. Igniting the burn.
  5. A soft landing.
- **Scenarios:**
  - a gyrotron trip at full burn;
  - a vertical displacement event;
  - an ELM crash on a hot divertor;
  - the solenoid's flux running out;
  - creeping towards the density limit;
  - a magnet quench;
  - a blanket coolant leak;
  - a grid frequency dip;
  - plus a historical-style "first burn" challenge.
- **Faults and instructor events**, in the same form as the other units. The advisor gets plasma rules.
- **Grid:** Unit 3 joins the grid control centre as a third unit desk (a later stage, after C4's composite model takes a third member).
- **School:** chapter 12, "Fusion: the other reaction". It covers binding energy, why deuterium–tritium, the Lawson criterion and Q, confinement, and why fusion's failure modes differ. Its bench is a 0-D burn: heat a plasma and find ignition.

**Tests:**
- **Physics checks:**
  - Bosch–Hale ⟨σv⟩ against its tabulated values;
  - the power balance settling at the design point (2000 MW, Q ≈ 30);
  - the ignition curve and the L–H hysteresis;
  - each limit leading to a disruption, and mitigation preventing runaways;
  - quench protection dumping the stored energy;
  - the tritium balance closing over a day.
- **Content:** playthroughs of every tutorial; the layout's references against the tags; save, load and backtrack; e2e session for Unit 3.

**Stages:**
1. **The plasma.** The 0-D model, limits, disruptions, current drive, and the first Glass screens: Overview and Plasma, with the cross-section and the envelope.
2. **The machine.** Magnets and cryo, heating, the divertor, protection, and their screens.
3. **The plant.** Fuel cycle, blanket and power conversion, the turbine on the shared grid coupling, the power-flow screen, and the start-menu card.
4. **Content.** Alarms, procedures, tutorials, scenarios, faults, advisor, instructor events, and the end-of-run screen.
5. **Joining the rest.** A third desk at the grid control centre, the school's chapter 12, and the docs.

**What stage 1 built.**
- **The plasma model** (`src/plants/fusion/sim`):
  - `params.ts`: the machine, with each leap stated;
  - `physics.ts`: Bosch–Hale, IPB98(y,2), Martin, Greenwald, q95, β, bootstrap, radiation;
  - `plasma.ts`: the state and its step:
    - power balance, L–H with hysteresis;
    - fuelling in manual, density and burn modes;
    - helium ash, neon, the current ramp;
    - the solenoid flux, vertical control at 5 ms sub-steps;
    - the limits, the disruptivity predictor, disruptions with mitigation, and the soft landing.
  - `index.ts`: tags, controls and starting states, settled by running the model.
- **Tuning against the design point:**
  - At full power the plasma settles at 2000 MW, Q = 33, 15 keV, 0.80 of the density limit, βN 3.9, 87 % non-inductive, with the solenoid lasting about 110 minutes. At half power it settles at 1000 MW.
  - To get there, the leaps are a peaking factor of 2.0, H98 = 1.4, and helium pumped out in 3 energy confinement times.
- **Learned on the way:**
  - Burn control by density must be slow and guarded: below about 10 keV more density burns less, and a fast loop drives the plasma into radiative collapse.
  - Density control must follow the current, because the density limit does. The density limit counts only above 1 MA, as the end of a ramp-down cannot pump the plasma out faster than the current falls.
- **Interface:**
  - the plant (`fusion`, storage `unit3`) on the opening screen with its own picture, and crew areas for the plasma and the burn;
  - the Glass theme: `PlantDef.glass`, with **T** switching between Glass and the plain modern HMI;
  - the Overview, Plasma and Trends screens, with the cross-section and envelope displays;
  - the end-of-run screen for a wrecked machine.
- **Tests:**
  - the physics against the published values;
  - the design point and half power, and burn control's steps and guard;
  - start-up from hot standby to burn, the soft landing, the spent solenoid;
  - every disruption path: a vertical displacement event; the density limit mitigated and unmitigated (wall burn-through); firing by hand; radiative collapse;
  - save and load.

**What stage 2 built.**
- **The machine** (`src/plants/fusion/sim/machine.ts`), stepped around the plasma by `stepFusion`.
  - **Field:**
    - energise and de-energise at 0.02 T/s, with a fast discharge into the dump resistors (15 s);
    - after a discharge the field is latched off until switched off and on.
  - **Coils:**
    - 16 coil temperatures, with nuclear heating by fusion power shared unevenly around the ring;
    - a helium loop and two refrigerator trains of 15 kW;
    - the current-sharing temperature rises as the field falls.
  - **Quench and protection:**
    - a coil past its current-sharing temperature quenches;
    - armed, the field is dumped; disarmed, the coil burns through after 5 s (a wrecked machine).
  - **Heating units:** 8 gyrotrons and 2 beams.
    - Each shares its setpoint, can be switched, and trips at random above 90 % of rating (a deterministic mulberry32 sequence).
    - A tripped unit is reset, then takes 30 s to restart.
  - **Divertor:**
    - the edge power, less the fraction radiated by seeding, over 3 m² of target;
    - a tile temperature with a 5 s lag;
    - ELMs in H-mode unless the RMP coils are on (−5 % confinement): a surface spike from each ELM's energy, and erosion above 1200 °C.
  - **Protection:** ends the plasma through the mitigation system on divertor overheating (2 s above 1500 °C) or a field below 97 %.
- **Changes to the plasma:**
  - its heating is what the units deliver;
  - breakdown needs the field;
  - the RMP coils cost confinement, so H98 is 1.47 base (1.40 with RMP);
  - the L–H threshold stops falling below 0.4 × 10²⁰ m⁻³;
  - a start-up whose current falls away fades out instead of lingering.
- **Starting states:** cold shutdown (field off) added. At-power states start with their seeded neon in.
- **Interface:**
  - **Screens:** Magnets & cryo (the coil ring, field, cryoplant), Heating & current drive (the unit bank, setpoints, current drive), and Divertor & protection.
  - **The unit status strip** across the Overview.
  - **Glass restyled as a modern control room:**
    - matte consoles, bays with title bars and panel codes;
    - recessed display wells, console-key tabs, guarded danger buttons;
    - colour only where something is abnormal or active.
- **Found on the way:**
  - The first random sequence multiplied past the exact integers of floating point, and never produced the rare values that trips need. It was replaced by mulberry32 in 32-bit arithmetic.
  - A starting state's plasma without its neon overheated the divertor within seconds of starting.
- **Tests (13 new):**
  - energising from cold;
  - the coils at full power, and losing one refrigerator train at full and at half power;
  - a quench with protection armed and disarmed;
  - a fast discharge by hand;
  - heating units sharing, tripping, resetting and riding through trips;
  - the divertor at full power, without seeding, and without RMP;
  - saves from before stage 2.

**What stage 3 built.**
- **The balance of plant** (`src/plants/fusion/sim/balance.ts`), stepped after the machine.
  - **Fuel cycle:**
    - tritium burned (one per reaction) and bred at the breeding ratio, which follows the lithium-6 enrichment from 0.98 at 30 % to 1.18 at 90 %;
    - the exhaust returned by the tritium plant (1 h) and the bred tritium extracted from the blanket (4 h); both times are leaps from days;
    - the store with its decay. Below 50 g the fuel is deuterium only.
  - **Blanket and helium:** a structure node and a helium node.
    - Heat in: neutrons × 1.15, plus alpha, heating and the activation decay heat.
    - Two circulators set the conductance between them. The dump valve holds 600 °C in automatic, or opens by hand.
  - **Turbine-generator** (Brayton, 46 % at 600 °C, falling as the helium cools):
    - run up at 50 rpm/s and synchronise within 30 rpm;
    - follow the heat up to the load limit, ramping at 1 MW/s;
    - a trip latches until the turbine is switched off.
  - **House load:** the cryoplant (10 MWe a train), the heating wall plug, the circulators (35 MWe each), the tritium plant (8 MWe) and the rest (25 MWe). Net = gross − house.
  - **Protection:** the blanket structure above 720 °C for 2 s.
- **Design point:** 2304 MW of heat, 1058 MWe gross, 260 MWe house load, 798 MWe net (engineering gain 4.1). At half power, 279 MWe net.
- **Interface:**
  - **Screens:** Fuel cycle (the tritium ledger, fuel controls, inventories) and Blanket & power (the power flow, blanket and helium, the turbine-generator, heat rejection and output).
  - **Additions:** a net-output cell on the status strip and a Net chip in the header. The header's βN and disruptivity chips moved to the screens to keep the header on one line.
  - **Starting states:** the at-power states start with the generator on line and the fuel-cycle inventories at their steady values.
- **Tests (12 new):**
  - the plant at full and half power and with no burn;
  - a turbine trip, then the run-up, synchronisation and loading;
  - the load limit;
  - one circulator and none;
  - the tritium burn rate, the breeding ratio, a stopped tritium plant, an empty store.

**What stage 4 built.**
- **The game layer:** `GAME` in `sim/index.ts` brings scenarios, tutorials, faults, the advisor and grid mode, as on the other units.
  - `stepFusion` now applies the fault overrides and grid auto-dispatch to the inputs. It then steps the plant, the annunciator and the game layer, and the annunciator and game layer keep running after the machine is wrecked.
- **Faults** (`faults.ts`), 10 of them:
  - equipment stopped whatever its switch says: refrigerator train A, circulator 1, the vertical controller, the RMP coils, the tritium plant;
  - one-shots: three gyrotrons, both beams, the turbine;
  - a damaged coil shield: coil 7 takes four times its neutron heating;
  - the density interferometer reading 15 % low: the readout and density control see it, the physics and the disruption predictor do not.
- **Alarms** (`alarms.ts`): 29 windows, priorities, first-out for a termination and for a fast discharge, consequences, and the windows explained by the operator's own switches.
- **Procedures** (`procedures.ts`): NOP-START, NOP-LAND, EOP-TERM, AOP-MAGNET, AOP-BLANKET, AOP-TRITIUM.
- **Tutorials:** 5, each with a playthrough test. **Scenarios:** 10. **Advisor:** 9 rules. **Grid mode:** two profiles, with auto-dispatch setting the burn at about 1.89 MW of fusion per MWe, plus a trim.
- **Instructor:** two lessons, six field actions, practice tags, and the procedures for each fault. The Learn & scenarios, Procedures and Grid screens.
- **Learned from the playthroughs:**
  - **Taking tritium out under burn control is a radiative collapse.** Without alpha heating the plasma falls to L-mode, burn control raises the density, and the neon radiates more than the heating supplies. The ramp-down goes to density control, less density and less neon first.
  - **A ramp-down at 0.2 MA/s outruns the pumps.** The density limit falls faster than the density can be pumped out, so both controllers now guard against the limit where the current will be one particle-confinement time ahead.
  - **Burn control is immune to a lying density instrument,** because it controls fusion power, so that fault matters under density control. The instructor's second lesson became a circulator trip.
  - **With the solenoid spent, a plasma at 11 MA does not disrupt.** It relaxes over minutes to a fully non-inductive burn at about 9.5 MA, with burn control's guard following the falling limit. That scenario now asks for a planned landing before the flux runs out.
- **Tests (32 new):**
  - content soundness: procedures, tutorials, scenarios, the instructor;
  - alarms: quiet at full power; first-out on a termination;
  - faults: the interferometer under density control and under burn control, the coil shield, the one-shots;
  - five tutorial playthroughs; every scenario starting;
  - four scenarios solved, plus one failed by doing nothing;
  - grid auto-dispatch following its target.

**What stage 5 built.**
- **Unit 3 at the grid control centre.**
  - The composite model takes a third member through the same unit adapter: `U3.` tags, `u3.` commands, `SYS.U3.MWE`, `SYS.ORDER.U3`, `SYS.U3.AUTO`.
  - The unit ids, labels and automatic crews are now one list (`GRID_UNITS`, `UNIT_LABEL` in `src/sim/grid/types.ts`) instead of `u1 | u2` across the grid model, scenarios, desks, session areas and dispatcher widgets.
  - Unit 3's automatic crew follows an order in burn control at about 1.89 MW of fusion per MWe. The Brayton set follows the heat and has no governor, so Unit 3 adds inertia but no droop (a leap).
  - **An 800 MW flat industrial load came with Unit 3** (`baseLoad` on the grid), so every scenario's balance, reserve and merit order stay as they were with two units. Unit 3's cost (6 $/MWh) puts it first in the merit order.
  - A third desk (*Unit 3 (fusion)*), its crew areas, its row in the generation table and the one-line diagram, and a third pen on the units trend.
- **Reactor school chapter 12, *Fusion: the other reaction*:**
  - five cards: binding energy, why D–T (and breeding tritium), Lawson and Q, magnetic confinement and its limits, why fusion fails differently;
  - the **burn bench** (`src/school/benches4.ts`): a 0-D D–T plasma in Unit 3's vessel with its own reactivity, peaking and bremsstrahlung, and a confinement time that falls with heating power (the IPB98 exponent), so an ignited burn settles. Heat it and find ignition: below about 1.5 s of confinement it burns only while heated, above it the alphas hold it alone;
  - five checks (one on the bench), a three-column comparison (the compare table takes an optional Unit 3 column), and bridges to Unit 3's first-plasma and burn tutorials and its limits.
  - **Found on the way:** with Unit 3's peaked profile the bench ignites at a triple product near 2 × 10²¹ keV·s/m³, not Lawson's flat-profile 3 × 10²¹. The deeper text says why.
- **Docs:** the [Unit 3 operator guide](docs/fusion-operator-guide.md); README.
- **Tests (2 new, 4 extended):** Unit 3 on the grid at full power, following an order, routed commands and its desk view; the burn bench (cold, heated at a finite Q, ignited and self-sustaining, the chapter 12 check); chapter numbering and the content checks across 12 chapters.

**C6 is complete.**

### Decisions
1. **Combined repository:** `Eighbeecee/nuclear` (decided).
2. **Keep the RBMK's git history:** yes, through a subtree merge (done in C0).
3. **Frequency on the shared grid** (C4): per-unit (decided and built). Each unit shows its own rpm (rated speed × grid frequency per unit), and each scenario chooses 50 or 60 Hz.
4. **The order of C1–C3:** as listed (the default unless changed). Alarm handling is the smallest and makes procedures and grading better; instructor mode builds on both.
5. **Unit 3 (C6), still open:**
   - the machine: a tokamak (planned) or a stellarator;
   - steady state with a solenoid flux budget (planned) or pulsed operation;
   - its themes: Glass and modern (planned), or Glass only;
   - joining the grid control centre (decided and built in stage 5: a third unit, with an 800 MW load that came with it);
   - the school chapter (built in stage 5: chapter 12, after the final check, not part of it).
