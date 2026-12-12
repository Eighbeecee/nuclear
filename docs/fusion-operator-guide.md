# Unit 3 operator guide

Unit 3 is a fictional compact deuterium–tritium tokamak of about 2060: an 11 MA plasma in a 6 T superconducting field, making 2000 MW of fusion power from 60 MW of heating (Q ≈ 33). A helium-cooled lithium–lead blanket turns the neutrons into heat and breeds tritium, and a supercritical-CO₂ Brayton turbine makes about 1060 MWe gross, 800 MWe net. This guide covers the machine, its limits and protection, the normal procedures, and how to respond to the faults in the simulator. The tutorials (Learn & scenarios, key 9) walk through the same procedures with the plant running, and Reactor school's chapter 12 explains the physics.

The physics is simplified, as on Units 1 and 2. Where the model takes a leap to stay operable (one profile shape, a wall-slowed vertical instability, a long-lived solenoid), the code says so. The numbers below are the simulator's own.

## The machine in one paragraph

Sixteen high-temperature superconducting coils at 20 K make the toroidal field around a ring 4 m in radius. The central solenoid acts as a transformer: it breaks the gas down and drives the plasma current up, and its flux runs down unless the plasma carries its own current (bootstrap and driven). Eight gyrotrons (5 MW each) and two neutral beams (10 MW each) heat the plasma and drive current. Pellets and gas fuel it, neon seeding radiates power before it reaches the divertor, and pumps remove the helium ash. The fusion neutrons cross the first wall into the blanket, where they are multiplied, breed tritium from lithium-6, and heat a helium loop. The helium drives the turbine. The tritium plant recovers tritium from the exhaust and the blanket and returns it to the store.

## Key numbers (full power)

| Quantity | Value |
|---|---|
| Fusion power | 2000 MW (400 MW in alphas, 1600 MW in neutrons) |
| Heating | 60 MW (40 MW ECRH, 20 MW beams) |
| Gain Q | about 33 |
| Plasma current | 11 MA, about 87 % non-inductive |
| Temperature | about 15 keV (170 million kelvin) |
| Density | about 80 % of the Greenwald limit |
| βN | about 3.9 (warning 4.2, limit 4.8) |
| q95 | above 3 (warning 3, limit 2.2) |
| Field | 6.0 T on axis; 40 GJ stored in the coils |
| Coil temperature | 20 K; current-sharing temperature about 32 K |
| Blanket helium | 400 °C in, 600 °C out, about 2300 MW |
| Turbine | about 46 % efficient; 1058 MWe gross |
| House load | about 260 MWe |
| Net output | about 800 MWe (engineering gain about 4) |
| Tritium burned | about 12.8 g an hour; bred back at about 1.08 (60 % lithium-6) |

## Screens and keys

| Key | Screen | What it is for |
|---|---|---|
| 1 | Overview | Unit status strip, the cross-section, burn, current and heating, limits, protection |
| 2 | Plasma | Operating envelope, fuelling and exhaust, the power balance, the current and its flux budget |
| 3 | Magnets & cryo | The ring of 16 coils coloured by margin, the field, the two refrigerator trains |
| 4 | Heating & CD | The gyrotrons and beams, one tile each; current drive |
| 5 | Fuel cycle | The tritium ledger: store, processing, blanket, burn and breeding |
| 6 | Blanket & power | Helium loop, circulators, dump valve, turbine-generator, the power flow to the grid |
| 7 | Divertor & protection | Seeding, target temperature, ELMs and RMP, protection and mitigation |
| 8 | Trends | |
| 9 | Learn & scenarios | Tutorials, scenarios, links to Reactor school |
| P | Procedures | |
| G | Grid | Grid mode |

**T** switches between the Glass theme (a modern ISA-101 style control room: grey for normal, colour only for what is abnormal) and the plain modern HMI.

## The limits

A tokamak plasma has no runaway to prevent; it has limits to stay inside. Each feeds the **disruptivity** index on the Overview and the Plasma screen's envelope:

- **Density:** the Greenwald density nG = Ip / (π a²). Above about 90 % the plasma edge cools, radiates and collapses. Density control stays below 85 %; on a ramp-down it looks one particle time ahead, because the limit falls with the current.
- **Pressure:** βN, the plasma pressure against the field and current. Above 4.8 a kink tears the plasma apart.
- **Current:** the safety factor q95. Below 2.2 the field lines close on themselves and the plasma kinks.
- **Radiation:** radiating more than three-quarters of the heating cools the edge and the plasma collapses. Too much neon is as bad as too little.
- **Vertical position:** the elongated plasma is vertically unstable and is held by the vertical controller. Lose it and the plasma drifts into the wall within seconds.

Past a limit the plasma **disrupts**: its thermal energy goes into the wall in about a millisecond and its current in tens of milliseconds. With **mitigation armed**, a predicted disruption is caught by shattered-pellet injection, which spreads the energy as radiation. An **unmitigated** disruption above 8 MA makes a beam of runaway electrons that burns through the first wall and ends the run.

## Protection

The protection system ends the plasma, through the mitigation system, when the machine is at risk:

- **Divertor overheating:** the target above 1500 °C for 2 s. Above 1200 °C it already erodes.
- **Field falling:** below 97 % of full field, or a quench.
- **Blanket overheating:** structure too hot, both circulators lost.

