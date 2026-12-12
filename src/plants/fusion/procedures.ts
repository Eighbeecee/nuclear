/**
 * Unit 3's procedures (C6 stage 4), written for this simulator in the style
 * of the other units' operating instructions, on the plant's own tags and
 * controls.
 */
import type { Procedure } from '../../sim/procedures/types';

const plasmaOn = { tag: 'PLASMA.ON', op: '==', value: true } as const;
const plasmaOff = { tag: 'PLASMA.ON', op: '==', value: false } as const;

export const PROCEDURES: Procedure[] = [
  // ---------------------------------------------------------------- Normal
  {
    id: 'NOP-START',
    title: 'Start-up to burn',
    kind: 'normal',
    summary: 'From standby (field on, no plasma) to a burning plasma with the generator on line.',
    entry: 'The field at 6 T, both refrigerator trains and both circulators running, mitigation and quench protection armed.',
    continuous: [
      { id: 'C1', text: 'Keep the disruptivity below 0.5: back off the nearest limit if it rises.', cond: { tag: 'DISRUPT.INDEX', op: '<', value: 0.5 } },
      { id: 'C2', text: 'Keep the disruption mitigation armed.', cond: { tag: 'PROT.SPI.ARMED', op: '==', value: true } },
    ],
    steps: [
      { id: '1', kind: 'check', text: 'Check the field at 6 T and the coils with a margin above 10 K.', expect: 'Field at 6.00 T; margin above 10 K.', cond: { all: [{ tag: 'MAG.B', op: '>=', value: 5.99 }, { tag: 'MAG.MARGIN', op: '>', value: 10 }] }, rno: 'Energise the field coils (Magnets & cryo) and wait.', refs: ['TF.ON', 'MAG.B', 'MAG.MARGIN'], screen: 'magnets' },
      { id: '2', kind: 'action', text: 'Set the electron-cyclotron heating to 10 MW and press Breakdown.', expect: 'Plasma formed at 0.5 MA.', cond: plasmaOn, rno: 'Check the solenoid flux above 150 Wb and the gyrotrons on.', refs: ['ECRH.P', 'PLASMA.BREAKDOWN'], screen: 'overview' },
      { id: '3', kind: 'action', text: 'At once, raise the current setpoint to 11 MA (ramp 0.2 MA/s). Density control follows the current.', expect: 'Current rising to 11 MA.', cond: { tag: 'PLASMA.IP', op: '>', value: 10.9 }, rno: 'If the plasma faded away, breakdown again and raise the setpoint sooner.', refs: ['IP.SP', 'IP.RATE'], screen: 'overview' },
      { id: '4', kind: 'action', text: 'Seed neon at 20 % before raising the power.', expect: 'Neon above 0.2 %.', cond: { tag: 'PLASMA.FIMP', op: '>', value: 0.2 }, refs: ['SEED.RATE'], screen: 'protection' },
      { id: '5', kind: 'action', text: 'Heating to 40 MW ECRH and 20 MW beams; density setpoint 1.2.', expect: 'H-mode.', cond: { tag: 'PLASMA.MODE', op: '==', value: 'H-mode' }, rno: 'Check the heating units delivering (Heating & CD) and reset any tripped unit.', refs: ['ECRH.P', 'NBI.P', 'DENS.SP'], screen: 'heating' },
      { id: '6', kind: 'action', text: 'Tritium in the fuel to 50 %.', expect: 'Fusion power rising.', cond: { tag: 'FUS.P', op: '>', value: 300 }, refs: ['FUEL.TFRAC'], screen: 'fuel' },
      { id: '7', kind: 'action', text: 'Fuelling to burn control, setpoint 1000 MW.', expect: 'About 1000 MW.', cond: { all: [{ tag: 'FUS.P', op: '>', value: 900 }, { tag: 'FUS.P', op: '<', value: 1100 }] }, refs: ['DENS.MODE', 'BURN.SP'], screen: 'overview' },
      { id: '8', kind: 'action', text: 'Turbine run; when it reaches 3000 rpm, synchronise.', expect: 'Breaker closed; output rising.', cond: { tag: 'TG.BREAKER', op: '==', value: true }, refs: ['TG.RUN', 'GEN.SYNC'], screen: 'plant' },
      { id: '9', kind: 'action', text: 'Raise the burn to the power wanted (2000 MW for full power).', expect: 'Net output positive and rising.', cond: { tag: 'PLANT.NET', op: '>', value: 0 }, refs: ['BURN.SP'], screen: 'overview' },
      { id: '10', kind: 'end', text: 'Burning, on line.' },
    ],
  },
  {
    id: 'NOP-LAND',
    title: 'Ramp-down to a soft landing',
    kind: 'normal',
    summary: 'From a burn to standby without a disruption.',
    entry: 'Any burning plasma.',
    continuous: [{ id: 'C1', text: 'Keep the disruptivity below 0.5.', cond: { tag: 'DISRUPT.INDEX', op: '<', value: 0.5 } }],
    steps: [
      { id: '1', kind: 'action', text: 'Lower the burn setpoint to 500 MW.', expect: 'Fusion power about 500 MW.', cond: { tag: 'FUS.P', op: '<', value: 600 }, refs: ['BURN.SP'], screen: 'overview' },
      { id: '2', kind: 'action', text: 'Fuelling to density control at 1.0 and neon to 5 %, then tritium out of the fuel.', expect: 'Fusion power falling to nothing, no radiative collapse.', cond: { tag: 'FUS.P', op: '<', value: 50 }, rno: 'If the radiation rises past 75 % of the heating, lower the density and the neon further.', refs: ['DENS.MODE', 'DENS.SP', 'SEED.RATE', 'FUEL.TFRAC'], screen: 'fuel' },
      { id: '3', kind: 'action', text: 'Open the generator breaker and stop the turbine.', expect: 'Breaker open.', cond: { tag: 'TG.BREAKER', op: '==', value: false }, refs: ['GEN.SYNC', 'TG.RUN'], screen: 'plant' },
      { id: '4', kind: 'action', text: 'Lower the current setpoint to 0; density control follows the current down.', expect: 'A soft landing.', cond: plasmaOff, rno: 'If the disruptivity rises, lower the density setpoint and the heating.', refs: ['IP.SP'], screen: 'overview' },
      { id: '5', kind: 'action', text: 'Heating off.', expect: 'No heating.', cond: { tag: 'HEAT.PAUX', op: '<', value: 1 }, refs: ['ECRH.P', 'NBI.P'], screen: 'heating' },
      { id: '6', kind: 'end', text: 'Standby: the field on, no plasma; the solenoid recharges.' },
    ],
  },
  // ---------------------------------------------------------------- Emergency
  {
    id: 'EOP-TERM',
    title: 'Response to a plasma termination',
    kind: 'emergency',
    summary: 'After a disruption or a protective termination: make the machine safe, then find the cause.',
    entry: 'Plasma terminated (disruption) alarm.',
    advisor: ['fx-terminated'],
    steps: [
      { id: '1', kind: 'check', text: 'Check the plasma gone and the vessel quiet.', expect: 'No plasma.', cond: plasmaOff, refs: ['PLASMA.ON'], screen: 'overview' },
      { id: '2', kind: 'check', text: 'Check how it ended: mitigated or not.', expect: 'The last disruption mitigated.', cond: { tag: 'WALL.LIFE', op: '>', value: 95 }, rno: 'Record the first-wall damage. Do not restart until the wall has been inspected (an instructor decision).', refs: ['DISRUPT.LAST', 'WALL.LIFE'], screen: 'protection' },
      { id: '3', kind: 'check', text: 'Check the field: at 6 T, or discharging on a quench.', expect: 'At field, no quench.', cond: { all: [{ tag: 'MAG.QUENCH', op: '==', value: false }, { tag: 'MAG.DUMPING', op: '==', value: false }] }, rno: 'Go to AOP-MAGNET.', no: '3a', refs: ['MAG.STATE'], screen: 'magnets' },
      { id: '3a', kind: 'transition', text: 'Magnet event: AOP-MAGNET.', to: { procedure: 'AOP-MAGNET' } },
      { id: '4', kind: 'action', text: 'Heating off; the turbine to the dump (it will trip on low helium temperature).', expect: 'Heating off.', cond: { tag: 'HEAT.PAUX', op: '<', value: 1 }, refs: ['ECRH.P', 'NBI.P'], screen: 'heating' },
      { id: '5', kind: 'action', text: 'Find the cause: the first-out alarm, the last protective action, the last disruption.', expect: 'Cause known.', refs: ['PROT.LAST', 'DISRUPT.LAST'], screen: 'protection' },
      { id: '6', kind: 'end', text: 'Safe. Restart with NOP-START once the cause is cleared.' },
    ],
  },
  // ---------------------------------------------------------------- Abnormal
  {
    id: 'AOP-MAGNET',
    title: 'Loss of coil margin or quench',
    kind: 'abnormal',
    summary: 'Coils warming (a refrigerator train lost, a damaged shield) or a quench.',
    entry: 'Coil margin below 6 K, refrigerator train stopped, or quench.',
    advisor: ['fx-margin'],
    steps: [
      { id: '1', kind: 'decision', text: 'Is a coil quenching or the field discharging?', cond: { any: [{ tag: 'MAG.QUENCH', op: '==', value: true }, { tag: 'MAG.DUMPING', op: '==', value: true }] }, yes: '2', no: '4' },
      { id: '2', kind: 'check', text: 'Check the fast discharge running (quench protection armed).', expect: 'Fast discharge in progress.', cond: { tag: 'MAG.DUMPING', op: '==', value: true }, rno: 'Press TF fast discharge now: an undischarged quench burns the coil.', refs: ['TF.DUMP', 'QP.ARMED'], screen: 'magnets' },
      { id: '3', kind: 'transition', text: 'The plasma ends with the field: EOP-TERM.', to: { procedure: 'EOP-TERM' } },
      { id: '4', kind: 'action', text: 'Lower the fusion power: the neutrons heat the coils. Half power is within one refrigerator train.', expect: 'Hottest coil steady or cooling.', cond: { tag: 'MAG.MARGIN', op: '>', value: 6 }, rno: 'Keep lowering; below 3 K end the plasma (NOP-LAND, or fire the pellets).', refs: ['BURN.SP', 'MAG.MARGIN'], screen: 'magnets' },
      { id: '5', kind: 'action', text: 'Ask the field crew to restore the refrigerator train, if one is lost.', expect: 'Both trains running.', cond: { tag: 'CRYO.CAPACITY', op: '>=', value: 30 }, refs: ['CRYO.A.RUN', 'CRYO.B.RUN'], screen: 'magnets' },
      { id: '6', kind: 'end', text: 'Coils within margin.' },
    ],
  },
  {
    id: 'AOP-BLANKET',
    title: 'Loss of helium circulation',
    kind: 'abnormal',
    summary: 'A helium circulator stopped, or the blanket structure hot.',
    entry: 'Helium circulator stopped, or blanket structure above 680 °C.',
    advisor: ['fx-blanket'],
    steps: [
      { id: '1', kind: 'decision', text: 'Are both circulators stopped?', cond: { tag: 'HE.FLOW', op: '<', value: 1 }, yes: '2', no: '3' },
      { id: '2', kind: 'action', text: 'Fire the shattered pellets: the blanket cannot be cooled.', expect: 'No plasma.', cond: plasmaOff, refs: ['SPI.FIRE'], screen: 'protection', next: '5' },
      { id: '3', kind: 'action', text: 'Lower the fusion power until the blanket structure is below 680 °C (about 1500 MW on one circulator).', expect: 'Blanket below 680 °C.', cond: { tag: 'BLK.T', op: '<', value: 680 }, refs: ['BURN.SP', 'BLK.T'], screen: 'plant' },
      { id: '4', kind: 'action', text: 'Ask the field crew to restart the circulator.', expect: 'Full helium flow.', cond: { tag: 'HE.FLOW', op: '>=', value: 100 }, refs: ['CIRC.1.RUN', 'CIRC.2.RUN'], screen: 'plant' },
      { id: '5', kind: 'end', text: 'The blanket cooled.' },
    ],
  },
  {
    id: 'AOP-TRITIUM',
    title: 'Tritium plant outage',
    kind: 'abnormal',
    summary: 'The tritium plant stopped: the store drains into processing.',
    entry: 'Tritium plant stopped, or tritium store low.',
    advisor: ['fx-tritium'],
    steps: [
      { id: '1', kind: 'check', text: 'Check how long the store lasts at the present fuelling.', expect: 'Store above 200 g.', cond: { tag: 'FUEL.T.STORE', op: '>', value: 200 }, refs: ['FUEL.T.STORE', 'FUEL.T.INJECT'], screen: 'fuel' },
      { id: '2', kind: 'action', text: 'Lower the burn: fuelling falls with it (half power fuels about two-thirds as much).', expect: 'Fuelling reduced.', refs: ['BURN.SP'], screen: 'overview' },
      { id: '3', kind: 'action', text: 'Ask the field crew to restart the tritium plant.', expect: 'Plant running.', cond: { tag: 'FUEL.T.PLANT', op: '==', value: true }, refs: ['TPLANT.RUN'], screen: 'fuel' },
      { id: '4', kind: 'note', text: 'If the store empties, the fuel turns to deuterium and the burn dies away by itself: the plasma survives, the power does not.' },
      { id: '5', kind: 'end', text: 'Tritium plant restored.' },
    ],
  },
];
