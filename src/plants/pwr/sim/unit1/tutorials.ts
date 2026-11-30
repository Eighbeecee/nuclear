/**
 * Guided tutorials. Each step has an instruction, a short "why", a completion
 * check (omit it for steps the player confirms with Next), an optional hint
 * shown after a while, and focus targets the UI can highlight ("show me").
 */
import type { InitialCondition, TagValues } from '../../../../engine/types';
import { MAKEUP_DILUTE } from '../primary/cvcs';
import type { Unit1State } from './state';

type Cond = (t: TagValues, s: Unit1State) => boolean;

export interface TutorialStep {
  title: string;
  text: string;
  why?: string;
  /** Completion check; absent = the player clicks Next. */
  check?: Cond;
  /** Seconds the check must hold. */
  hold?: number;
  hint?: string;
  /** Simulated seconds on the step before the hint is shown (default 300). */
  hintAfter?: number;
  /** Tag or input ids to highlight, and the screen to open for "show me". */
  focus?: string[];
  screen?: string;
  /** Suggested time speed for this step. */
  speed?: number;
}

export interface TutorialDef {
  id: string;
  title: string;
  summary: string;
  ic: InitialCondition;
  minutes: string;
  steps: TutorialStep[];
  /** Advice shown while a condition holds (never fails the tutorial). */
  warnings: { text: string; check: Cond }[];
}

const n = (t: TagValues, id: string) => Number(t[id]);
const b = (t: TagValues, id: string) => Boolean(t[id]);
const between = (v: number, lo: number, hi: number) => v >= lo && v <= hi;
const rodsStill = (s: Unit1State) => s.rodSpeed === 0;

const subcoolingWarning = {
  text: 'Core exit subcooling is below 20 K. Raise the pressurizer pressure setpoint now.',
  check: (t: TagValues) => n(t, 'CORE.SUBCOOLING') < 20,
};
const surWarning = {
  text: 'Startup rate is above 1 DPM. Stop withdrawing, or insert a few steps.',
  check: (t: TagValues) => n(t, 'NI.SUR.DPM') > 1,
};

