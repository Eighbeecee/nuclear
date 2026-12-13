# Control room simulators

Two nuclear plants in one browser app, with the same control-room desk, and a grid control centre that both feed:

- **[Unit 1 — PWR](docs/pwr.md):** a Western pressurized water reactor (3000 MWt, 1000 MWe). Rod banks and soluble boron, a pressurizer, two steam generators and one turbine. Strongly negative feedback.
- **[Unit 2 — RBMK-1000](docs/rbmk.md):** a Soviet graphite-moderated channel reactor (3200 MWt, two 500 MWe turbines). 211 rods driven one by one or in groups, boiling in the core, and a positive void effect. Either the 1986 core or the upgraded one, chosen with Unit 2 on the opening screen. The April 1986 test is included.

- **[Unit 3 — fusion tokamak](#unit-3-fusion-tokamak):** a burning deuterium–tritium plasma of about 2060, 2000 MW of fusion power at Q ≈ 30, in its own screen-based *Glass* control room.

- **[Grid control centre](#grid-control-centre):** all three units on one grid with coal, hydro, gas, wind and solar, a tie-line to a neighbour, and a dispatcher's desk.

- **[Reactor school](#reactor-school):** a course on how reactors work, taught through what the two fission units share and where they differ, with a last chapter on fusion.

Run a plant alone, or as a crew with people on other computers. The opening screen chooses the plant; each has its own operator guide ([Unit 1](docs/pwr-operator-guide.md), [Unit 2](docs/rbmk-operator-guide.md), [Unit 3](docs/fusion-operator-guide.md)).

## What both plants have

- **Physics in a Web Worker**, about 20 frames a second to the screens. Point kinetics with a nodal or axial power shape, xenon and samarium, decay heat, IAPWS-97 water and steam, the full heat-transport circuit to the turbine and condenser.
- **Two themes per window:** a modern HMI, or a 1970s analog control board (needle dials, edgewise meters, bat-handle switches, rotary selectors, guarded pushbuttons, backlit annunciators, paper strip charts). Switch with `T` or **Plant → Switch to retro panel**.
- **Several monitors:** **Plant → ⧉ New window** opens another window on the same running plant (SharedWorker).
- **Tutorials, scenarios, faults and grid mode**, an **advisor** with contextual hints, **alarm sounds**, quick save and file save.
- **Auto-pause** (on by default, **Plant ▾**): the clock stops on a trip, a disruption, the end of a scenario, or a new priority 1 or 2 alarm, so a scenario can be followed at any speed. Space resumes; alarms do not pause it again for 10 simulated seconds. In a crew session it acts only in the window that runs the clock.
- **Slow motion:** ¼× and ½× sit beside the usual 1×–100× speeds, for tutorial steps and scenario actions that are hard to make in time at 1×. A trip or scenario event only ever slows the clock to 1×; it never speeds a slow clock up.
- **Shared sessions** for a crew on different networks (below).
- **The end of a run:** when the core melts (Unit 1: fuel centreline at 2800 °C, or cladding at 1200 °C) or the reactor is destroyed (Unit 2: more channels ruptured than the reactor space can vent), the screen fades to black and states the failure, its cause and the plant time. You can then restart, load the quick save, or look back at the plant.

## Opening screen

The site opens on a choice of plant, with **Continue** for the last one used, its quick-save time, a room-code box to join someone's session, and the panel style. Links can skip it:

| Link | Opens |
|---|---|
| `?plant=pwr` / `?plant=rbmk` | That plant straight away |
| `?plant=rbmk&core=1986` | Unit 2 with that core (`1986` or `upgrade`), rebuilt if it has the other |
| `?join=ABCD-EFGH` | The join screen for a room code |
| `?join` | The join screen (room code or invitation code) |
| `?plant=grid&desk=u1` | The grid control centre at a desk (`grid`, `u1`, `u2`, `u3`) |
| `?plant=…&debug` | The bare developer panel |

**Plant ▾ → ⌂ Switch plant…** returns to the opening screen. Saves, settings and quick saves are kept per plant. Importing a save of the other plant offers to switch to it and loads it there.

## Alarms

A trip lights dozens of windows at once. The alarm panel helps find the one that matters:

- **First out:** the window that came in first before a trip carries a **1st** badge, for example *Offsite power lost* rather than the reactor trip it caused. Unit 1 has reactor-trip and turbine-trip groups; Unit 2 has AZ-5.
- **Priorities:** every window has a priority, shown as a band on its tile. Priority 1 (red) means act now, priority 2 (amber) act soon, and priority 3 (blue) is for awareness. Each priority has its own chime.
- **Consequences folded under their cause:** windows that a trip or a loss of power brings with it are dimmed on the tiles. In the list they fold under their cause: "Offsite power lost, + 7 consequential".
- **Expected in this mode:** a present alarm the plant's mode explains is shown dimmed and silent. Examples are a coolant pump switched off by the operator, auxiliary or emergency feed run by hand, and a turbine tripped by hand. The same window alerts as usual when a failure causes it (a pump that trips), and a blocked protection trip is never explained away.
- **Shelving:** click a tile to shelve a nuisance alarm for 30 minutes or 2 hours. It returns, alerting if still present, when the time runs out. In a crew session only the supervisor can shelve.
- **Alarm list:** **List** in the panel has three views. *Present* groups alarms by cause. *History* lists every arrival, clear, acknowledgement and shelving to the tenth of a second, filtered by priority and group, and says who acknowledged in a crew session. *Trip sequence* shows the half minute either side of the last trip.
- **Floods:** more than ten arrivals within ten seconds is a flood. It shows a **FLOOD** badge, and one slow flood tone replaces the chimes.
- **Statistics:** the alarm rate per 10 minutes (the guideline is about one in normal operation) and the largest flood appear in the grid report and a scenario's result.

## Procedures

**Procedures** (key `P`) holds each plant's written procedures, in normal, abnormal, emergency and test sections.

- **Checklist view:** two columns, as in real emergency procedures. The left column has the action and the expected response; the right has what to do if the response is not obtained.
- **Flowchart view:** the same steps as a chart, with the current step lit and the path taken so far traced in green.
- **Live checks:** each step's condition shows a live ✓ or ✗ from the plant. The crew marks the steps: a procedure never moves on by itself. *Continuous actions* are watched for the whole procedure and light up when their condition fails.
- **Shared placekeeping:** the place is part of the simulation, so every window and everyone in a crew sees the same step, and it is saved with the game. In a crew session any operator can mark steps, and the event log names who did.
- **Advisor links:** an advisor hint links to the procedure written for it.
- **Unit 1:**
  - Emergency: E-0 (reactor trip or safety injection) and ES-0.1 (trip response).
  - Recoveries: FR-S.1, FR-C.1, FR-H.1, FR-P.1 and FR-I.1.
  - Abnormal: coolant pump trip, dropped rod, loss of main feed, SG level, SG tube leak.
  - Normal: heat-up, approach to criticality, power ascension and shutdown.
  - A *critical safety function* board: subcriticality, core cooling, heat sink, integrity, containment and inventory, each green to red after a trip, with a button to its recovery procedure.
- **Unit 2:**
  - Emergency: the response to AZ-5.
  - Abnormal: circulation pump trip, low reactivity margin, and drum level.
  - Normal: start-up, power ascension and shutdown.
  - Test: the April 1986 turbine rundown test programme. Its live checks show which of the programme's conditions held that night: most did not.

- **Scenarios and debrief:** fault scenarios ask for the right procedure to be entered. Each mark records what the plant showed at that moment, and a mark the plant contradicted (marked "as expected" while the check was failing) is flagged in the checklist and in the scenario's result.

The procedures are written for these simulators, in the style of real ones; none is copied from a real plant.

## Unit 3: fusion tokamak

A fictional compact tokamak of about 2060, built in five stages (see [PLAN.md](PLAN.md#c6-unit-3-a-fusion-plant)). Open it from the opening screen or with `?plant=fusion`; the [operator guide](docs/fusion-operator-guide.md) covers its limits, protection and procedures.

- **The machine:**
  - 4 m major radius, 6 T superconducting field;
  - an 11 MA deuterium–tritium plasma making 2000 MW of fusion power from 60 MW of heating (Q ≈ 33).
- **The physics,** at the same level as the fission units' point kinetics:
  - a zero-dimensional plasma: the Bosch–Hale reactivity, the IPB98(y,2) confinement scaling, and the Martin L–H threshold with hysteresis;
  - bremsstrahlung and seeded-neon radiation;
  - helium ash and dilution;
  - the bootstrap and driven current, and a central-solenoid flux budget that runs down unless the plasma carries its own current.
- **Leaps,** each stated in the code: one profile shape (a peaking factor), an advanced confinement factor, a wall-slowed vertical instability, and a plasma resistance chosen so the flux lasts about an hour at full power.
- **Limits:** density (Greenwald), beta (βN), kink (q95), radiation and vertical position each feed a disruptivity index.
  - Past a limit the plasma *disrupts*: its energy goes into the wall in an instant.
  - With mitigation armed, a predicted disruption is caught by shattered-pellet injection.
  - An unmitigated disruption at full current makes a runaway-electron beam that burns through the wall and ends the run.
- **Controls:**
  - breakdown and the current ramp;
  - electron-cyclotron and beam heating;
  - fuelling in three modes: manual; density control, which stays below 85 % of the density limit; and burn control, which holds a fusion power setpoint by the density;
  - tritium fraction, neon seeding and pumping;
  - vertical control and the mitigation system.
- **The machine:**
  - **Field coils:** 16 high-temperature superconducting coils at 20 K.
    - Energising them takes five minutes; with the field below 97 % the plasma must end.
    - Neutrons heat the coils in proportion to fusion power, unevenly around the ring.
    - Two refrigerator trains keep them cold: lose one at full power and the coils warm towards their current-sharing temperature in about a quarter of an hour.
    - A quench is detected and the field dumped into resistors, which ends the plasma through the mitigation system. With quench protection disarmed, the coil burns and the run ends.
    - After a fast discharge the coils must be switched off and on before energising again.
  - **Heating:** 8 gyrotrons of 5 MW and 2 neutral beams of 10 MW share their setpoints.
    - At full rating a unit trips now and then (about every 8 hours for a gyrotron, 12 for a beam), and needs a reset and 30 s to restart.
    - Each tile on the Heating screen switches its unit.
  - **Divertor:** the power crossing the plasma edge lands on the targets, less what the seeded neon radiates on the way.
    - Without seeding the tungsten overheats in seconds and protection ends the plasma.
    - In H-mode, ELMs spike the surface temperature unless the RMP coils suppress them, at a small cost to confinement. Above 1200 °C the divertor wears.
  - **Protection** ends the plasma, through the mitigation system, on divertor overheating, a falling field or an overheating blanket.
- **The plant:**
  - **Blanket:** the neutrons' energy, multiplied by 1.15 in the lithium–lead blanket, plus the alpha and heating power reach a helium loop at 400 °C in and 600 °C out, about 2300 MW at full power.
    - Two circulators each carry half the flow. With one the blanket runs past its alarm; with none it overheats in seconds and protection ends the plasma.
    - A dump valve holds the outlet temperature when the turbine can't take the heat.
  - **Turbine-generator:** a supercritical-CO₂ Brayton turbine at about 46 %.
    - It runs up, synchronises within a 30 rpm window, then carries whatever heat there is, up to its load limit.
    - It makes about 1060 MWe gross at full power; a trip throws the heat to the dump and the burn carries on.
  - **House load:** about 260 MWe at full power (heating, cryoplant, circulators, tritium plant, the rest). That leaves about 800 MWe net, an engineering gain of 4.
  - **Fuel cycle:**
    - The plasma burns about 12.8 g of tritium an hour (0.31 kg a day at 2000 MW), and the blanket breeds it back at a ratio set by the lithium-6 enrichment (about 1.08 at 60 %).
    - Fuelling injects far more than burns; the exhaust is processed and returned within the hour, and bred tritium is extracted from the blanket over hours.
    - Stop the tritium plant and the store drains into processing. Empty the store and the fuel turns to deuterium and the burn dies away.
- **Starting states:** cold (magnets not energised), standby (field on, no plasma), low power (an L-mode deuterium plasma, importing its house load), half and full power (burning H-mode, the generator on line).
- **The Glass theme:** a modern control room, after the ISA-101 high-performance HMI style.
  - **Look:** matte graphite consoles; grey and white for normal, colour kept for what is abnormal, steel blue for what is running or selected.
  - **Structure:** each panel a bay with a title bar and a panel code, values in recessed display wells, screen tabs as console keys, guarded danger buttons.
  - **T** switches to the plain modern HMI.
  - **Displays:**
    - a unit status strip;
    - the vessel's cross-section with the live plasma: shape, colour, vertical position, divertor strike points, a flash on a disruption;
    - the operating envelope;
    - the ring of field coils coloured by margin;
    - the bank of heating units;
    - the power flow from heating to the grid (bands to scale, the house load returning);
    - the tritium ledger.
  - **Screens:** Overview, Plasma, Magnets & cryo, Heating & CD, Fuel cycle, Blanket & power, Divertor & protection, Trends.
- **Content,** as on Units 1 and 2:
  - **Alarms:** 29 windows with priorities. A plasma termination and a fast discharge each have a first-out group, and windows that follow from others are marked as consequences.
  - **Procedures:**
    - normal: start-up to burn, ramp-down to a soft landing;
    - emergency: response to a plasma termination;
    - abnormal: loss of coil margin or quench, loss of helium circulation, tritium plant outage.
  - **Tutorials:**
    1. The vessel and the magnets.
    2. A first plasma.
    3. H-mode.
    4. Igniting the burn and going on line.
    5. A soft landing.
  - **Scenarios:** a first burn, the solenoid running dry, gyrotrons arcing, a refrigerator train tripping, a damaged coil shield, a lying density instrument, ELMs on a hot divertor, a circulator trip, a tritium plant outage, a turbine trip.
  - **Faults:** 10, three of them one-shot. The density interferometer fault fools the readout and density control, but not burn control, which holds the fusion power whatever the density reads.
  - **Instructor:** two lessons (a refrigerator train lost, a circulator trip), six field actions, and solo practice.
  - **Advisor hints;** and **grid mode**, where auto-dispatch drives the burn setpoint because the turbine follows the heat.
- **At the grid control centre** it is the third unit, with its own desk (below). **Reactor school's chapter 12** explains the physics behind it.

## Reactor school

**Reactor school** on the opening screen is for someone who has never seen a reactor. Each chapter asks one question and shows how both units answer it:

- **Cards** to read, with diagrams. The **Deeper** toggle adds the mathematics to every card.
- **A bench** beside the text: a small simulation of the chapter's idea, using the plants' own physics.
  - *The chain of neutrons* has a k slider and a source.
  - *Boil the coolant* compares the void effect of Unit 1 and both of Unit 2's cores.
  - *Point kinetics* uses either unit's delayed-neutron data, and the delayed neutrons can be switched off.
  - *Rods and boron*, *three cores, one step* and *one fuel channel* go with chapters 4–6.
  - *Two units, one grid*, *xenon* and *after the shutdown* go with chapters 7–9.
  - *Light a burn* goes with chapter 12: a D–T plasma in Unit 3's vessel to heat until it ignites.
- **Checks:** choice, number and bench questions, marked done when right, with as many tries as you like. Only the final check is scored.
- **Two answers:** the chapter's comparison of the two plants (three in chapter 12).
- **Try it on the plant:** opens Unit 1, 2 or 3 in a new window at the right screen, with the instruments highlighted, or starts the matching tutorial. A tutorial counts as done when you complete it there.

Progress is kept in your browser. The course:
1. Fission and the chain reaction.
2. Moderation.
3. Delayed neutrons and the reactor period.
4. Control: rods, boron and margins. Bench: a rod bank's S-shaped worth curve, boron and the shutdown margin.
5. Feedback. Bench: three cores (Unit 1, Unit 2 upgraded, Unit 2 1986) given the same step of reactivity.
6. Taking the heat away. Bench: one fuel channel of either unit, with power and flow, against the boiling crisis.
7. From steam to the grid. Bench: both units on a small grid, a load step, and governor droop.
8. Poisons: xenon and samarium. Bench: the plant's iodine, xenon and samarium equations, fast, showing the iodine pit after a shutdown.
9. Decay heat. Bench: decay heat after a shutdown, in MW for each unit, and what it would do to 250 t of water.
10. Safety: defence in depth, and 1986. The safety functions, the barriers, the layers of defence, trips and emergency cooling, and the night of 26 April 1986 layer by layer. Its bench is the **1986 replay** on Unit 2 (below).
11. At the controls. Reading a board, alarms, procedures and placekeeping, three-way communication and a shift, then a guided first shift: every tutorial on both units and the grid, in order.
12. Fusion: the other reaction. Binding energy, why deuterium and tritium, Lawson's criterion and the gain Q, magnetic confinement, and why a fusion plant fails so differently. Bench: heat a plasma until it ignites. After the final check, and not part of it.

**The 1986 replay** (Unit 2's Learn screen, or chapter 10) is the last minute of Chernobyl Unit 4, replayed on Unit 2 with the 1986 core. The replay works the controls itself: it trips the turbine at 01:23:04 and presses AZ-5 at 01:23:40. In the tutorial panel, a narration with the time of night explains each moment as it is reached: what the operators did, what the plant did, and why it mattered. The plant pauses at each moment; **Continue** lets it run. The core is destroyed about five seconds after AZ-5, as in 1986. A last page lists what changed afterwards.

**The final check** (its own tab) is the course's one scored test:
- 12 questions from every chapter, each answered once, a point each;
- four tasks on the plants, 2 points each: Unit 1's start-up and shutdown, and Unit 2's start-up and ORM tutorials, completed there.

80 % (16 of 20) passes and earns a printable **certificate** with your name. **Start the questions again** clears the answers; completed plant tasks still count.

Each plant's **Learn** screen links every tutorial to the chapters behind it, and to the school itself.

## Grid control centre

**Grid control centre** on the opening screen runs the three units and the grid together: all three full plant models, coupled every step.

- **The grid:**
  - Frequency follows the swing equation on everything that turns: the generators on line and the units.
  - Load follows a weekday profile with noise. Coal is slow and cheap; gas turbines are fast, expensive and take ten minutes to start. Hydro is quick, can start a dead grid, and has a day's water. Wind and solar follow the weather, which does not always follow the forecast.
  - A tie-line to a large neighbour carries power by the angle between the two areas. It trips if overloaded, leaving the area as an island.
  - The area control error is the tie flow off schedule plus the frequency bias. Automatic generation control corrects it on the generators ticked for AGC.
  - Under-frequency load shedding trips 10 % blocks in three stages. Below 94 % frequency the area collapses.
- **The units are the real plants.**
  - Each unit's output feeds the grid. Grid frequency sets each turbine's speed and moves its governor through a 5 % droop.
  - A trip is the plant tripping, and the dispatcher sees the frequency fall.
  - Unit 1 is a 60 Hz machine (1800 rpm) and Unit 2 a 50 Hz one (3000 rpm). On the shared grid each turns at its own rated speed times the grid's frequency per unit; each scenario sets 50 or 60 Hz.
  - Unit 3's Brayton turbine follows the heat and has no governor: it adds inertia but no droop. An 800 MW industrial load came with it, so the area balances as it did with two units.
- **Desks.** **Plant ▾ → Desk** moves a window between the *Dispatcher*, *Unit 1*, *Unit 2* and *Unit 3*, or opens one in a new window (⧉). A unit desk is that plant's own interface, with the grid frequency and the dispatcher's order in its header.
- **Orders.**
  - The dispatcher orders a unit to an output by a time ("Unit 2: 700 MW by 14:30").
  - The unit's crew acknowledges it in the header.
  - An *automatic crew* can follow the orders instead: Unit 1 by its turbine load setpoint, Unit 2 by its reactor power setpoint, Unit 3 by its fusion power setpoint in burn control.
- **Dispatcher screens:**
  - *Dispatch:* a frequency meter and recorder, the area values, every generator with setpoints, starts and AGC, area controls and orders.
  - *One-line:* the area as a diagram. In the retro theme it is a lit wall mimic board.
  - *Forecast:* six hours of load, wind and solar.
  - *Scenarios.*
- **Scenarios:**
  - a morning ramp;
  - a unit trip at the evening peak;
  - a wind collapse;
  - an islanded area;
  - a black start from hydro.

  The dispatcher is scored on frequency (±0.2 Hz), reserve (600 MW spinning), energy not served, and cost against the merit order. Units are scored on following their orders.
- **Crew sessions.** *Dispatcher* is a control area, alongside each unit's own areas (*Unit 1: Reactor and protection*, …). A joiner chooses a desk with `&desk=u1` (or `u2`, `u3`, `grid`) in the join link, or from the Plant menu.
- **Tutorial:** *The dispatcher's job* (Learn & scenarios) goes through frequency, the area control error, starting a gas turbine, an order to a unit, a tie-line schedule and a lost generator, on the live system.
- **Speed** is limited to 20×, because both plant models run together.

## Hidden-fault practice

**Learn & scenarios → Hidden-fault practice** lets the simulator play instructor when you are on your own:

- Run the plant as usual. At a random time, within the window you choose, something goes wrong: a plant fault or, if you allow it, an instrument that starts to lie.
- Nothing shows what it was: the fault list is hidden, and no message names it.
- When you know, pick your diagnosis and press **This is it**, or **Give up** to see the answer.
- You are graded on the diagnosis, how quickly you made it, procedure use and alarm handling.

## Instructor station

**Instructor** (key `I`) is the trainer's screen. In a crew session only the host has it.


- **Malfunctions:**
  - Either one of the plant's faults or an **instrument failure**. A failed instrument reads high, low or frozen ("as is"), drifts, or turns noisy, so a gauge can lie while the plant is fine.
  - The failure shows everywhere the indication does: screens, trends, the header and the procedures' live checks. The plant itself, its protection and its alarms carry on with the true value. The station shows both the reading and the truth.
  - Severity and a ramp time set how far and how fast an instrument fails.
- **Triggers:**
  - now;
  - at a set time;
  - when a reading crosses a value ("when power is above 50 %");
  - when the instructor presses **Trigger**.

  An optional wait runs between the trigger and the malfunction. A malfunction can be cancelled before it happens, or removed afterwards; removing it clears the fault or restores the instrument.
- **Freeze, snapshots and going back:**
  - **Freeze** stops the plant.
  - A snapshot is taken every five simulated minutes, and the last twelve are kept. **Take a snapshot** adds one by hand.
  - **Go back** returns to a snapshot and carries on from there ("let's try that again from before the leak"). Trends restart from that point, and later snapshots are dropped.
- **Lesson plans:**
  - A lesson restarts the plant at its starting state and reads a short briefing to the crew.
  - It arms its malfunctions and gives the instructor notes on what to watch for.
  - Each lesson has *critical tasks* with time limits, such as "trip the reactor by hand within 4 minutes of the break". The plant checks most of them as they happen; the instructor marks the ones only a person can judge.
  - **End lesson and grade** scores the run. Unit 1 has a small LOCA and a pump trip with a frozen pressure gauge; Unit 2 has a loss of main feed and a failed drum level channel.
- **Grading:** a percentage, with the reason for each line:
  - critical tasks met or missed;
  - time to diagnose (from the event to entering the right procedure);
  - procedure use, including marks the plant contradicted;
  - alarm handling (how long priority 1 alarms were left flashing).
- **Field operators:** the instructor plays the people out in the plant.
  - The crew asks with **Ask the field**, under the procedure library.
  - The instructor sends a local action (reset a pump breaker, isolate a stuck valve, repair a failed channel). It takes a realistic time, and the crew hears when it is done.
  - The instructor can also reply with any report ("smell of burning near the switchgear").
- **Debrief timeline:**
  - One time axis with what the instructor inserted, what the plant reported, what each person did (by name in a crew session), procedure steps marked, critical tasks and the field.
  - Filters by kind.
  - **Export text** or **Export JSON** saves the whole record, with the grade. A *crew copy* leaves out the instructor's lines.
- **Instructor log:** what was set up, triggered and removed, with times, plus the instructor's own notes for the debrief.
- **Instructor mode in a crew session** (a rule in the 👥 Crew panel):
  - The host becomes the instructor, and one crew member can be made *shift supervisor*: an operator who may also shelve alarms.
  - The crew's frames carry no fault, malfunction or scenario tags and none of the instructor's messages, and they cannot read those trends.
  - The crew cannot save the plant (a save would show its faults), take snapshots or go back.
  - The crew still sees everything the plant shows, including the false reading of a failed instrument.

## Shared sessions

**👥 Crew** in the header runs the plant with other people, on other computers and networks.

- **Hosting.** Enter your name and press **Start a session**. The plant keeps running in your browser and you are the *shift supervisor*: you alone control time, restarts, saves, scenarios, faults, grid sessions and tutorials. You get a **room code** (like `B5B3-65TD`) and a join link to send. If the relays cannot be reached, invite by hand instead: you send an **invitation code**, they send back a reply code, and you paste it.
- **Joining.** Open the join link, or enter the room code on the opening screen (or paste an invitation code on the join screen). The host lets each person in, as an operator or an observer. The joiner's window shows whichever plant the host is running.
- **Control areas.** The host gives operators areas. Unit 1: *Reactor and protection*, *Primary and chemistry*, *Turbine and feed*. Unit 2: *Reactor and protection* (with rod selection), *Circulation and feed*, *Turbines and steam*. Each area has one holder at a time; everyone sees every screen, and controls outside your areas are greyed out. Any operator may acknowledge alarms and trip the reactor. **Free for all** lets every operator use every control; **Keep the plant at 1×** locks the speed for crew training.
- **Who did what.** Actions go to everyone's event log with a name ("Anna: Reactor trip"). A held button (rods) stays pressed while anyone holds it and is released if its holder drops out.
- **Dropping out and handing over.** Someone who drops out (or reloads) is let straight back in with the same areas: through the room automatically, or with a new invitation code. **Hand over the plant** moves the plant to another person's computer; with a room code everyone, the old host included, follows automatically.

How it works: the host's browser runs the one and only simulation, and each person gets their own port on it over a WebRTC data channel, receiving the same frames a second local window would (ten a second). Nothing is kept in step, so nothing can drift apart. A joiner only sends inputs and commands, which the host checks against their role; they cannot read the host's files.

**Room codes** need no server of your own. The browsers find each other through several public [Nostr](https://nostr.com) relays at once (relay.damus.io, nos.lol, relay.primal.net and nostr.mom by default; editable under **Connection settings**). The relays only pass the one-off connection set-up, as short-lived messages they do not store, encrypted with a key made from the room code; they never see the plant or anyone's network addresses. If one relay is down or drops a message, the others deliver it. **Invitation codes** do the same job by hand, with no relays at all.

**Networks.** Most connections between different home networks work directly. Two people on the *same* network, mobile data, and office or school networks often cannot connect directly; a TURN server, added under **Connection settings** on either side, relays the traffic (some providers have free tiers, pasted as JSON: `[{"urls": "turn:…", "username": "…", "credential": "…"}]`). When a connection fails, the message says which side could not be reached.

## Keyboard shortcuts (both plants)

| Key | Action |
|---|---|
| Space | Pause / resume |
| `[` / `]` | Slower / faster |
| `1`–`9`, `0` | Switch screen |
| `T` | Switch this window between modern and retro |
| `W` / `S` (hold) | Withdraw / insert rods |
| `Shift`+`X` | Manual reactor trip (Unit 2: AZ-5) |
| `A` | Acknowledge alarms |
| `P` / `I` | Procedures / instructor station |
| `M` | Alarm sounds on / off (this window) |
| `H` | Advisor hints on / off |
| `?` | All shortcuts, including the plant's own |

## Development

```bash
npm install
npm run dev            # dev server at http://localhost:5173
npm run check          # lint + typecheck + tests (both plants)
npm run build          # production build in dist/
npm run e2e:session    # two-browser shared-session check for both plants (needs Playwright)
```

### Layout

| Path | Contents |
|---|---|
| `src/engine/` | Model-agnostic runtime: fixed-step engine, history, worker hosts (each loads one plant on demand), multi-window hub, client |
| `src/engine/session/` | Shared sessions: wire format, roles and areas, host and joiner sides, WebRTC, room codes over Nostr |
| `src/sim/water/` | IAPWS-97 water and steam tables (`scripts/gen_water_tables.py` regenerates them) |
| `src/sim/game/` | Plant-agnostic game layer: scenarios, faults, tutorials, advisor, grid mode (used by Unit 2; Unit 1 still has its own in `src/plants/pwr/sim/unit1/`) |
| `src/control/annunciator.ts` | Alarm windows: alert, acknowledge, ringback |
| `src/sim/procedures/` | Procedures as data: conditions, placekeeping, the validator |
| `src/sim/instructor/` | The instructor layer over any plant: malfunctions, triggers, instrument failures |
| `src/sim/grid/` | The grid: generators, load, tie-line, AGC, load shedding, scenarios and scoring |
| `src/plants/grid/` | The grid control centre: both units and the grid in one model, desk views, the dispatcher's screens |
| `src/school/` | Reactor school: chapters as data, the benches model, progress |
| `src/plants/school/` | Reactor school's reading view: overview, cards, checks, comparison, bridges, diagrams |
| `src/plants/index.ts`, `models.ts` | The plant registry: interface definitions and models, each loaded on demand |
| `src/plants/pwr/`, `src/plants/rbmk/` | Each plant's model (`sim/`), controllers, screens and own widgets (`ui/`), crew areas |
| `src/ui/` | The shared shell: modern and retro renderers, screens as data, sounds, crew panel and join screen, the opening screen (`home/`) |
| `tests/shared`, `tests/pwr`, `tests/rbmk` | Vitest |
| `scripts/` | Water-table generator, the two-browser session check, a local Nostr relay for tests |

Screens are described as data (`src/plants/*/ui/screens.ts`) and drawn by either theme. A plant supplies its header settings, screens, crew areas and the renderers for its own widgets (`src/plants/*/ui/def.ts`); everything else is shared.

## Deployment

Pushes to `main` deploy to GitHub Pages through `.github/workflows/pages.yml`. Before the first deploy, enable it once in the repository: **Settings → Pages → Source: GitHub Actions**.

## History

This repository combines two simulators that started separately: Unit 1 (milestones M0–M13, [plan](docs/pwr-plan.md)) and Unit 2 (R0–R12, [plan](docs/rbmk-plan.md)), with both histories kept. What comes next is in [PLAN.md](PLAN.md).