**Quench protection:** a coil whose temperature reaches its current-sharing temperature quenches. The detector fires a **fast discharge** that dumps the field into resistors (time constant 15 s). With quench protection disarmed, 40 GJ goes into one coil and the magnet system is destroyed. After a fast discharge the coils must be switched off and on before they can be energised again.

The heating units trip on their own now and then at full rating (a gyrotron about every 8 hours, a beam every 12). Each needs a reset and 30 s to restart. A turbine trip throws the heat to the dump valve, and the burn carries on.

## Procedures

The procedures panel (P) has the six procedures with placekeeping. The normal ones in outline:

### 1. Cold to standby

1. Cryoplant running, both trains; coils at 20 K.
2. Energise the field coils. They take about five minutes to reach 6 T.
3. Standby: field on, solenoid charged, no plasma.

### 2. Start-up to burn (NOP-START)

Continuously: keep the disruptivity below 0.5, and keep the mitigation armed.

1. Check the field at 6 T and a coil margin above 10 K.
2. ECRH to 10 MW, then **Breakdown**: a plasma forms at 0.5 MA.
3. At once, current setpoint to 11 MA (0.2 MA/s). Density control follows the current.
4. Seed neon at 20 % before raising the power.
5. Heating to 40 MW ECRH and 20 MW beams, density setpoint 1.2: the plasma enters H-mode.
6. Tritium in the fuel to 50 %: fusion power rises.
7. Fuelling to **burn control**, setpoint 1000 MW.
8. Turbine to Run; at 3000 rpm, synchronise. The breaker closes.
9. Raise the burn to the power wanted (2000 MW for full power).

### 3. Ramp-down to a soft landing (NOP-LAND)

1. Burn setpoint to 500 MW.
2. Fuelling back to density control at 1.0 and neon to 5 %, then take the tritium out of the fuel. Hand back to density control *before* the tritium goes: burn control would pump the density up against the limit trying to hold the power.
3. Open the generator breaker and stop the turbine.
4. Current setpoint to 0; density control follows it down.
5. Heating off. Standby: the field stays on and the solenoid recharges.

## Responding to transients

| Event | First indication | Response |
|---|---|---|
| Plasma termination (EOP-TERM) | Plasma terminated, first-out | Check the plasma gone and whether it was mitigated; check the field; heating off; find the cause before restarting |
| Refrigerator train trips (AOP-MAGNET) | Refrigerator train stopped, coil margin falling | Lower the fusion power: half power is within one train. Have the train restored. Below 3 K margin, end the plasma |
| Coil shield damaged | One coil hotter than the rest on the ring | As above: the neutrons heat it in proportion to fusion power |
| Quench (AOP-MAGNET) | TF coil quench, fast discharge | Check the discharge running; if not, press TF fast discharge at once. The plasma ends with the field |
| Gyrotrons arc / beams trip | Heating unit tripped | Reset and restart them; meanwhile the burn holds on alpha heating, but watch the L–H margin |
| Density reads low | Density indications disagree with fusion power | Density control overfuels towards the real limit. Burn control holds the fusion power whatever the density reads: use it |
| ELMs / RMP fails | ELMs unmitigated, divertor spikes | More neon, less power; the divertor erodes above 1200 °C |
| Circulator trips (AOP-BLANKET) | Helium circulator stopped, blanket above 680 °C | Lower the burn to about 1500 MW on one circulator; have it restarted. With both lost, fire the pellets |
| Tritium plant outage (AOP-TRITIUM) | Tritium plant stopped, store falling | Lower the burn to stretch the store; have the plant restarted. An empty store ends the burn, not the plasma |
| Turbine trip | Turbine-generator tripped | The dump valve takes the heat; run up and synchronise again |
| Solenoid running dry | Solenoid flux under 20 minutes | Land the plasma before the flux runs out, or raise the non-inductive current |

## Unit 3 at the grid control centre

In a grid session (Grid control centre on the opening screen) Unit 3 is the third unit, beside Units 1 and 2. **Plant ▾ → Desk** moves a window to its desk: the plant's own screens, with the dispatcher's order and the grid frequency in the header.

- The dispatcher orders Unit 3 in gross MWe like the others. Its **automatic crew** follows an order by putting fuelling in burn control and setting the fusion power to about 1.89 MW per MWe ordered; the turbine follows the heat. A change of a few hundred MW takes about four minutes.
- Unit 3 has the lowest running cost in the area (6 $/MWh), so it sits first in the merit order.
- The Brayton turbine follows the heat and has no governor: Unit 3 gives no droop response to a frequency dip. Units 1 and 2 and the other generators do that.
- An 800 MW industrial load came with Unit 3, so the rest of the area balances as it did with two units. A Unit 3 trip loses about 1060 MW at once.

## Working as a crew

Crew sessions work as on the other units. The host gives people the **Plasma** area (current, shape and protection) and the **Burn** area (fuelling, heating and current drive); anyone at the desk may acknowledge alarms or fire the shattered pellets. The rest of the machine stays with the host. The procedures and field calls are open to all, and the instructor station has two lessons (a refrigerator train lost, a circulator trip), six field actions and solo practice.