export const TUTORIALS: TutorialDef[] = [
  // ------------------------------------------------------------------ 1
  {
    id: 'tut-heatup',
    title: '1. Cold shutdown to hot standby',
    summary: 'Learn the screens, then heat the plant from 60 °C to 292 °C on pump heat while keeping the coolant subcooled.',
    ic: 'cold-shutdown',
    minutes: 'about 15 minutes at 100×',
    warnings: [subcoolingWarning],
    steps: [
      {
        title: 'Welcome to Unit 1',
        text: 'This is the Overview: a live diagram of the whole plant. Pipes animate when water or steam flows; pumps light green when running. Alarms are on the right, the event log below them, and the clock and speed controls at the top.',
        why: 'Every screen shows the same plant. Number keys switch screens: 1 Overview, 2 Reactor, 3 Primary, 4 Secondary, 5 Protection, 6 Trends, 7 Scenarios, 8 Grid.',
        focus: ['mimic'],
        screen: 'overview',
      },
      {
        title: 'Check the starting conditions',
        text: 'Open the Primary screen. Both reactor coolant pumps are running, the coolant is at about 60 °C and 2.8 MPa, and RHR (residual heat removal) is in service holding it there.',
        why: 'At cold shutdown the RHR heat exchanger removes decay heat and pump heat. Take it out of service and the pumps (6 MW each) will heat the plant.',
        focus: ['RCS.TAVG', 'PZR.PRESS', 'RHR.RUN', 'RCP.1.RUN'],
        screen: 'primary',
      },
      {
        title: 'Start diluting toward startup boron',
        text: 'Set the boron target to 1460 ppm on the Reactor screen. The plant will dilute slowly, over a couple of hours of simulated time, while you heat up.',
        why: 'Cold shutdown boron (about 1930 ppm) keeps the core deeply subcritical even with all rods out. For a startup you want about 1460 ppm, so that criticality comes with control bank D partly withdrawn. Dilution is slow, so start it early.',
        check: (t, s) => s.cvcs.makeupMode === MAKEUP_DILUTE || n(t, 'RCS.BORON.PPM') < 1900,
        focus: ['CVCS.BORON.TARGET', 'RCS.BORON.PPM'],
        screen: 'reactor',
        hint: 'Type 1460 in the boron target box (or drag the slider) on the Reactor or Overview screen.',
      },
      {
        title: 'Raise pressure for the first stage',
        text: 'Set the pressurizer pressure setpoint to 5 MPa (Primary screen). The heaters will raise pressure over the next few minutes.',
        why: 'Water must stay well below boiling. Subcooling margin is the saturation temperature at the current pressure minus the hottest coolant temperature. At 5 MPa water boils at 264 °C, which leaves plenty of room for the first part of the heat-up.',
        check: (_t, s) => s.pzrSetpoint >= 4.9,
        focus: ['PZR.PRESS.SP', 'CORE.SUBCOOLING'],
        screen: 'primary',
      },
      {
        title: 'Take RHR out of service',
        text: 'Switch RHR off. The heat-up starts at about 30 K per hour.',
        why: 'Pump heat plus a little decay heat (about 18 MW together) now has nowhere to go except into the water, the steel and the steam generators.',
        check: (_t, s) => !s.rhr.inService,
        focus: ['RHR.RUN'],
        screen: 'primary',
      },
      {
        title: 'Speed up and heat to 150 °C',
        text: 'Run at 100×. Watch Tavg climb and the core exit subcooling margin shrink as the water heats.',
        why: 'The pressurizer level controller lets water out as the coolant expands, so level stays near 25 %.',
        check: (t) => n(t, 'RCS.TAVG.TRUE') > 150,
        focus: ['RCS.TAVG', 'CORE.SUBCOOLING'],
        screen: 'primary',
        speed: 100,
      },
      {
        title: 'Raise pressure to 10 MPa',
        text: 'Set the pressure setpoint to 10 MPa and keep heating to 230 °C.',
        why: 'At 10 MPa water boils at 311 °C. Raise pressure ahead of temperature at each stage, so the subcooling margin never gets small.',
        check: (t, s) => s.pzrSetpoint >= 9.9 && n(t, 'RCS.TAVG.TRUE') > 230,
        focus: ['PZR.PRESS.SP', 'CORE.SUBCOOLING'],
        screen: 'primary',
        speed: 100,
        hint: 'Set the setpoint first, then just wait at 100× until Tavg passes 230 °C.',
        hintAfter: 600,
      },
      {
        title: 'Raise pressure to normal: 15.5 MPa',
        text: 'Set the pressure setpoint to 15.51 MPa, the normal operating pressure. As it passes 13.8 MPa, the low-pressure safety injection block clears by itself.',
        why: 'Safety injection on low pressure is blocked at cold shutdown because pressure is low on purpose. Above 13.8 MPa (P-11) it re-arms, ready to protect the hot plant.',
        check: (t, s) => s.pzrSetpoint >= 15.4 && n(t, 'PZR.PRESS') > 15,
        focus: ['PZR.PRESS.SP', 'ESF.SI.BLOCKED'],
        screen: 'primary',
        speed: 100,
      },
      {
        title: 'Reach hot standby',
        text: 'Keep heating. At about 291 °C the steam generators reach 7.6 MPa and the steam dumps start taking steam to the condenser, which stops the heat-up by itself.',
        why: 'Hot standby is the normal starting point for a reactor startup: no-load temperature and full pressure, with the steam dumps holding steam pressure (and so coolant temperature) steady.',
        check: (t) => between(n(t, 'RCS.TAVG.TRUE'), 289, 294) && n(t, 'PZR.PRESS') > 15.2,
        hold: 60,
        focus: ['RCS.TAVG', 'DUMP.FLOW', 'SG.1.PRESS'],
        screen: 'secondary',
        speed: 100,
      },
      {
        title: 'Check the boron',
        text: 'Wait until RCS boron is close to 1460 ppm. Dilution may still be running.',
        why: 'Check the estimated critical position on the Reactor screen. With 1460 ppm it should be around overlap counter 500 (bank D near 120 steps).',
        check: (t) => n(t, 'RCS.BORON.PPM') < 1480,
        focus: ['RCS.BORON.PPM', 'RX.ECP.COUNTER'],
        screen: 'reactor',
        speed: 100,
      },
      {
        title: 'Tutorial complete',
        text: 'The plant is at hot standby, ready for a startup. Continue with tutorial 2: approach to criticality.',
      },
    ],
  },
  // ------------------------------------------------------------------ 2
  {
    id: 'tut-startup',
    title: '2. Approach to criticality',
    summary: 'Withdraw rods from hot standby, use the 1/M plot to predict criticality, and level off at hot zero power.',
    ic: 'hot-standby',
    minutes: 'about 15 minutes',
    warnings: [surWarning],
    steps: [
      {
        title: 'The reactor is subcritical',
        text: 'Open the Reactor screen. The source range shows about 140 counts per second: neutrons from the startup source, multiplied a little by the subcritical core. The shutdown banks are already out; the control banks are fully in.',
        why: 'k-effective is below 1, so each neutron generation is smaller than the last and the source keeps the count rate steady. Withdrawing rods raises k, and the counts multiply as k approaches 1.',
        focus: ['NI.SR.CPS', 'CORE.KEFF'],
        screen: 'reactor',
      },
      {
        title: 'Look at the estimated critical position',
        text: 'The ECP readout estimates where the reactor will go critical, as a control bank overlap counter and a bank D position. Note it: you will compare it with what you see.',
        why: 'Real crews calculate an ECP before every startup from boron, xenon and temperature. If criticality comes much earlier than predicted, something is wrong and you stop.',
        focus: ['RX.ECP.COUNTER', 'RX.ECP.BANK_D'],
        screen: 'reactor',
      },
      {
        title: 'First withdrawal',
        text: 'With rod control in Manual and control banks selected, hold Withdraw until the overlap counter reaches about 300 (bank A fully out, bank B partly). Then let go and let the counts settle for a minute.',
        why: 'Each time the rods stop, the plant records a point on the 1/M plot once the counts have settled.',
        check: (t, s) => n(t, 'ROD.OVERLAP.COUNTER') >= 290 && s.invm.points.length >= 2,
        focus: ['ROD.OUT', 'ROD.OVERLAP.COUNTER', 'invm'],
        screen: 'reactor',
        hint: 'Hold the Withdraw button; release at about 300. Then wait a simulated minute (20× speed helps).',
      },
      {
        title: 'Read the 1/M plot',
        text: 'The 1/M plot shows the starting count divided by today’s count. It falls toward zero as you approach criticality; the dashed line extrapolates to where it would reach zero.',
        why: 'Near criticality, counts rise as 1/(1 − k), so 1/M falls almost linearly with added reactivity. The extrapolation becomes more accurate with each point.',
        focus: ['invm'],
        screen: 'reactor',
      },
      {
        title: 'Withdraw in stages',
        text: 'Withdraw to about 430, wait for the counts to settle, and check the prediction. Then continue in smaller steps: each step halfway to the predicted critical position.',
        why: 'Smaller steps near criticality keep you from overshooting into a fast power rise.',
        check: (t, s) => n(t, 'ROD.OVERLAP.COUNTER') >= 420 && s.invm.points.length >= 3,
        focus: ['ROD.OUT', 'invm'],
        screen: 'reactor',
        speed: 20,
      },
      {
        title: 'Achieve criticality',
        text: 'Keep making small withdrawals. You are critical when the startup rate stays positive with the rods still. Aim for about 0.5 DPM.',
        why: 'A critical reactor needs no source: power grows exponentially by itself. 0.5 DPM means power rises tenfold every two minutes, a comfortable pace.',
        check: (t, s) => n(t, 'NI.SUR.DPM') > 0.15 && rodsStill(s),
        hold: 20,
        focus: ['NI.SUR.DPM', 'ROD.OUT'],
        screen: 'reactor',
        hint: 'If the startup rate creeps up and then falls back to zero after you stop, you are still subcritical: withdraw a few more steps.',
      },
      {
        title: 'Level off at hot zero power',
        text: 'Let power rise into the intermediate range. When it reaches about 1e-8 A, insert a few steps until the startup rate is close to zero.',
        why: 'This is hot zero power: critical, but producing too little heat to change temperatures. From here you can raise power (tutorial 3).',
        check: (t) => between(n(t, 'NI.IR.AMPS'), 3e-9, 3e-7) && Math.abs(n(t, 'NI.SUR.DPM')) < 0.08,
        hold: 60,
        focus: ['NI.IR.AMPS', 'NI.SUR.DPM', 'ROD.IN'],
        screen: 'reactor',
        hint: 'Insert in short presses. A negative startup rate means you went too far: withdraw a step.',
      },
      {
        title: 'Tutorial complete',
        text: 'You brought the reactor critical and levelled off at hot zero power. Continue with tutorial 3: raising power.',
      },
    ],
  },
  // ------------------------------------------------------------------ 3
  {
    id: 'tut-power',
    title: '3. Raising power from hot zero power',
    summary: 'Raise power, switch to main feedwater, put the turbine on line and load up to full power on automatic rods.',
    ic: 'hot-zero-power',
    minutes: 'about 20 minutes',
    warnings: [
      surWarning,
      {
        text: 'Power is above 20 %. Synchronise the generator before 25 %, or the low-setpoint power range trip will fire.',
        check: (t) => n(t, 'NI.PR.PCT') > 20 && !b(t, 'GEN.BREAKER'),
      },
    ],
    steps: [
      {
        title: 'Hot zero power',
        text: 'The reactor is critical at hot zero power with rods in manual. The steam dumps carry the little steam there is; auxiliary feedwater supplies the steam generators.',
        why: 'Raising power means adding reactivity (rods or dilution). As power rises the fuel and coolant heat up, and their negative feedback cancels it: power settles at a new level.',
        focus: ['NI.PR.PCT', 'RCS.TAVG'],
        screen: 'reactor',
      },
      {
        title: 'Raise power to 3 %',
        text: 'Withdraw rods in short steps to bring the power range to about 3 %.',
        why: 'Watch Tavg rise above 291.7 °C as the core makes more heat than the steam dumps are taking; the moderator feedback then holds power steady.',
        check: (t) => n(t, 'NI.PR.PCT') > 2.5,
        hold: 20,
        focus: ['ROD.OUT', 'NI.PR.PCT'],
        screen: 'reactor',
      },
      {
        title: 'Start main feedwater',
        text: 'Switch on the main feedwater pumps (Secondary screen).',
        why: 'Auxiliary feedwater can only supply about 4 % power worth of steam. The main feed pumps take over automatically on level control.',
        check: (t) => b(t, 'MFP.1.RUNNING'),
        focus: ['MFW.RUN'],
        screen: 'secondary',
      },
      {
        title: 'Raise power to 10 %',
        text: 'Continue withdrawing to about 10 % power.',
        check: (t) => n(t, 'NI.PR.PCT') > 9,
        hold: 20,
        focus: ['ROD.OUT', 'NI.PR.PCT'],
        screen: 'reactor',
      },
      {
        title: 'Latch the turbine',
        text: 'Press Latch / roll. The turbine opens its governor valves and rolls up to 1800 rpm.',
        check: (t) => n(t, 'TURB.SPEED') > 1790,
        focus: ['TURB.LATCH', 'TURB.SPEED'],
        screen: 'secondary',
      },
      {
        title: 'Synchronise',
        text: 'When the speed is within 5 rpm of 1800, press Synchronise. The generator breaker closes and the turbine picks up about 30 MWe.',
        why: 'Once on line above 10 % (P-10), the 25 % low-setpoint trips block automatically, so you can raise power further.',
        check: (t) => b(t, 'GEN.BREAKER'),
        focus: ['TURB.SYNC', 'TURB.STATE'],
        screen: 'secondary',
      },
      {
        title: 'Load to 300 MWe',
        text: 'Set the load setpoint to 300 MWe. As the turbine takes more steam, Tavg falls; withdraw rods to bring it back to Tref.',
        why: 'The turbine sets how much power the plant makes; the reactor follows through temperature feedback, and the rods restore temperature.',
        check: (t) => n(t, 'GEN.MWE') > 280,
        focus: ['TURB.LOAD.SP', 'ROD.TAVG_ERROR'],
        screen: 'secondary',
      },
      {
        title: 'Rods to automatic',
        text: 'Switch rod control to Auto. From now on the rods hold Tavg on Tref.',
        why: 'Automatic rods do not withdraw below 15 % turbine load, which is why the low-power part is manual.',
        check: (_t, s) => s.rodCtl.auto,
        focus: ['ROD.MODE'],
        screen: 'reactor',
      },
      {
        title: 'Load to full power',
        text: 'Raise the load setpoint to 980 MWe. Watch the rod overlap counter: if the rods run out of room near the top, dilute boron a little to give them space.',
        why: 'Xenon builds for hours after a power increase, slowly adding negative reactivity. Boron is the slow, long-term reactivity control; rods are the fast one.',
        check: (t) => n(t, 'GEN.MWE') > 940,
        hold: 60,
        focus: ['TURB.LOAD.SP', 'ROD.OVERLAP.COUNTER', 'CVCS.BORON.TARGET'],
        screen: 'overview',
        speed: 20,
      },
      {
        title: 'Tutorial complete',
        text: 'The unit is on line at full power. Try tutorial 4 to come back down, or start a grid session.',
      },
    ],
  },
  // ------------------------------------------------------------------ 4
  {
    id: 'tut-shutdown',
    title: '4. Reducing power and shutting down',
    summary: 'Unload the turbine with automatic rods, take it off line and bring the reactor to hot standby.',
    ic: 'power-100',
    minutes: 'about 20 minutes',
    warnings: [
      { text: 'Rods are below the insertion limit. Borate a little to bring them back out.', check: (t) => n(t, 'ALM.RIL') > 0 },
    ],
    steps: [
      {
        title: 'Full power',
        text: 'The unit is at full power with rods in automatic. You will reduce load, take the turbine off line, and shut the reactor down to hot standby.',
        focus: ['GEN.MWE', 'ROD.MODE'],
        screen: 'overview',
      },
      {
        title: 'Reduce to 600 MWe',
        text: 'Set the load setpoint to 600 MWe. The automatic rods insert to keep Tavg on the falling Tref.',
        why: 'Less steam is taken, so the coolant warms; the rods insert to bring Tavg back to the (lower) programmed value.',
        check: (t) => n(t, 'GEN.MWE') < 620,
        hold: 30,
        focus: ['TURB.LOAD.SP', 'ROD.OVERLAP.COUNTER'],
        screen: 'overview',
        speed: 20,
      },
      {
        title: 'Mind the rods and xenon',
        text: 'Look at the overlap counter and the rod insertion limit on the Reactor screen. If the rods approach the limit, borate a few ppm.',
        why: 'After a power reduction xenon builds for several hours, pushing the rods further in. Borating keeps them where they have room to move in both directions.',
        focus: ['ROD.OVERLAP.COUNTER', 'ROD.INSERTION_LIMIT', 'CVCS.BORON.TARGET'],
        screen: 'reactor',
      },
      {
        title: 'Reduce to 150 MWe',
        text: 'Set the load setpoint to 150 MWe.',
        check: (t) => n(t, 'GEN.MWE') < 170,
        hold: 20,
        focus: ['TURB.LOAD.SP'],
        screen: 'overview',
        speed: 20,
      },
      {
        title: 'Rods to manual',
        text: 'Switch rod control to Manual. Below 15 % load the automatic rods cannot withdraw anyway.',
        check: (_t, s) => !s.rodCtl.auto,
        focus: ['ROD.MODE'],
        screen: 'reactor',
      },
      {
        title: 'Take the turbine off line',
        text: 'Press Turbine trip. Below 50 % power (P-9) this does not trip the reactor: the steam dumps open and take the steam instead.',
        check: (t) => !b(t, 'GEN.BREAKER') && n(t, 'TURB.GV') === 0,
        focus: ['TURB.TRIP', 'DUMP.FLOW'],
        screen: 'secondary',
      },
      {
        title: 'Insert rods: make the reactor subcritical',
        text: 'Insert the control banks. Power falls; when it is below 1 %, keep inserting.',
        why: 'A negative startup rate of about −1/3 DPM is the fastest power can fall once rods are in: the longest-lived delayed neutrons take about 80 s to die away.',
        check: (t) => n(t, 'NI.PR.PCT') < 1,
        hold: 20,
        focus: ['ROD.IN', 'NI.PR.PCT', 'NI.SUR.DPM'],
        screen: 'reactor',
      },
      {
        title: 'All control banks in',
        text: 'Insert until the overlap counter reads 0. The plant is at hot standby, held there by the steam dumps.',
        check: (t) => n(t, 'ROD.OVERLAP.COUNTER') < 1,
        focus: ['ROD.IN', 'ROD.OVERLAP.COUNTER'],
        screen: 'reactor',
      },
      {
        title: 'Tutorial complete',
        text: 'The reactor is shut down at hot standby. To go further to cold shutdown: lower the steam pressure setpoint to cool down, block SI below 13.8 MPa, reduce pressure, and put RHR in service below 180 °C and 3.1 MPa (see the operator guide).',
      },
    ],
  },
];

export const tutorialById = (id: string) => TUTORIALS.find((t) => t.id === id);
