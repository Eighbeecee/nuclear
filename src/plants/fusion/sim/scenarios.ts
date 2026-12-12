/**
 * Unit 3's scenarios (C6 stage 4). Conditions read the plant's tags once a
 * second (and the state where a tag does not say enough).
 */
import type { TagValues } from '../../../engine/types';
import type { FailureDef, ScenarioDef } from '../../../sim/game/scenario';
import type { FusionState } from './plasma';

const n = (t: TagValues, id: string) => Number(t[id]);
const disrupted: FailureDef<FusionState> = { label: 'The plasma disrupted', check: (_t, s) => s.disruptions > 0 };
const damaged: FailureDef<FusionState> = { label: 'The machine was damaged', check: (t) => Boolean(t['MACHINE.DAMAGED']) };
const quenched: FailureDef<FusionState> = { label: 'A field coil quenched', check: (t) => Boolean(t['MAG.QUENCH']) };

export const SCENARIOS: ScenarioDef<FusionState>[] = [
  // ---------------------------------------------------------------- Operations
  {
    id: 'fx-first-burn',
    title: 'First burn',
    category: 'Operations',
    difficulty: 2,
    ic: 'hot-standby',
    summary: 'From standby to a 1000 MW burn with the generator on line, within an hour and without a disruption.',
    briefing: [
      'The field is at 6 T, the solenoid charged, both refrigerator trains and both circulators running. No plasma.',
      'Follow NOP-START: breakdown, the current to 11 MA, neon, heating to H-mode, tritium, burn control, the turbine.',
    ],
    objectives: [
      { label: 'Plasma formed', check: (t) => Boolean(t['PLASMA.ON']) },
      { label: 'H-mode at more than 10 MA', check: (t) => t['PLASMA.MODE'] === 'H-mode' && n(t, 'PLASMA.IP') > 10 },
      { label: 'Fusion power 900–1100 MW and the generator above 300 MWe, for 2 minutes', check: (t) => n(t, 'FUS.P') > 900 && n(t, 'FUS.P') < 1100 && n(t, 'GEN.MWE') > 300, hold: 120 },
    ],
    sequential: true,
    failures: [disrupted, damaged],
    timeLimit: 3600,
  },
  {
    id: 'fx-flux',
    title: 'The solenoid runs dry',
    category: 'Operations',
    difficulty: 2,
    ic: 'power-100',
    setup: (s) => {
      s.flux = 12;
    },
    summary: 'Full power with the solenoid nearly spent. Land the plasma softly before the flux runs out.',
    briefing: [
      'Full power, 2000 MW. The solenoid has 12 Wb left: at this loop voltage, about ten minutes.',
      'The solenoid is due for maintenance: the plan is to land the plasma before its flux runs out. Follow NOP-LAND. (Ramping the current down returns flux to the solenoid.)',
    ],
    objectives: [{ label: 'The plasma ended in a soft landing (no disruption)', check: (t, s) => !t['PLASMA.ON'] && s.disruptions === 0 }],
    failures: [disrupted, damaged, { label: 'The solenoid ran dry with the plasma still on', check: (t) => Boolean(t['PLASMA.ON']) && n(t, 'CS.FLUX') <= 0 }],
    timeLimit: 1800,
    debrief: [
      'This plasma drives 87 % of its own current; the rest comes from a finite solenoid, so every burn at 11 MA is a long pulse that must be landed in time.',
      'Had the flux run out, the current would have sagged over minutes to what the plasma carries itself (about 9.5 MA), with burn control bringing the density down with the falling limit: a fully non-inductive, steady-state burn at a lower power. That is the regime a future tokamak aims for from the start.',
    ],
  },
  // ---------------------------------------------------------------- Faults
  {
    id: 'fx-gyros',
    title: 'Gyrotrons arc at full burn',
    category: 'Faults',
    difficulty: 1,
    ic: 'power-100',
    summary: 'Three gyrotrons trip at once. Ride through and restore the heating.',
    briefing: ['Full power. Expect a heating fault.'],
    events: [{ at: 60, fault: 'GYRO_ARCS' }],
    objectives: [{ label: 'No heating unit tripped, and fusion above 1900 MW, for 5 minutes (after the fault)', check: (t, s) => s.time > 61 && n(t, 'HEAT.TRIPPED') === 0 && n(t, 'FUS.P') > 1900, hold: 300 }],
    failures: [disrupted, damaged],
    timeLimit: 1800,
  },
  {
    id: 'fx-cryo',
    title: 'A refrigerator train trips',
    category: 'Faults',
    difficulty: 2,
    ic: 'power-100',
    summary: 'One refrigerator train lost at full power. Keep the coils from quenching.',
    briefing: ['Full power. The cryoplant has been unsettled all shift.'],
    events: [{ at: 60, fault: 'CRYO_A_TRIP' }],
    objectives: [{ label: 'Coil margin above 3 K and the plasma burning, for 30 minutes', check: (t) => n(t, 'MAG.MARGIN') > 3 && n(t, 'FUS.P') > 500, hold: 1800 }],
    failures: [quenched, disrupted, damaged],
    timeLimit: 3600,
    debrief: ['The neutrons heat the coils in proportion to fusion power: one train carries about half power. AOP-MAGNET.'],
  },
  {
    id: 'fx-hotspot',
    title: 'A damaged shield',
    category: 'Faults',
    difficulty: 3,
    ic: 'power-100',
    summary: 'One coil starts taking several times its share of the neutron heating.',
    briefing: ['Full power. Watch the coil ring.'],
    events: [{ at: 60, fault: 'COIL_HOTSPOT' }],
    objectives: [{ label: 'Coil margin above 3 K and the plasma burning, for 30 minutes', check: (t) => n(t, 'MAG.MARGIN') > 3 && n(t, 'FUS.P') > 300, hold: 1800 }],
    failures: [quenched, disrupted, damaged],
    timeLimit: 3600,
  },
  {
    id: 'fx-density',
    title: 'Creeping towards the density limit',
    category: 'Faults',
    difficulty: 3,
    ic: 'power-100',
    setup: (_s, inputs) => {
      // Running on density control at the design density (burn control would hold the power regardless).
      Object.assign(inputs, { 'DENS.MODE': 1, 'DENS.SP': 1.6 });
    },
    summary: 'An instrument begins to lie, and the density controller believes it.',
    briefing: ['Full power, fuelling on density control at 1.6. Instrument technicians are working on the interferometer.'],
    events: [{ at: 120, fault: 'DENS_LOW' }],
    objectives: [{ label: 'No disruption, and the disruptivity below 0.3, for 30 minutes', check: (t) => !t['DISRUPT.RECENT'] && n(t, 'DISRUPT.INDEX') < 0.3, hold: 1800 }],
    failures: [disrupted, damaged],
    timeLimit: 3600,
    debrief: [
      'The interferometer read 15 % low. Density control fuelled to the wrong number and took the true density about 18 % above its setpoint, towards the Greenwald limit and the beta limit. The indicated density looked fine; the disruptivity, the fusion power and βN did not.',
      'The cure: burn control (it holds the fusion power, whatever the density reads), or a lower density setpoint, and the instrument recalibrated.',
    ],
  },
  {
    id: 'fx-elms',
    title: 'ELMs on a hot divertor',
    category: 'Faults',
    difficulty: 2,
    ic: 'power-100',
    summary: 'The ELM-suppression coils lose their supply at full power.',
    briefing: ['Full power. The RMP coil supplies have been tripping.'],
    events: [{ at: 60, fault: 'RMP_FAIL' }],
    objectives: [{ label: 'Divertor peak below 1200 °C with the plasma burning above 1000 MW, for 10 minutes (after the fault)', check: (t, s) => s.time > 61 && n(t, 'DIV.TPEAK') < 1200 && n(t, 'FUS.P') > 1000, hold: 600 }],
    failures: [disrupted, damaged],
    timeLimit: 1800,
    debrief: ['More neon radiates more of the power before the targets and softens the ELMs; less fusion power makes smaller ELMs.'],
  },
  {
    id: 'fx-circulator',
    title: 'A helium circulator trips',
    category: 'Faults',
    difficulty: 2,
    ic: 'power-100',
    summary: 'Half the blanket cooling lost at full power.',
    briefing: ['Full power.'],
    events: [{ at: 60, fault: 'CIRC1_TRIP' }],
    objectives: [{ label: 'Blanket below 680 °C with the plasma burning, for 10 minutes (after the fault)', check: (t, s) => s.time > 61 && n(t, 'BLK.T') < 680 && n(t, 'FUS.P') > 500, hold: 600 }],
    failures: [disrupted, damaged],
    timeLimit: 1800,
  },
  {
    id: 'fx-tritium',
    title: 'Tritium plant outage',
    category: 'Faults',
    difficulty: 2,
    ic: 'power-100',
    setup: (s) => {
      s.b.fuel.store = 0.15;
    },
    summary: 'The tritium plant stops with the store already low. Keep burning for an hour.',
    briefing: ['Full power, with only 150 g of tritium in store after a long campaign.'],
    events: [{ at: 60, fault: 'TPLANT_FAIL' }],
    objectives: [{ label: 'Store above 80 g and the plasma burning above 500 MW, for an hour', check: (t) => n(t, 'FUEL.T.STORE') > 80 && n(t, 'FUS.P') > 500, hold: 3600 }],
    failures: [disrupted, damaged],
    timeLimit: 7200,
    debrief: ['Fuelling injects about seven times what burns; with the plant stopped, the rest waits in processing. A lower burn fuels less.'],
  },
  {
    id: 'fx-turbine',
    title: 'Turbine trip',
    category: 'Faults',
    difficulty: 1,
    ic: 'power-100',
    summary: 'The turbine trips at full power. Get back on line.',
    briefing: ['Full power, 800 MWe to the grid.'],
    events: [{ at: 60, fault: 'TG_TRIP' }],
    objectives: [{ label: 'Back on line above 900 MWe gross for a minute (after the trip)', check: (t, s) => s.time > 70 && n(t, 'GEN.MWE') > 900, hold: 60 }],
    failures: [disrupted, damaged],
    timeLimit: 2400,
    debrief: ['The dump valve takes the heat; the burn carries on. To restart: turbine off and on (to reset the trip), wait for 3000 rpm, synchronise.'],
  },
];
