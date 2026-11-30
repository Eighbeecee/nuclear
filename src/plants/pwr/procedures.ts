/**
 * Unit 1's procedures (C2). Written for this simulator in the style of a
 * two-loop PWR's emergency, abnormal and normal procedures, using the plant's
 * own tags and controls. Not copied from any real plant's procedures.
 */
import type { Procedure } from '../../sim/procedures/types';

const tripped = { tag: 'RPS.TRIPPED', op: '==', value: true } as const;
const subcooled = { tag: 'CORE.SUBCOOLING', op: '>=', value: 15 } as const;
const heatSink = { any: [{ tag: 'SG.1.NR', op: '>', value: 10 }, { tag: 'SG.2.NR', op: '>', value: 10 }, { tag: 'SG.1.AFW', op: '>', value: 10 }, { tag: 'SG.2.AFW', op: '>', value: 10 }] } as const;

export const PROCEDURES: Procedure[] = [
  // ---------------------------------------------------------------- Emergency
  {
    id: 'E-0',
    title: 'Reactor trip or safety injection',
    kind: 'emergency',
    summary: 'The first procedure after any reactor trip or safety injection: confirm the automatic actions, then diagnose.',
    entry: 'Reactor trip, or safety injection actuated.',
    advisor: ['trip', 'si'],
    continuous: [
      { id: 'C1', text: 'If subcooling falls below 15 K with SI flowing, stop both reactor coolant pumps.', cond: { any: [subcooled, { tag: 'ESF.SI.FLOW', op: '<', value: 1 }] } },
      { id: 'C2', text: 'If both steam generators are below 10 % narrow range with no AFW flow, go to FR-H.1.', cond: heatSink },
    ],
    steps: [
      { id: '1', kind: 'check', text: 'Verify the reactor is tripped.', expect: 'Trip breakers open; power range below 5 % and falling.', cond: { all: [tripped, { tag: 'NI.PR.PCT', op: '<', value: 5 }] }, rno: 'Trip the reactor by hand (Shift+X). If power stays above 5 %, go to FR-S.1.', no: '1a', next: '2', refs: ['RPS.MANUAL_TRIP', 'NI.PR.PCT'], screen: 'protection' },
      { id: '1a', kind: 'transition', text: 'Reactor not subcritical: go to FR-S.1.', to: { procedure: 'FR-S.1' } },
      { id: '2', kind: 'check', text: 'Verify the turbine is tripped.', expect: 'Generator breaker open; turbine tripped.', cond: { tag: 'GEN.BREAKER', op: '==', value: false }, rno: 'Trip the turbine by hand.', refs: ['TURB.TRIP', 'GEN.BREAKER'], screen: 'secondary' },
      { id: '3', kind: 'decision', text: 'Is safety injection actuated?', expect: 'SI ACTIVE in the header.', cond: { tag: 'ESF.SI.ACTIVE', op: '==', value: true }, yes: '4', no: '3a', refs: ['ESF.SI.ACTIVE'] },
      { id: '3a', kind: 'decision', text: 'Is SI required? (pressurizer pressure below 12.5 MPa, or subcooling below 15 K)', cond: { any: [{ tag: 'PZR.PRESS', op: '<', value: 12.5 }, { tag: 'CORE.SUBCOOLING', op: '<', value: 15 }] }, yes: '3b', no: '3c', refs: ['PZR.PRESS', 'CORE.SUBCOOLING'] },
      { id: '3b', kind: 'action', text: 'Actuate safety injection by hand.', expect: 'SI ACTIVE; SI flow once pressure is low enough.', cond: { tag: 'ESF.SI.ACTIVE', op: '==', value: true }, refs: ['ESF.SI.MANUAL'], screen: 'protection', next: '4' },
      { id: '3c', kind: 'transition', text: 'SI not needed: go to ES-0.1, reactor trip response.', to: { procedure: 'ES-0.1' } },
      { id: '4', kind: 'check', text: 'Verify feedwater isolation and AFW running.', expect: 'Feedwater isolated; AFW pumps running.', cond: { all: [{ tag: 'FW.ISOLATED', op: '==', value: true }, { tag: 'AFW.RUNNING', op: '==', value: true }] }, rno: 'Start AFW by hand (Auxiliary feedwater: Run). If AFW will not run, go to FR-H.1 when both SG levels are below 10 %.', refs: ['AFW.MODE', 'AFW.RUNNING'], screen: 'secondary' },
      { id: '5', kind: 'check', text: 'Check SI flow if pressure is below the SI pumps’ head.', expect: 'SI flow above zero once pressurizer pressure is below about 12 MPa.', cond: { any: [{ tag: 'ESF.SI.FLOW', op: '>', value: 0.5 }, { tag: 'PZR.PRESS', op: '>', value: 12 }] }, rno: 'Check the SI pumps and that SI is not blocked.', refs: ['ESF.SI.FLOW', 'ESF.SI.BLOCKED'], screen: 'protection' },
      { id: '6', kind: 'check', text: 'Check the PORVs closed.', expect: 'Both PORVs closed (unless pressure is above their setpoint).', cond: { tag: 'PZR.PORV.OPEN', op: '==', value: false }, rno: 'Close the PORVs by hand; if one will not close, close its block valve.', refs: ['PZR.PORV', 'PZR.BLOCK'], screen: 'primary' },
      { id: '7', kind: 'decision', text: 'Is a steam generator tube leaking? (SG 1 steam line radiation)', cond: { tag: 'SG.1.TUBE_LEAK', op: '>', value: 0.5 }, yes: '7a', no: '8', refs: ['SG.1.TUBE_LEAK'] },
      { id: '7a', kind: 'action', text: 'Isolate SG 1: close its MSIV and stop feeding it once its level is on span. Cool down with SG 2 to below the SG 1 relief setpoint.', expect: 'SG 1 pressure steady; SG 1 level no longer rising fast.', refs: ['MSIV.OPEN', 'SG.1.NR'], screen: 'secondary', next: '9' },
      { id: '8', kind: 'decision', text: 'Is the reactor coolant system leaking? (containment sump level rising)', cond: { tag: 'RCS.LEAK.LOCA', op: '>', value: 0.5 }, yes: '8a', no: '9', refs: ['RCS.LEAK.LOCA'] },
      { id: '8a', kind: 'note', text: 'A loss of coolant: keep SI running. Control the cooldown with the steam dumps or relief valves at no more than about 55 K per hour, and keep subcooling.', next: '9' },
      { id: '9', kind: 'check', text: 'Check the critical safety functions are green or yellow (Procedures screen).', expect: 'No red or orange function.', cond: { all: [{ tag: 'CSF.SUBCRIT', op: '<', value: 2 }, { tag: 'CSF.CORE_COOLING', op: '<', value: 2 }, { tag: 'CSF.HEAT_SINK', op: '<', value: 2 }, { tag: 'CSF.INTEGRITY', op: '<', value: 2 }, { tag: 'CSF.INVENTORY', op: '<', value: 2 }] }, rno: 'Go to the recovery procedure the status board names for the worst function.' },
      { id: '10', kind: 'decision', text: 'Can SI be reset? (subcooling above 15 K, pressurizer level above 10 % and steady)', cond: { all: [subcooled, { tag: 'PZR.LEVEL', op: '>', value: 10 }] }, yes: '10a', no: '9', refs: ['CORE.SUBCOOLING', 'PZR.LEVEL'] },
      { id: '10a', kind: 'action', text: 'Reset SI and stop the SI pumps; restore charging and letdown.', expect: 'SI reset; pressurizer level held by charging.', cond: { tag: 'ESF.SI.ACTIVE', op: '==', value: false }, refs: ['ESF.SI.RESET'], screen: 'protection' },
      { id: '11', kind: 'transition', text: 'Go to ES-0.1 to stabilise at hot standby.', to: { procedure: 'ES-0.1' } },
    ],
  },
  {
    id: 'ES-0.1',
    title: 'Reactor trip response',
    kind: 'emergency',
    summary: 'Stabilise the plant at hot standby after a trip without safety injection.',
    entry: 'From E-0, when SI is not actuated or has been reset.',
    continuous: [{ id: 'C1', text: 'If SI actuates, return to E-0.', cond: { tag: 'ESF.SI.ACTIVE', op: '==', value: false } }],
    steps: [
      { id: '1', kind: 'check', text: 'Check all rods are fully inserted.', expect: 'Every bank at 0 steps.', cond: { all: ['SA', 'SB', 'CA', 'CB', 'CC', 'CD'].map((b) => ({ tag: `ROD.${b}.POS`, op: '<' as const, value: 2 })) }, rno: 'A rod stuck out: borate an extra 50 ppm (boron target +50) for each stuck rod.', refs: ['ROD.CD.POS', 'CVCS.BORON.TARGET'], screen: 'reactor' },
      { id: '2', kind: 'check', text: 'Check Tavg settling towards no-load (about 292 °C).', expect: 'Tavg between 286 and 296 °C, steam dumps or relief valves controlling.', cond: { all: [{ tag: 'RCS.TAVG', op: '>', value: 286 }, { tag: 'RCS.TAVG', op: '<', value: 296 }] }, rno: 'Below 286 °C: stop the cooldown (close steam dumps, reduce AFW). Above 296 °C: open the steam dumps (Steam pressure mode) or the relief valves.', refs: ['RCS.TAVG', 'DUMP.MODE', 'DUMP.PSP'], screen: 'secondary' },
      { id: '3', kind: 'check', text: 'Check pressurizer pressure under control.', expect: 'Pressure 15.0–15.8 MPa, heaters and spray in automatic.', cond: { all: [{ tag: 'PZR.PRESS', op: '>', value: 14.8 }, { tag: 'PZR.PRESS', op: '<', value: 16 }] }, rno: 'Control pressure by hand with the heaters and spray.', refs: ['PZR.PRESS', 'PZR.PRESS.MODE'], screen: 'primary' },
      { id: '4', kind: 'check', text: 'Check pressurizer level coming back to programme.', expect: 'Level above 17 % and rising, or on programme.', cond: { tag: 'PZR.LEVEL', op: '>', value: 17 }, rno: 'Charging to full; if letdown is isolated, leave it isolated until level recovers.', refs: ['PZR.LEVEL'], screen: 'primary' },
      { id: '5', kind: 'check', text: 'Check feed to the steam generators.', expect: 'AFW (or main feed) restoring both narrow-range levels towards 50 %.', cond: { all: [{ tag: 'SG.1.NR', op: '>', value: 15 }, { tag: 'SG.2.NR', op: '>', value: 15 }] }, rno: 'Run AFW by hand. If no feed can be established, go to FR-H.1.', refs: ['AFW.MODE', 'SG.1.NR', 'SG.2.NR'], screen: 'secondary' },
      { id: '6', kind: 'check', text: 'Check both reactor coolant pumps running.', expect: 'RCP 1 and RCP 2 running.', cond: { all: [{ tag: 'RCP.1.RUNNING', op: '==', value: true }, { tag: 'RCP.2.RUNNING', op: '==', value: true }] }, rno: 'With offsite power lost, natural circulation removes decay heat: keep the SGs fed and the steam relief valves controlling.', refs: ['RCP.1.RUN', 'RCP.2.RUN'], screen: 'primary' },
      { id: '7', kind: 'note', text: 'Xenon now builds for several hours. Before restarting, compute an estimated critical position, and borate to keep the shutdown margin as the plant cools.' },
      { id: '8', kind: 'action', text: 'Reset the reactor trip once its cause is understood and cleared.', expect: 'Trip reset (not required to stay at hot standby).', refs: ['RPS.RESET'], screen: 'protection' },
      { id: '9', kind: 'end', text: 'Plant stable at hot standby. Leave this procedure; restart with the approach to criticality (NOP-2) when ready.' },
    ],
  },
  // ---------------------------------------------------------------- Critical safety function recovery
  {
    id: 'FR-S.1',
    title: 'Response to a reactor that will not shut down',
    kind: 'emergency',
    summary: 'Power stays up after a trip signal: insert negative reactivity by every means.',
    entry: 'Subcriticality red or orange; E-0 step 1 not met.',
    steps: [
      { id: '1', kind: 'action', text: 'Trip the reactor by hand; trip the turbine.', expect: 'Breakers open.', cond: tripped, refs: ['RPS.MANUAL_TRIP', 'TURB.TRIP'], screen: 'protection' },
      { id: '2', kind: 'action', text: 'Drive the rods in: rod control to manual, insert all banks.', expect: 'Control banks moving in.', refs: ['ROD.MODE', 'ROD.IN'], screen: 'reactor' },
      { id: '3', kind: 'action', text: 'Borate hard: boron target up by 500 ppm.', expect: 'Boron rising.', refs: ['CVCS.BORON.TARGET'], screen: 'reactor' },
      { id: '4', kind: 'check', text: 'Check power falling.', expect: 'Power range below 5 % and start-up rate negative.', cond: { all: [{ tag: 'NI.PR.PCT', op: '<', value: 5 }, { tag: 'NI.SUR.DPM', op: '<=', value: 0 }] }, rno: 'Keep borating and inserting rods; keep feed to the steam generators so heat goes somewhere.', no: '3' },
      { id: '5', kind: 'transition', text: 'Return to E-0, step 2.', to: { procedure: 'E-0', step: '2' } },
    ],
  },
  {
    id: 'FR-C.1',
    title: 'Response to inadequate core cooling',
    kind: 'emergency',
    summary: 'Core exit temperature high or subcooling lost: get water into the core and heat out of it.',
    entry: 'Core cooling red or orange.',
    steps: [
      { id: '1', kind: 'action', text: 'Make sure safety injection is running.', expect: 'SI ACTIVE with flow.', cond: { tag: 'ESF.SI.ACTIVE', op: '==', value: true }, refs: ['ESF.SI.MANUAL'], screen: 'protection' },
      { id: '2', kind: 'action', text: 'Depressurise the secondary: open the steam dumps or relief valves fully on both steam generators, and feed them.', expect: 'SG pressure falling; RCS cooling and pressure falling so SI flow rises.', refs: ['DUMP.MODE', 'DUMP.PSP', 'AFW.MODE'], screen: 'secondary' },
      { id: '3', kind: 'check', text: 'Check core exit temperature falling and subcooling coming back.', expect: 'Core outlet below 330 °C; subcooling above 0 K.', cond: { all: [{ tag: 'CORE.TOUT', op: '<', value: 330 }, { tag: 'CORE.SUBCOOLING', op: '>', value: 0 }] }, rno: 'Open the PORVs to depressurise the RCS further (bleed), keeping SI running (feed).', refs: ['PZR.PORV'] },
      { id: '4', kind: 'transition', text: 'Return to E-0, step 9.', to: { procedure: 'E-0', step: '9' } },
    ],
  },
  {
    id: 'FR-H.1',
    title: 'Response to loss of secondary heat sink',
    kind: 'emergency',
    summary: 'Both steam generators drying out: restore feed, or remove heat by bleed and feed.',
    entry: 'Heat sink red: both SGs below 10 % narrow range and no AFW flow.',
    advisor: ['sg-level'],
    steps: [
      { id: '1', kind: 'action', text: 'Try AFW: Auxiliary feedwater to Run.', expect: 'AFW flow to at least one steam generator.', cond: { any: [{ tag: 'SG.1.AFW', op: '>', value: 5 }, { tag: 'SG.2.AFW', op: '>', value: 5 }] }, refs: ['AFW.MODE'], screen: 'secondary' },
      { id: '2', kind: 'decision', text: 'Is feed flowing?', cond: { any: [{ tag: 'SG.1.AFW', op: '>', value: 5 }, { tag: 'SG.2.AFW', op: '>', value: 5 }, { tag: 'SG.1.FEED', op: '>', value: 5 }, { tag: 'SG.2.FEED', op: '>', value: 5 }] }, yes: '6', no: '3' },
      { id: '3', kind: 'action', text: 'Try main feed: reset feedwater isolation if it is safe, and start the main feed pumps.', expect: 'Main feed flow to a steam generator.', refs: ['MFW.RUN'], screen: 'secondary' },
      { id: '4', kind: 'decision', text: 'Is feed flowing now?', cond: { any: [{ tag: 'SG.1.FEED', op: '>', value: 5 }, { tag: 'SG.2.FEED', op: '>', value: 5 }, { tag: 'SG.1.AFW', op: '>', value: 5 }, { tag: 'SG.2.AFW', op: '>', value: 5 }] }, yes: '6', no: '5' },
      { id: '5', kind: 'action', text: 'Bleed and feed: actuate SI, then open both PORVs. Heat now leaves through the PORVs; SI replaces the water.', expect: 'SI flow; PORVs open; core exit temperature steady.', cond: { all: [{ tag: 'ESF.SI.ACTIVE', op: '==', value: true }, { tag: 'PZR.PORV.OPEN', op: '==', value: true }] }, refs: ['ESF.SI.MANUAL', 'PZR.PORV'], screen: 'primary', next: '7' },
      { id: '6', kind: 'check', text: 'Feed restored: check the levels recovering.', expect: 'At least one SG above 10 % narrow range and rising.', cond: heatSink, rno: 'Keep feeding; if levels keep falling, go back to step 5.', no: '5' },
      { id: '7', kind: 'transition', text: 'Return to E-0, step 9.', to: { procedure: 'E-0', step: '9' } },
    ],
  },
  {
    id: 'FR-P.1',
    title: 'Response to an excessive cooldown',
    kind: 'emergency',
    summary: 'Cold reactor coolant at high pressure stresses the vessel: stop the cooldown and keep pressure down.',
    entry: 'Integrity orange or red.',
    steps: [
      { id: '1', kind: 'action', text: 'Stop the cooldown: close the steam dumps and relief valves; reduce feed to the minimum that keeps the SGs on span. A steam line break: close the MSIVs.', expect: 'Cold-leg temperatures steady.', refs: ['DUMP.MODE', 'MSIV.OPEN', 'AFW.MODE'], screen: 'secondary' },
      { id: '2', kind: 'action', text: 'Hold RCS pressure no higher than needed: limit charging and heaters; spray if needed.', expect: 'Pressure steady or falling, subcooling kept.', refs: ['PZR.PRESS.MODE', 'PZR.SPRAY'], screen: 'primary' },
      { id: '3', kind: 'check', text: 'Check the function back to green or yellow.', expect: 'Integrity below orange.', cond: { tag: 'CSF.INTEGRITY', op: '<', value: 2 }, rno: 'Keep the plant soaking at constant temperature for an hour before cooling further.', no: '2' },
      { id: '4', kind: 'transition', text: 'Return to E-0, step 9.', to: { procedure: 'E-0', step: '9' } },
    ],
  },
  {
    id: 'FR-I.1',
    title: 'Response to high or low pressurizer level',
    kind: 'emergency',
    summary: 'Restore the reactor coolant inventory to the pressurizer’s range.',
    entry: 'Inventory yellow.',
    steps: [
      { id: '1', kind: 'decision', text: 'Is the level high (above 92 %)?', cond: { tag: 'PZR.LEVEL', op: '>', value: 92 }, yes: '2', no: '3', refs: ['PZR.LEVEL'] },
      { id: '2', kind: 'action', text: 'High level: reduce charging, restore letdown; reset SI if its conditions are met.', expect: 'Level falling into range.', refs: ['ESF.SI.RESET'], screen: 'primary', next: '4' },
      { id: '3', kind: 'action', text: 'Low level: maximum charging; isolate letdown; look for a leak (sump, SG 1 radiation).', expect: 'Level rising.', refs: ['PZR.LEVEL', 'RCS.LEAK.LOCA'], screen: 'primary' },
      { id: '4', kind: 'check', text: 'Check the level between 17 and 92 %.', expect: 'In range.', cond: { all: [{ tag: 'PZR.LEVEL', op: '>', value: 17 }, { tag: 'PZR.LEVEL', op: '<', value: 92 }] }, rno: 'Continue; the level recovers over minutes.', no: '1' },
      { id: '5', kind: 'end', text: 'Inventory restored. Return to the procedure in effect.' },
    ],
  },
  // ---------------------------------------------------------------- Abnormal
  {
    id: 'AOP-RCP',
    title: 'Reactor coolant pump trip',
    kind: 'abnormal',
    summary: 'One coolant pump stops. Above about 10 % power the reactor trips on low flow; below it, the plant can carry on.',
    entry: 'RCP stopped alarm.',
    steps: [
      { id: '1', kind: 'decision', text: 'Has the reactor tripped?', cond: tripped, yes: '2', no: '3', refs: ['RPS.TRIPPED'] },
      { id: '2', kind: 'transition', text: 'Go to E-0.', to: { procedure: 'E-0' } },
      { id: '3', kind: 'check', text: 'Check power below 10 % (one pump is not enough above that).', expect: 'Power range below 10 %.', cond: { tag: 'NI.PR.PCT', op: '<', value: 10 }, rno: 'Trip the reactor by hand and go to E-0.', no: '2', refs: ['NI.PR.PCT'] },
      { id: '4', kind: 'action', text: 'Find out why the pump stopped. Restart it when the cause is cleared (RCP switch off, then on).', expect: 'Both pumps running.', cond: { all: [{ tag: 'RCP.1.RUNNING', op: '==', value: true }, { tag: 'RCP.2.RUNNING', op: '==', value: true }] }, refs: ['RCP.1.RUN', 'RCP.2.RUN'], screen: 'primary' },
      { id: '5', kind: 'end', text: 'Both pumps running: carry on with the procedure in effect.' },
    ],
  },
  {
    id: 'AOP-ROD',
    title: 'Dropped control rod',
    kind: 'abnormal',
    summary: 'A rod falls into the core: power drops locally and Tavg falls. Do not let automatic rod control pull the other rods out to make up for it.',
    entry: 'Sudden drop in power and Tavg; rod position indication shows a rod at the bottom.',
    advisor: ['tavg-manual'],
    steps: [
      { id: '1', kind: 'action', text: 'Rod control to manual.', expect: 'ROD MODE: Manual.', cond: { tag: 'ROD.MODE', op: '==', value: 'Manual' }, refs: ['ROD.MODE'], screen: 'reactor' },
      { id: '2', kind: 'action', text: 'Reduce turbine load to bring Tavg back to Tref (about 5 % of load per K of error).', expect: 'Tavg–Tref within ±1.5 K.', cond: { all: [{ tag: 'ROD.TAVG_ERROR', op: '<', value: 1.5 }, { tag: 'ROD.TAVG_ERROR', op: '>', value: -1.5 }] }, refs: ['TURB.LOAD.SP', 'ROD.TAVG_ERROR'], screen: 'secondary' },
      { id: '3', kind: 'check', text: 'Check the axial power shape: peaking below 1.6, and ΔI in its band (Reactor screen).', expect: 'Fz below 1.6; ΔI within ±5 % of target.', cond: { tag: 'CORE.FZ', op: '<', value: 1.6 }, rno: 'Reduce power further until the axial shape is back in its band.', refs: ['CORE.FZ', 'NI.AFD', 'NI.AFD.TARGET'], screen: 'reactor' },
      { id: '4', kind: 'note', text: 'Recover the rod only after the cause is known, and slowly. Stay below 75 % power until then.' },
      { id: '5', kind: 'end', text: 'Plant stable with the rod in. Carry on at reduced power.' },
    ],
  },
  // ---------------------------------------------------------------- Normal
  {
    id: 'NOP-2',
    title: 'Approach to criticality',
    kind: 'normal',
    summary: 'From hot standby to a critical reactor at about 10⁻⁸ A on the intermediate range, with the 1/M plot as your guide.',
    entry: 'Hot standby, trip reset, boron at the estimated critical concentration.',
    continuous: [{ id: 'C1', text: 'If the start-up rate exceeds 1 decade per minute, stop withdrawing rods (insert if it keeps rising).', cond: { tag: 'NI.SUR.DPM', op: '<=', value: 1 } }],
    steps: [
      { id: '1', kind: 'check', text: 'Check the plant at hot standby: Tavg about 292 °C, pressure 15.5 MPa, both RCPs running.', expect: 'All three.', cond: { all: [{ tag: 'RCS.TAVG', op: '>', value: 288 }, { tag: 'PZR.PRESS', op: '>', value: 15 }, { tag: 'RCP.1.RUNNING', op: '==', value: true }, { tag: 'RCP.2.RUNNING', op: '==', value: true }] }, rno: 'Heat up and pressurise first.', screen: 'primary' },
      { id: '2', kind: 'check', text: 'Check the reactor trip reset.', expect: 'Trip breakers closed.', cond: { tag: 'RPS.TRIPPED', op: '==', value: false }, rno: 'Reset the trip.', refs: ['RPS.RESET'], screen: 'protection' },
      { id: '3', kind: 'action', text: 'Withdraw shutdown banks A and B fully (rod control manual).', expect: 'SA and SB at 228 steps.', cond: { all: [{ tag: 'ROD.SA.POS', op: '>', value: 225 }, { tag: 'ROD.SB.POS', op: '>', value: 225 }] }, refs: ['ROD.SELECT', 'ROD.OUT'], screen: 'reactor' },
      { id: '4', kind: 'action', text: 'Withdraw the control banks in steps, letting the counts settle between steps; record 1/M at each.', expect: '1/M falling towards zero; the extrapolation points near the estimated critical position.', refs: ['ROD.OUT', 'NI.INVM.PREDICT', 'RX.ECP.COUNTER'], screen: 'reactor' },
      { id: '5', kind: 'action', text: 'Compare the 1/M prediction with the estimated critical position. If they differ by more than about 500 pcm of rod worth, stop and re-check the ECP (boron, xenon) before going on.', expect: 'Prediction near the ECP.', refs: ['NI.INVM.PREDICT', 'RX.ECP.COUNTER'], screen: 'reactor' },
      { id: '6', kind: 'check', text: 'Declare criticality: power rising steadily with rods still, start-up rate positive and steady.', expect: 'Start-up rate 0.1–0.5 DPM.', cond: { all: [{ tag: 'NI.SUR.DPM', op: '>', value: 0.05 }, { tag: 'NI.SUR.DPM', op: '<', value: 1 }] }, rno: 'Keep withdrawing slowly.', no: '4', refs: ['NI.SUR.DPM'] },
      { id: '7', kind: 'action', text: 'Level off at about 10⁻⁸ A on the intermediate range: insert a few steps until the start-up rate is zero.', expect: 'Start-up rate about zero.', cond: { all: [{ tag: 'NI.SUR.DPM', op: '<', value: 0.1 }, { tag: 'NI.SUR.DPM', op: '>', value: -0.1 }] }, refs: ['ROD.IN', 'NI.IR.AMPS'], screen: 'reactor' },
      { id: '8', kind: 'end', text: 'Critical at hot zero power. Continue with power ascension.' },
    ],
  },
];
