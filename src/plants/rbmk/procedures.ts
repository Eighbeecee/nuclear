/**
 * Unit 2's procedures (C2). Written for this simulator in the style of an
 * RBMK unit's operating instructions, using the plant's own tags and
 * controls. The 1986 test programme follows the published accounts of what
 * the programme required; it is not a copy of the original document.
 */
import type { Procedure } from '../../sim/procedures/types';

const azActive = { tag: 'AZ5.ACTIVE', op: '==', value: true } as const;
const ormOk = { tag: 'ROD.ORM', op: '>=', value: 15 } as const;
const levels = (lo: number, hi: number) =>
  ({ all: [{ tag: 'DRUM.1.LEVEL', op: '>', value: lo }, { tag: 'DRUM.1.LEVEL', op: '<', value: hi }, { tag: 'DRUM.2.LEVEL', op: '>', value: lo }, { tag: 'DRUM.2.LEVEL', op: '<', value: hi }] }) as const;

export const PROCEDURES: Procedure[] = [
  // ---------------------------------------------------------------- Emergency
  {
    id: 'EOP-AZ5',
    title: 'Response to AZ-5',
    kind: 'emergency',
    summary: 'After an emergency shutdown: confirm the rods went in, keep the core cooled and the drums fed, then find the cause.',
    entry: 'AZ-5 actuated, by protection or by hand.',
    advisor: ['az5-reset'],
    continuous: [
      { id: 'C1', text: 'Keep at least two circulation pumps running in each loop.', cond: { all: [{ tag: 'LOOP.1.FLOW', op: '>', value: 1000 }, { tag: 'LOOP.2.FLOW', op: '>', value: 1000 }] } },
      { id: 'C2', text: 'Keep both drum levels on span (20–80 %); start emergency feed if main feed is lost.', cond: levels(20, 80) },
    ],
    steps: [
      { id: '1', kind: 'check', text: 'Check all rods inserting and power falling.', expect: 'AZ-5 lit; power below 2 % within a minute.', cond: { all: [azActive, { tag: 'NI.POWER.PCT', op: '<', value: 2 }] }, rno: 'If power stays up, insert every manual group by hand and keep inserting.', refs: ['AZ5.ACTIVE', 'NI.POWER.PCT'], screen: 'rods' },
      { id: '2', kind: 'check', text: 'Check the turbines unloaded or tripped and drum pressure held by BRU-K.', expect: 'Drum pressure 6.3–7.3 MPa.', cond: { all: [{ tag: 'DRUM.1.PRESS', op: '<', value: 7.3 }, { tag: 'DRUM.2.PRESS', op: '<', value: 7.3 }] }, rno: 'Open BRU-K by hand; if the condenser is not available, BRU-A.', refs: ['BRUK.MODE', 'BRUK.MAN', 'HDR.PRESS'], screen: 'turbines' },
      { id: '3', kind: 'check', text: 'Check circulation: pumps running, loop flow adequate.', expect: 'At least two pumps per loop; no cavitation.', cond: { all: [{ tag: 'LOOP.1.FLOW', op: '>', value: 1000 }, { tag: 'LOOP.2.FLOW', op: '>', value: 1000 }, { tag: 'LOOP.1.CAV', op: '>', value: 0 }, { tag: 'LOOP.2.CAV', op: '>', value: 0 }] }, rno: 'Start the standby pumps (4 and 8). If suction margin is negative, reduce pump flow with the valves.', refs: ['MCP.4.RUN', 'MCP.8.RUN'], screen: 'circulation' },
      { id: '4', kind: 'check', text: 'Check the drums fed.', expect: 'Both drum levels between 20 and 80 % and recovering towards 50 %.', cond: levels(20, 80), rno: 'Start emergency feed (Run) and take the feed valves to manual if needed.', refs: ['EFW.MODE', 'FW.1.MODE', 'FW.2.MODE'], screen: 'circulation' },
      { id: '5', kind: 'decision', text: 'Is ECCS injecting?', cond: { tag: 'ECCS.ACTIVE', op: '==', value: true }, yes: '5a', no: '6', refs: ['ECCS.ACTIVE'] },
      { id: '5a', kind: 'note', text: 'ECCS means a break or a lost drum: leave it running until the drum levels and pressures say otherwise. Do not block it.', next: '6' },
      { id: '6', kind: 'action', text: 'Find the cause (AZ-5 cause, first-out alarm). Do not reset AZ-5 until it is cleared.', expect: 'Cause known.', refs: ['AZ5.CAUSE'], screen: 'protection' },
      { id: '7', kind: 'note', text: 'Xenon now builds for about 9 hours and eats the reactivity margin. A restart must wait for a margin at or above the limit, measured, not estimated.' },
      { id: '8', kind: 'action', text: 'Reset AZ-5 and cock the emergency rods.', expect: 'AZ-5 clear; emergency rods cocked.', cond: { all: [{ tag: 'AZ5.ACTIVE', op: '==', value: false }, { tag: 'AZ.COCKED', op: '==', value: true }] }, refs: ['AZ5.RESET', 'AZ.COCK'], screen: 'protection' },
      { id: '9', kind: 'end', text: 'Reactor shut down and cooled. Restart with NOP-1 when the margin allows.' },
    ],
  },
  // ---------------------------------------------------------------- Abnormal
  {
    id: 'AOP-MCP',
    title: 'Main circulation pump trip',
    kind: 'abnormal',
    summary: 'A circulation pump stops: the regulator steps power back; start the standby pump in that loop.',
    entry: 'Main circulation pump tripped alarm, or power reduction in progress.',
    advisor: ['stepback', 'cavitation'],
    steps: [
      { id: '1', kind: 'check', text: 'Check the power reduction (stepback) acting, or the reactor shut down.', expect: 'Power falling towards the stepback target, or AZ-5.', cond: { any: [{ tag: 'STEPBACK.ACTIVE', op: '==', value: true }, azActive, { tag: 'NI.POWER.PCT', op: '<', value: 60 }] }, rno: 'Reduce power by hand with the regulator setpoint to 50 %.', refs: ['STEPBACK.ACTIVE', 'REG.SP'], screen: 'reactor' },
      { id: '2', kind: 'decision', text: 'Has AZ-5 actuated?', cond: azActive, yes: '2a', no: '3' },
      { id: '2a', kind: 'transition', text: 'Go to EOP-AZ5.', to: { procedure: 'EOP-AZ5' } },
      { id: '3', kind: 'action', text: 'Start the standby pump in the affected loop (pump 4 on loop 1, pump 8 on loop 2).', expect: 'Three pumps running in each loop.', refs: ['MCP.4.RUN', 'MCP.8.RUN'], screen: 'circulation' },
      { id: '4', kind: 'check', text: 'Check loop flows and suction margins.', expect: 'Both loops above 70 % of rated flow; suction margin above zero.', cond: { all: [{ tag: 'LOOP.1.CAV', op: '>', value: 0 }, { tag: 'LOOP.2.CAV', op: '>', value: 0 }] }, rno: 'Throttle the pump valves to restore the suction margin.', refs: ['LOOP.1.CAV', 'LOOP.2.CAV'], screen: 'circulation' },
      { id: '5', kind: 'end', text: 'Circulation restored. Raise power again only with the margin checked.' },
    ],
  },
  {
    id: 'AOP-ORM',
    title: 'Low operational reactivity margin',
    kind: 'abnormal',
    summary: 'The margin (rods’ worth still in the core) is below its limit: the reactor may not be controllable after a disturbance.',
    entry: 'Operational reactivity margin low alarm.',
    advisor: ['orm-low', 'orm-falling'],
    steps: [
      { id: '1', kind: 'action', text: 'Request a fresh margin from SKALA.', expect: 'A new ORM within minutes.', refs: ['ORM.REQUEST', 'ROD.ORM'], screen: 'rods' },
      { id: '2', kind: 'check', text: 'Check the margin at or above the limit for this core.', expect: 'ORM at least the limit shown (15 rods for the 1986 core, 30 for the upgraded one).', cond: ormOk, rno: 'Below the limit: do not raise or lower power; go on to decide whether the reactor may stay at power.', no: '3', refs: ['ROD.ORM', 'ROD.ORM.LIMIT'] },
      { id: '2b', kind: 'end', text: 'Margin restored: carry on, and keep checking it every 15 minutes.' },
      { id: '3', kind: 'decision', text: 'Is the margin below 15 rods?', cond: { tag: 'ROD.ORM', op: '<', value: 15 }, yes: '4', no: '3a', refs: ['ROD.ORM'] },
      { id: '3a', kind: 'action', text: 'Margin between 15 rods and the limit: no further power reductions; insert rods only as xenon allows; plan for the xenon to burn out.', expect: 'Margin stable or rising.', next: '1' },
      { id: '4', kind: 'action', text: 'Below 15 rods the reactor must be shut down: press AZ-5.', expect: 'AZ-5 lit.', cond: azActive, refs: ['AZ5.MANUAL'], screen: 'protection' },
      { id: '5', kind: 'transition', text: 'Go to EOP-AZ5.', to: { procedure: 'EOP-AZ5' } },
    ],
  },
  {
    id: 'AOP-DRUM',
    title: 'Drum level deviation',
    kind: 'abnormal',
    summary: 'A drum level leaves its band: find out whether the feed, the steam or the instrument is wrong.',
    entry: 'Loop drum level abnormal alarm.',
    advisor: ['drum-level'],
    steps: [
      { id: '1', kind: 'check', text: 'Compare the two loops’ levels and feed flows. A level that moves alone with no change in feed or steam is an instrument fault.', expect: 'Levels and flows agree.', cond: levels(35, 65), rno: 'Take the affected loop’s feed control to manual and hold feed equal to steam flow.', refs: ['DRUM.1.LEVEL', 'DRUM.2.LEVEL', 'FW.1.FLOW', 'FW.2.FLOW'], screen: 'circulation' },
      { id: '2', kind: 'check', text: 'Check main feed pumps running.', expect: 'Feed flow about equal to steam flow in each loop.', cond: { all: [{ tag: 'FW.1.FLOW', op: '>', value: 50 }, { tag: 'FW.2.FLOW', op: '>', value: 50 }] }, rno: 'Start the main feed pumps; if they will not run, start emergency feed and reduce power to what it can carry.', refs: ['MFP.RUN', 'EFW.MODE'], screen: 'circulation' },
      { id: '3', kind: 'check', text: 'Check the levels returning to 50 %.', expect: 'Both levels between 35 and 65 %.', cond: levels(35, 65), rno: 'Keep feeding by hand. A level below 20 % or above 80 % trips the reactor (AZ-5).', no: '1' },
      { id: '4', kind: 'end', text: 'Levels back in band. Return feed control to automatic.' },
    ],
  },
  // ---------------------------------------------------------------- Normal
  {
    id: 'NOP-1',
    title: 'Reactor start-up to minimum controllable power',
    kind: 'normal',
    summary: 'From hot standby to a critical reactor at about 1 % power, with the margin checked before and after.',
    entry: 'Hot standby, AZ-5 reset.',
    continuous: [{ id: 'C1', text: 'If the period is shorter than 60 s, stop withdrawing rods.', cond: { any: [{ tag: 'NI.PERIOD.S', op: '>', value: 60 }, { tag: 'NI.PERIOD.S', op: '<', value: 0 }] } }],
    steps: [
      { id: '1', kind: 'check', text: 'Check circulation: three pumps per loop, drum levels about 50 %.', expect: 'Loop flows steady; levels 40–60 %.', cond: levels(40, 60), rno: 'Establish circulation and levels first.', screen: 'circulation' },
      { id: '2', kind: 'check', text: 'Check AZ-5 reset and the emergency rods cocked.', expect: 'Both.', cond: { all: [{ tag: 'AZ5.ACTIVE', op: '==', value: false }, { tag: 'AZ.COCKED', op: '==', value: true }] }, rno: 'Reset AZ-5 and cock the emergency rods.', refs: ['AZ5.RESET', 'AZ.COCK'], screen: 'protection' },
      { id: '3', kind: 'check', text: 'Request and check the margin.', expect: 'ORM at or above the limit.', cond: ormOk, rno: 'Do not start up: wait for xenon to decay until the margin allows.', no: '3a', next: '4', refs: ['ORM.REQUEST', 'ROD.ORM'], screen: 'rods' },
      { id: '3a', kind: 'end', text: 'Start-up not permitted: margin too low.' },
      { id: '4', kind: 'action', text: 'Withdraw the manual groups one at a time, watching the period; once power has risen about fourfold, switch to a few selected rods.', expect: 'Power rising with a period longer than 60 s.', refs: ['ROD.GROUP', 'ROD.OUT', 'NI.PERIOD.S'], screen: 'rods' },
      { id: '5', kind: 'check', text: 'Check the reactor critical and power near 1 %.', expect: 'Power 0.5–2 %, period steady.', cond: { all: [{ tag: 'NI.POWER.PCT', op: '>', value: 0.5 }, { tag: 'NI.POWER.PCT', op: '<', value: 2 }] }, rno: 'Continue withdrawing slowly.', no: '4' },
      { id: '6', kind: 'action', text: 'Put the local regulator (LAR) in service at the present power.', expect: 'Power regulator: LAR.', refs: ['REG.MODE'], screen: 'reactor' },
      { id: '7', kind: 'end', text: 'At minimum controllable power. Continue with power ascension and a turbine on line.' },
    ],
  },
  {
    id: 'NOP-2',
    title: 'Power ascension on one turbine',
    kind: 'normal',
    summary: 'From minimum controllable power to half power: a turbine on line, the regulator in charge, the margin watched.',
    entry: 'Critical at about 1 % power (after NOP-1).',
    continuous: [{ id: 'C1', text: 'Keep the margin at or above the limit; check it after every large rod movement.', cond: { tag: 'ROD.ORM', op: '>=', value: 15 } }],
    steps: [
      { id: '1', kind: 'action', text: 'Latch turbine 1 and synchronise it.', expect: 'TG 1 on line.', cond: { tag: 'TG.1.ONLINE', op: '==', value: true }, refs: ['TG.1.LATCH', 'TG.1.SYNC'], screen: 'turbines' },
      { id: '2', kind: 'action', text: 'Pressure regulator to Turbines: the governor valves hold drum pressure and BRU-K closes.', expect: 'BRU-K closed.', cond: { tag: 'BRUK.POS', op: '<', value: 2 }, refs: ['PRESS.MODE', 'BRUK.POS'], screen: 'turbines' },
      { id: '3', kind: 'action', text: 'Withdraw manual groups a little at a time to about 20 %, letting the period settle between pulls.', expect: 'Power about 20 %.', cond: { tag: 'NI.POWER.PCT', op: '>', value: 15 }, refs: ['ROD.GROUP', 'ROD.OUT'], screen: 'rods' },
      { id: '4', kind: 'action', text: 'Set the power setpoint to the present power and put the regulator in LAR.', expect: 'Regulator: LAR.', refs: ['REG.SP', 'REG.MODE'], screen: 'reactor' },
      { id: '5', kind: 'action', text: 'Raise the setpoint to 1600 MW; the regulator ramps at the ramp rate.', expect: 'About 1600 MW.', cond: { tag: 'NI.POWER.MW', op: '>', value: 1500 }, refs: ['REG.SP'], screen: 'reactor' },
      { id: '6', kind: 'check', text: 'Request and check the margin.', expect: 'ORM at or above the limit.', cond: { tag: 'ROD.ORM', op: '>=', value: 15 }, rno: 'Stop: go to AOP-ORM.', no: '6a', next: '7', refs: ['ORM.REQUEST', 'ROD.ORM'] },
      { id: '6a', kind: 'transition', text: 'Go to AOP-ORM.', to: { procedure: 'AOP-ORM' } },
      { id: '7', kind: 'end', text: 'Half power on one turbine. Roll turbine 2 the same way before going higher.' },
    ],
  },
  {
    id: 'NOP-3',
    title: 'Shutdown to hot standby',
    kind: 'normal',
    summary: 'From power down to hot standby: regulator down, BRU-K holding pressure, rods in, turbines off.',
    entry: 'At power.',
    steps: [
      { id: '1', kind: 'action', text: 'Lower the power setpoint to 1000 MW; the turbines follow.', expect: 'About 1000 MW.', cond: { tag: 'NI.POWER.MW', op: '<', value: 1100 }, refs: ['REG.SP'], screen: 'reactor' },
      { id: '2', kind: 'action', text: 'Pressure regulator to BRU-K.', expect: 'BRU-K holding drum pressure.', refs: ['PRESS.MODE'], screen: 'turbines' },
      { id: '3', kind: 'action', text: 'Regulator Off; insert manual groups until power is below 10 %.', expect: 'Below 10 %.', cond: { tag: 'NI.POWER.PCT', op: '<', value: 10 }, refs: ['REG.MODE', 'ROD.GROUP', 'ROD.IN'], screen: 'rods' },
      { id: '4', kind: 'action', text: 'Trip both turbines. BRU-K takes all the steam.', expect: 'Both turbines off line.', cond: { all: [{ tag: 'TG.1.ONLINE', op: '==', value: false }, { tag: 'TG.2.ONLINE', op: '==', value: false }] }, refs: ['TG.1.TRIP', 'TG.2.TRIP'], screen: 'turbines' },
      { id: '5', kind: 'action', text: 'Insert the remaining groups (or, in the upgraded core, AZ-5) until power is below 0.1 %.', expect: 'Shut down.', cond: { tag: 'NI.POWER.PCT', op: '<', value: 0.1 }, refs: ['ROD.IN'], screen: 'rods' },
      { id: '6', kind: 'end', text: 'Hot standby, pressure held by BRU-K.' },
    ],
  },
  // ---------------------------------------------------------------- Test
  {
    id: 'TEST-1986',
    title: 'Turbine rundown test programme (April 1986)',
    kind: 'test',
    summary: 'The test the night shift ran: can a coasting-down turbine power the circulation pumps until the diesels start? The live checks show which of the programme’s conditions held that night.',
    entry: 'The 26 April 1986 scenario. Work through it before pressing anything: a red cross is a condition the programme or the operating rules required that is not met.',
    steps: [
      { id: '1', kind: 'check', text: 'Reactor at 700–1000 MW thermal for the test.', expect: 'Power within the programme’s range.', cond: { all: [{ tag: 'NI.POWER.MW', op: '>=', value: 700 }, { tag: 'NI.POWER.MW', op: '<=', value: 1000 }] }, rno: 'That night power had fallen to about 30 MW and was brought back only to about 200 MW. The programme’s range was not met.', refs: ['NI.POWER.MW'], screen: 'reactor' },
      { id: '2', kind: 'check', text: 'Operational reactivity margin at least 15 rods (the operating rules’ absolute minimum).', expect: 'ORM ≥ 15.', cond: ormOk, rno: 'The margin was about 7 rods: the rules required the reactor to be shut down.', refs: ['ROD.ORM'], screen: 'rods' },
      { id: '3', kind: 'check', text: 'No more than eight circulation pumps running, with flow within limits.', expect: 'Pump suction margin positive in both loops.', cond: { all: [{ tag: 'LOOP.1.CAV', op: '>', value: 0 }, { tag: 'LOOP.2.CAV', op: '>', value: 0 }] }, rno: 'All eight pumps ran at low power: very high flow, water close to boiling at the core inlet, and little margin.', refs: ['LOOP.1.CAV', 'LOOP.2.CAV'], screen: 'circulation' },
      { id: '4', kind: 'note', text: 'Per the programme, the emergency core cooling system was blocked for the test, and the trips on loss of both turbines and on drum level were blocked so the test could be repeated. (These blocks are set in this scenario.)' },
      { id: '5', kind: 'decision', text: 'Do the margin and power allow the test to go ahead?', cond: { all: [ormOk, { tag: 'NI.POWER.MW', op: '>=', value: 700 }] }, yes: '6', no: '5a' },
      { id: '5a', kind: 'action', text: 'They do not. The safe action: insert the manual groups one at a time and shut the reactor down without the test.', expect: 'Power below 1 % with rods inserted by group.', cond: { tag: 'NI.POWER.PCT', op: '<', value: 1 }, refs: ['ROD.GROUP', 'ROD.IN'], screen: 'rods', next: '9' },
      { id: '6', kind: 'action', text: 'Close turbine 2’s stop valves (trip TG 2) and record the rundown of the four pumps on its bus.', expect: 'TG 2 coasting down; four pumps slowing with it.', refs: ['TG.2.TRIP'], screen: 'turbines' },
      { id: '7', kind: 'action', text: 'At the end of the rundown, press AZ-5 to shut the reactor down.', expect: 'Rods inserting.', cond: azActive, refs: ['AZ5.MANUAL'], screen: 'protection' },
      { id: '8', kind: 'note', text: 'With the 1986 core, a margin this low and the coolant near boiling, the first seconds of AZ-5 added reactivity (the positive scram effect) at the bottom of the core. See the scenario’s debrief.' },
      { id: '9', kind: 'end', text: 'End of the programme.' },
    ],
  },
];
