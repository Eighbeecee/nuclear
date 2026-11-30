/**
 * Scenario library. Conditions read plant indications (tags) once a second.
 * An objective counts when its condition holds for `hold` seconds; with
 * `sequential`, objectives must be met in order.
 */
import { procedureEntered } from '../../../../sim/procedures/runtime';
import type { InitialCondition, InputValues, TagValues } from '../../../../engine/types';
import { decayHeatAfterShutdown } from '../core/decayHeat';
import { equilibriumPoisons, stepPoisons } from '../core/poisons';
import type { FaultId } from './faults';
import type { Unit1State } from './state';

type Cond = (t: TagValues, s: Unit1State) => boolean;

export interface ObjectiveDef {
  label: string;
  check: Cond;
  /** Seconds the condition must hold continuously. */
  hold?: number;
}
export interface FailureDef {
  label: string;
  check: Cond;
}
export interface ScenarioEvent {
  /** Simulated seconds after the start. */
  at: number;
  fault?: FaultId;
  message?: string;
}
export interface ScenarioDef {
  id: string;
  title: string;
  category: 'Operations' | 'Faults';
  difficulty: 1 | 2 | 3;
  ic: InitialCondition;
  summary: string;
  briefing: string[];
  setup?: (s: Unit1State, inputs: InputValues) => void;
  events?: ScenarioEvent[];
  objectives: ObjectiveDef[];
  sequential?: boolean;
  failures: FailureDef[];
  /** Fails when simulated time exceeds this, seconds. */
  timeLimit?: number;
}

// ---------------------------------------------------------------- Condition helpers
const n = (t: TagValues, id: string) => Number(t[id]);
const b = (t: TagValues, id: string) => Boolean(t[id]);
const between = (v: number, lo: number, hi: number) => v >= lo && v <= hi;

const tripped: FailureDef = { label: 'Reactor trip', check: (t) => b(t, 'RPS.TRIPPED') };
const saturated: FailureDef = { label: 'Core exit reached saturation (subcooling lost)', check: (t) => n(t, 'CORE.SUBCOOLING') < 1 };
/** Shut down, subcooled, pressurizer level on scale, SGs with inventory. */
const stableShutdown: Cond = (t) =>
  n(t, 'NI.PR.PCT') < 1 &&
  n(t, 'CORE.SUBCOOLING') > 15 &&
  between(n(t, 'PZR.LEVEL'), 10, 90) &&
  n(t, 'SG.1.NR') > 20 &&
  n(t, 'SG.2.NR') > 20;
const stableObjective = (hold = 600): ObjectiveDef => ({
  label: `Plant shut down and stable for ${hold / 60} minutes: power below 1 %, subcooling above 15 K, pressurizer level 10–90 %, both SG levels above 20 %`,
  check: stableShutdown,
  hold,
});

// ---------------------------------------------------------------- Library
export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'startup',
    title: 'Approach to criticality',
    category: 'Operations',
    difficulty: 1,
    ic: 'hot-standby',
    summary: 'Withdraw the control banks and bring the reactor critical, then hold it steady in the intermediate range.',
    briefing: [
      'The plant is at hot standby with the shutdown banks out. The estimated critical position (ECP) is control bank D at about 120 steps.',
      'Use manual rods. Withdraw in steps and let the source range settle between pulls; the count rate climbs faster as you approach criticality.',
      'Past criticality the startup rate stays positive with the rods still. Aim for about 0.5 DPM, then insert rods to level off.',
      'Keep the startup rate below 2 DPM. A runaway trips the reactor on the source or intermediate range.',
    ],
    sequential: true,
    objectives: [
      { label: 'Achieve criticality: startup rate above 0.2 DPM for 30 s', check: (t) => n(t, 'NI.SUR.DPM') > 0.2, hold: 30 },
      {
        label: 'Stabilise in the intermediate range (1e-8 to 1e-6 A) with |startup rate| below 0.1 DPM for 5 minutes',
        check: (t) => between(n(t, 'NI.IR.AMPS'), 1e-8, 1e-6) && Math.abs(n(t, 'NI.SUR.DPM')) < 0.1,
        hold: 300,
      },
    ],
    failures: [tripped, { label: 'Startup rate exceeded 2 DPM', check: (t) => n(t, 'NI.SUR.DPM') > 2 }],
  },
  {
    id: 'heatup',
    title: 'Heat-up to hot standby',
    category: 'Operations',
    difficulty: 2,
    ic: 'cold-shutdown',
    summary: 'Take RHR out of service and heat the plant to hot standby on pump heat, keeping the coolant subcooled.',
    briefing: [
      'The plant is in cold shutdown at 60 °C and 2.8 MPa with RHR in service and both RCPs running.',
      'Switch RHR off; pump heat warms the plant at about 30 K/h. At 100× speed this takes a few minutes of real time.',
      'Raise the pressurizer pressure setpoint ahead of the temperature, keeping core exit subcooling above 15 K. Low-pressure SI is blocked below 13.8 MPa and arms by itself above it.',
      'Finish at Tavg 289–294 °C and 15.2–15.8 MPa. The steam dumps hold the steam generators at no-load pressure once there.',
    ],
    objectives: [
      { label: 'Take RHR out of service', check: (t) => !b(t, 'RHR.IN_SERVICE') },
      {
        label: 'Reach hot standby: Tavg 289–294 °C and pressure 15.2–15.8 MPa for 2 minutes',
        check: (t) => between(n(t, 'RCS.TAVG'), 289, 294) && between(n(t, 'PZR.PRESS'), 15.2, 15.8),
        hold: 120,
      },
    ],
    failures: [
      { label: 'Subcooling margin fell below 10 K', check: (t) => n(t, 'CORE.SUBCOOLING') < 10 },
      { label: 'Safety injection actuated', check: (t) => b(t, 'ESF.SI.ACTIVE') },
      { label: 'Inadvertent criticality', check: (t) => n(t, 'CORE.KEFF') >= 1 },
    ],
  },
  {
    id: 'ascension',
    title: 'Power ascension',
    category: 'Operations',
    difficulty: 2,
    ic: 'hot-zero-power',
    summary: 'From a critical reactor at zero power, bring the unit onto the grid and up to full load.',
    briefing: [
      'The reactor is just critical at hot zero power, with rods in manual and the steam dumps carrying the steam.',
      'Raise power slowly with rods (or dilution). Start the main feedwater pumps before the AFW pumps run out of capacity (around 4 %).',
      'Latch the turbine; it rolls to 1800 rpm. Synchronise before power reaches 25 %, or the low-setpoint power range trip fires.',
      'Raise the load setpoint, and put rods in automatic once turbine load is above 15 %. Xenon will build as power rises, so dilute as needed.',
    ],
    sequential: true,
    objectives: [
      { label: 'Raise reactor power to 5 %', check: (t) => n(t, 'NI.PR.PCT') > 5, hold: 30 },
      { label: 'Start main feedwater', check: (t) => b(t, 'MFP.1.RUNNING') },
      { label: 'Synchronise the generator', check: (t) => b(t, 'GEN.BREAKER') },
      { label: 'Reach 500 MWe', check: (t) => n(t, 'GEN.MWE') > 500, hold: 60 },
      { label: 'Reach 950 MWe with rods in automatic', check: (t) => n(t, 'GEN.MWE') > 950 && t['ROD.MODE'] === 'Auto', hold: 120 },
    ],
    failures: [tripped],
  },
  {
    id: 'load-follow',
    title: 'Load following',
    category: 'Operations',
    difficulty: 2,
    ic: 'power-100',
    summary: 'The grid asks for less overnight: reduce to 600–650 MWe, hold it, then return to full load against building xenon.',
    briefing: [
      'The unit is at full power with rods in automatic.',
      'Reduce the generator to 600–650 MWe. Auto rods follow the turbine; watch the rod insertion limit.',
      'Hold there for 30 minutes. Xenon builds after a power reduction and pushes rods in further.',
      'Return to at least 950 MWe. Rods alone may not be enough: dilute boron to give them room. Keep Tavg within 4 K of Tref throughout.',
    ],
    sequential: true,
    objectives: [
      { label: 'Reduce output to 600–650 MWe', check: (t) => between(n(t, 'GEN.MWE'), 600, 650), hold: 60 },
      { label: 'Hold 600–650 MWe for 30 minutes', check: (t) => between(n(t, 'GEN.MWE'), 600, 650), hold: 1800 },
      { label: 'Return to at least 950 MWe', check: (t) => n(t, 'GEN.MWE') >= 950, hold: 120 },
    ],
    failures: [tripped, { label: 'Tavg more than 4 K from Tref', check: (t) => Math.abs(n(t, 'RCS.TAVG') - n(t, 'RCS.TREF')) > 4 }],
    timeLimit: 4 * 3600,
  },
  {
    id: 'xenon-restart',
    title: 'Restart against xenon',
    category: 'Operations',
    difficulty: 3,
    ic: 'hot-standby',
    summary: 'The reactor tripped from full power two hours ago. Restart it before the xenon peak makes that impossible.',
    briefing: [
      'The reactor tripped from 100 % two hours ago. It is at hot standby with all control rods in and boron still at the full-power value (about 1116 ppm).',
      'Xenon is building toward a peak about 7 hours after the trip, adding more negative reactivity every minute.',
      'Withdraw rods (and dilute if needed) to regain criticality, then raise power to 10 % within 4 hours of the start.',
      'Dilution is slow (about 2.5 ppm/min, or roughly 25 pcm/min). Start early if you need it.',
    ],
    setup(s, inputs) {
      const twoHours = 7200;
      const p = equilibriumPoisons(1);
      for (let t = 0; t < twoHours; t += 60) stepPoisons(p, 0, 60);
      s.core.poisons = p;
      s.core.decayHeat = decayHeatAfterShutdown(1, twoHours);
      s.boron = 1116;
      inputs['CVCS.BORON.TARGET'] = 1116;
    },
    sequential: true,
    objectives: [
      { label: 'Restore criticality: startup rate above 0.1 DPM for 20 s', check: (t) => n(t, 'NI.SUR.DPM') > 0.1, hold: 20 },
      { label: 'Reach 10 % power', check: (t) => n(t, 'NI.PR.PCT') > 10, hold: 60 },
    ],
    failures: [tripped],
    timeLimit: 4 * 3600,
  },
  {
    id: 'rcp-trip',
    title: 'Reactor coolant pump trip',
    category: 'Faults',
    difficulty: 1,
    ic: 'power-100',
    summary: 'A reactor coolant pump trips at full power. Bring the plant to a stable shutdown.',
    briefing: [
      'The unit is at full power. Something is about to go wrong.',
      'Respond to what happens and bring the plant to a safe, stable shutdown.',
    ],
    events: [{ at: 60, fault: 'RCP1_TRIP' }],
    objectives: [{ label: 'Enter the procedure for it (AOP-RCP or E-0)', check: (t) => procedureEntered(t, ['AOP-RCP', 'E-0']) }, stableObjective()],
    failures: [saturated],
  },
  {
    id: 'loss-of-feed',
    title: 'Loss of main feedwater',
    category: 'Faults',
    difficulty: 2,
    ic: 'power-100',
    summary: 'Both main feed pumps trip at full power. Keep the steam generators supplied and reach a stable shutdown.',
    briefing: [
      'The unit is at full power. The main feedwater system is about to fail.',
      'The steam generators boil dry within minutes without feed. Make sure auxiliary feedwater is running and restoring level.',
      'Cold AFW overcools the plant if you let it run flat out for too long; watch Tavg and pressurizer level.',
    ],
    events: [{ at: 60, fault: 'MFW_LOSS' }],
    objectives: [{ label: 'Enter the procedure for it (AOP-FW or E-0)', check: (t) => procedureEntered(t, ['AOP-FW', 'E-0']) }, stableObjective()],
    failures: [saturated, { label: 'Pressurizer safety valve lifted', check: (t) => b(t, 'PZR.SAFETY.OPEN') }],
  },
  {
    id: 'stuck-porv',
    title: 'Stuck-open PORV',
    category: 'Faults',
    difficulty: 2,
    ic: 'power-50',
    summary: 'A pressurizer relief valve sticks open. Find it, isolate it and recover pressure.',
    briefing: [
      'The unit is at 50 % power. Watch the pressurizer.',
      'A stuck-open PORV drains steam from the pressurizer. Its block valves can isolate it.',
      'If pressure falls far enough, the reactor trips and safety injection starts. Reset SI once it is no longer needed.',
    ],
    events: [{ at: 60, fault: 'PORV_STUCK' }],
    objectives: [
      { label: 'Close the PORV block valves', check: (t) => b(t, 'PZR.BLOCK.CLOSED') },
      {
        label: 'Pressure restored above 15 MPa, SI reset and subcooling above 15 K for 10 minutes',
        check: (t) => n(t, 'PZR.PRESS') > 15 && !b(t, 'ESF.SI.ACTIVE') && n(t, 'CORE.SUBCOOLING') > 15,
        hold: 600,
      },
    ],
    failures: [saturated],
  },
  {
    id: 'sgtr',
    title: 'Steam generator tube rupture',
    category: 'Faults',
    difficulty: 3,
    ic: 'power-100',
    summary: 'A tube breaks in steam generator 1. Stop the leak without releasing contaminated steam to the atmosphere.',
    briefing: [
      'The unit is at full power. Steam generator 1 is about to develop a tube rupture.',
      'Reactor coolant leaks into SG 1 for as long as RCS pressure is above SG 1 pressure.',
      'To stop the leak, cool down using the steam dumps (lower the steam pressure setpoint), then reduce RCS pressure toward SG 1 pressure with spray. Keep subcooling above 15 K, and reset SI when appropriate.',
      'Do not let SG 1 lift its safety valves or overfill.',
    ],
    events: [{ at: 60, fault: 'SGTR' }],
    objectives: [{ label: 'Enter the procedure for it (AOP-SGTR or E-0)', check: (t) => procedureEntered(t, ['AOP-SGTR', 'E-0']) }, 
      { label: 'Stop the leak: SG 1 tube leak below 2 kg/s for 5 minutes', check: (t) => n(t, 'SG.1.TUBE_LEAK') < 2, hold: 300 },
      { label: 'Reactor shut down and core exit subcooling above 15 K', check: (t) => n(t, 'NI.PR.PCT') < 1 && n(t, 'CORE.SUBCOOLING') > 15, hold: 120 },
    ],
    failures: [
      saturated,
      { label: 'SG 1 safety valve lifted: contaminated steam released', check: (t) => b(t, 'SG.1.SAFETY') },
      { label: 'SG 1 overfilled (narrow range above 95 %)', check: (t) => n(t, 'SG.1.NR') > 95 },
    ],
  },
  {
    id: 'sbloca',
    title: 'Small-break LOCA',
    category: 'Faults',
    difficulty: 3,
    ic: 'power-100',
    summary: 'A cold-leg break drains the reactor coolant system. Make sure injection keeps up and the core stays covered and subcooled.',
    briefing: [
      'The unit is at full power. A small break is about to open on a cold leg.',
      'Pressurizer level and pressure fall. Expect a reactor trip and safety injection.',
      'Keep SI running while it is needed and maximise charging. Pressure settles where injection matches the leak.',
    ],
    events: [{ at: 60, fault: 'SBLOCA' }],
    objectives: [{ label: 'Enter the procedure for it (E-0)', check: (t) => procedureEntered(t, ['E-0']) }, 
      {
        label: 'Reactor shut down, pressurizer level above 20 % and subcooling above 15 K for 10 minutes',
        check: (t) => n(t, 'NI.PR.PCT') < 1 && n(t, 'PZR.LEVEL') > 20 && n(t, 'CORE.SUBCOOLING') > 15,
        hold: 600,
      },
    ],
    failures: [saturated],
  },
  {
    id: 'loop',
    title: 'Loss of offsite power',
    category: 'Faults',
    difficulty: 2,
    ic: 'power-100',
    summary: 'Offsite power is lost. Cool the core by natural circulation with the steam generators fed by AFW.',
    briefing: [
      'The unit is at full power. The grid connection is about to fail.',
      'Without offsite power the RCPs, main feed pumps, pressurizer heaters and condenser are lost. Diesels supply AFW, charging and SI.',
      'With no condenser, steam goes to atmosphere through the SG relief valves. Natural circulation should establish within minutes.',
    ],
    events: [{ at: 60, fault: 'LOOP' }],
    objectives: [{ label: 'Enter the procedure for it (E-0 or ES-0.1)', check: (t) => procedureEntered(t, ['E-0', 'ES-0.1']) }, 
      {
        label: 'Natural circulation: power below 1 %, loop ΔT below 25 K and subcooling above 15 K for 10 minutes',
        check: (t) => n(t, 'NI.PR.PCT') < 1 && n(t, 'RCS.L1.DT') < 25 && n(t, 'CORE.SUBCOOLING') > 15,
        hold: 600,
      },
      { label: 'Both SG levels above 20 % on AFW', check: (t) => n(t, 'SG.1.NR') > 20 && n(t, 'SG.2.NR') > 20, hold: 120 },
    ],
    failures: [saturated],
  },
  {
    id: 'tavg-fail',
    title: 'Tavg channel failure',
    category: 'Faults',
    difficulty: 2,
    ic: 'power-100',
    summary: 'A control channel fails and automatic rod control starts misbehaving. Diagnose it and take control.',
    briefing: [
      'The unit is at full power with rods in automatic.',
      'Watch the rods and the coolant temperatures. Compare the indicated Tavg with the loop hot and cold leg temperatures.',
      'If automatic control is acting on bad information, take manual control and restore the real Tavg to Tref.',
    ],
    events: [{ at: 120, fault: 'TAVG_HIGH' }],
    sequential: true,
    objectives: [
      { label: 'Place rod control in manual', check: (t) => t['ROD.MODE'] === 'Manual' },
      {
        label: 'Restore the true loop Tavg to within 1.5 K of Tref for 5 minutes',
        check: (t) => Math.abs(n(t, 'RCS.TAVG.TRUE') - n(t, 'RCS.TREF')) < 1.5,
        hold: 300,
      },
    ],
    failures: [tripped],
  },
  {
    id: 'mslb',
    title: 'Steam line break',
    category: 'Faults',
    difficulty: 3,
    ic: 'power-100',
    summary: 'A main steam line breaks downstream of the MSIVs. Isolate it before the overcooling causes trouble.',
    briefing: [
      'The unit is at full power. A main steam line is about to break downstream of the MSIVs.',
      'The break overcools the RCS; with a negative moderator coefficient that adds reactivity.',
      'Isolate the break and bring the plant to a stable shutdown. Do not let the reactor return to power after the trip.',
    ],
    events: [{ at: 60, fault: 'MSLB' }],
    objectives: [
      { label: 'Isolate the break: MSIVs closed', check: (t) => n(t, 'MSIV.1.POS') === 0 && n(t, 'MSIV.2.POS') === 0 },
      stableObjective(300),
    ],
    failures: [saturated, { label: 'Return to power after the trip', check: (t) => b(t, 'RPS.TRIPPED') && n(t, 'NI.PR.PCT') > 5 }],
  },
];

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);
