/**
 * Secondary plant: steam generators (shell side), steam lines with MSIVs,
 * the steam header, turbine-generator, condenser steam dumps, relief valves,
 * main feedwater and auxiliary feedwater.
 *
 * The plant step calls `secondaryPreStep` (controls and the header flow solve)
 * before the RCS step, and `secondaryPostStep` (SG mass/energy and the turbine
 * shaft) after it, using the RCS-to-SG heat just computed.
 */
import {
  AFW_MODE_OPTIONS,
  AFW_OFF,
  AFW_RUN,
  AFW_VALVE_MAX,
  afwStartLogic,
  arvPosition,
  DUMP_OFF,
  DUMP_PRESSURE,
  DUMP_TAVG,
  stepAfwValve,
  stepDumpCtl,
  stepFwCtl,
  type AfwCtlState,
  type DumpCtlState,
  type FwCtlState,
} from '../../control/secondaryControl';
import { MODE_AUTO, MODE_MAN } from '../../control/pzrControl';
import type { InputDef, InputValues, SimEvent, TagDef, TagValues } from '../../../../engine/types';
import {
  AFW_CAPACITY,
  AFW_TEMP,
  CST_CAPACITY,
  DUMP_CAPACITY,
  FRV_MAX_FLOW,
  FW_TEMP_FULL,
  FW_TEMP_MIN,
  MFP_CAPACITY,
  N_LOOPS,
  SG_LEVEL_HIGH_HIGH,
  SG_LEVEL_LOW_LOW,
  SG_LEVEL_SETPOINT,
  STEAM_LINE_K,
  TAVG_HFP,
  TAVG_HZP,
  TURBINE_RATED_FLOW,
  TURBINE_RATED_RPM,
  TURBINE_REF_PRESSURE,
} from '../params';
import { hL, satP } from '../../../../sim/water/water';
import {
  initSg,
  nrLevel,
  steamDensity,
  stepSg,
  tubeCoverage,
  wrLevel,
  type SgState,
} from './steamGenerator';
import { solveHeader, strokeMsivs } from './steamHeader';
import {
  controlTurbine,
  loadedTurbine,
  stepTurbineShaft,
  trippedTurbine,
  type TurbineState,
} from './turbine';

export interface SecondaryState {
  sg: SgState[];
  msiv: number[];
  headerPressure: number;
  turbineFlow: number;
  dumpFlow: number;
  turbine: TurbineState;
  dumpCtl: DumpCtlState;
  fwCtl: FwCtlState[];
  afwCtl: AfwCtlState;
  mfpRunning: boolean[];
  /** Feedwater temperature (lags turbine load through the feed heaters), °C. */
  feedTemp: number;
  cstMass: number;
  /** Commanded valve positions this step (for display). */
  frv: number[];
  afwValve: number[];
  /** Flows decided in the pre-step for the post-step, kg/s. */
  feedFlow: number[];
  afwFlow: number[];
  fwIsolated: boolean;
  /** Steam lost through a header break last step, kg/s. */
  leakFlow: number;
  /** Faults acting on the secondary plant this step. */
  condenserAvailable: boolean;
}

/** Turbine load fraction (first-stage pressure proxy) used for Tref and feed heating. */
export const turbineLoad = (s: SecondaryState) => s.turbineFlow / TURBINE_RATED_FLOW;

export function trefFor(load: number): number {
  return TAVG_HZP + (TAVG_HFP - TAVG_HZP) * Math.min(1, Math.max(0, load));
}

const feedTempFor = (load: number) => FW_TEMP_MIN + (FW_TEMP_FULL - FW_TEMP_MIN) * Math.min(1, Math.max(0, load));

// ---------------------------------------------------------------- Inputs and tags

/** Steam dump selector: Off, or Auto (steam-pressure mode off line, Tavg mode on line). */
export const DUMPS_OFF = 0;
export const DUMPS_AUTO = 1;
const DUMP_SELECT_OPTIONS = [
  { value: DUMPS_OFF, label: 'Off' },
  { value: DUMPS_AUTO, label: 'Auto' },
];

export const SECONDARY_INPUTS: InputDef[] = [
  // Turbine-generator
  { id: 'TURB.LATCH', label: 'Turbine latch (rolls to 1800 rpm)', group: 'Turbine-generator', kind: 'button', default: false },
  { id: 'TURB.SYNC', label: 'Synchronise', group: 'Turbine-generator', kind: 'button', default: false },
  { id: 'TURB.TRIP', label: 'Turbine trip', group: 'Turbine-generator', kind: 'button', default: false },
  { id: 'TURB.LOAD.SP', label: 'Load setpoint', group: 'Turbine-generator', unit: 'MWe', kind: 'analog', min: 0, max: 1050, step: 5, default: 0 },
  { id: 'TURB.LOAD.RATE', label: 'Load ramp rate', group: 'Turbine-generator', unit: 'MWe/min', kind: 'analog', min: 1, max: 100, step: 1, default: 30 },
  // Steam and feedwater
  { id: 'DUMP.MODE', label: 'Steam dumps', group: 'Steam and feedwater', kind: 'select', options: DUMP_SELECT_OPTIONS, default: DUMPS_AUTO },
  { id: 'DUMP.PSP', label: 'Steam pressure setpoint (off line)', group: 'Steam and feedwater', unit: 'MPa', kind: 'analog', min: 0.5, max: 8.0, step: 0.01, default: 7.6 },
  { id: 'MSIV.OPEN', label: 'Main steam isolation valves open', group: 'Steam and feedwater', kind: 'switch', default: true },
  { id: 'MFW.RUN', label: 'Main feedwater pumps', group: 'Steam and feedwater', kind: 'switch', default: false },
  { id: 'AFW.MODE', label: 'Auxiliary feedwater', group: 'Steam and feedwater', kind: 'select', options: AFW_MODE_OPTIONS, default: 1 },
];

export const SECONDARY_TAGS: TagDef[] = [
  ...[1, 2].flatMap((n) => {
    const g = `Steam generator ${n}`;
    return [
      { id: `SG.${n}.NR`, label: `SG ${n} narrow-range level`, group: g, unit: '%', precision: 1, min: 0, max: 100 },
      { id: `SG.${n}.WR`, label: `SG ${n} wide-range level`, group: g, unit: '%', precision: 1, min: 0, max: 100 },
      { id: `SG.${n}.PRESS`, label: `SG ${n} pressure`, group: g, unit: 'MPa', precision: 3, min: 0, max: 9 },
      { id: `SG.${n}.HEAT`, label: `SG ${n} heat transfer`, group: g, unit: 'MW', precision: 1, min: 0, max: 1800 },
      { id: `SG.${n}.STEAM`, label: `SG ${n} steam flow`, group: g, unit: 'kg/s', precision: 1, min: 0, max: 1000 },
      { id: `SG.${n}.FEED`, label: `SG ${n} feed flow`, group: g, unit: 'kg/s', precision: 1, min: 0, max: 1000 },
      { id: `SG.${n}.AFW`, label: `SG ${n} AFW flow`, group: g, unit: 'kg/s', precision: 1, min: 0, max: 80 },
      { id: `SG.${n}.FRV`, label: `SG ${n} FRV position`, group: g, unit: '%', precision: 1, min: 0, max: 100 },
      { id: `SG.${n}.ARV`, label: `SG ${n} ARV position`, group: g, unit: '%', precision: 1, min: 0, max: 100 },
      { id: `SG.${n}.SAFETY`, label: `SG ${n} safety valve open`, group: g },
      { id: `SG.${n}.MASS`, label: `SG ${n} inventory`, group: g, unit: 't', precision: 2, min: 0, max: 120 },
      { id: `SG.${n}.TUBES`, label: `SG ${n} tube bundle covered`, group: g, unit: '%', precision: 0, min: 0, max: 100 },
      { id: `MSIV.${n}.POS`, label: `MSIV ${n} position`, group: g, unit: '%', precision: 0, min: 0, max: 100 },
    ];
  }),
  { id: 'STEAM.HEADER.PRESS', label: 'Steam header pressure', group: 'Turbine-generator', unit: 'MPa', precision: 3, min: 0, max: 9 },
  { id: 'TURB.STATE', label: 'Turbine state', group: 'Turbine-generator' },
  { id: 'TURB.SPEED', label: 'Turbine speed', group: 'Turbine-generator', unit: 'rpm', precision: 0, min: 0, max: 2000 },
  { id: 'TURB.GV', label: 'Governor valve position', group: 'Turbine-generator', unit: '%', precision: 1, min: 0, max: 100 },
  { id: 'TURB.STEAM', label: 'Turbine steam flow', group: 'Turbine-generator', unit: 'kg/s', precision: 1, min: 0, max: 1800 },
  { id: 'TURB.LOAD.REF', label: 'Load reference', group: 'Turbine-generator', unit: 'MWe', precision: 1, min: 0, max: 1050 },
  { id: 'GEN.MWE', label: 'Generator output', group: 'Turbine-generator', unit: 'MWe', precision: 1, min: 0, max: 1050 },
  { id: 'GEN.BREAKER', label: 'Generator breaker closed', group: 'Turbine-generator' },
  { id: 'PLANT.EFFICIENCY', label: 'Net thermal efficiency', group: 'Turbine-generator', unit: '%', precision: 2, min: 0, max: 40 },
  { id: 'DUMP.DEMAND', label: 'Steam dump demand', group: 'Steam dumps', unit: '%', precision: 1, min: 0, max: 100 },
  { id: 'DUMP.FLOW', label: 'Steam dump flow', group: 'Steam dumps', unit: 'kg/s', precision: 1, min: 0, max: DUMP_CAPACITY },
  { id: 'DUMP.ARMED', label: 'Steam dumps armed (Tavg mode)', group: 'Steam dumps' },
  { id: 'DUMP.CTL', label: 'Steam dump control mode', group: 'Steam dumps' },
  { id: 'STEAM.LEAK', label: 'Steam line break flow', group: 'Steam dumps', unit: 'kg/s', precision: 0, min: 0, max: 600 },
  { id: 'CONDENSER.AVAILABLE', label: 'Condenser available', group: 'Steam dumps' },
  { id: 'FW.TEMP', label: 'Feedwater temperature', group: 'Feedwater', unit: '°C', precision: 1, min: 0, max: 250 },
  { id: 'MFP.1.RUNNING', label: 'Main feed pump 1 running', group: 'Feedwater' },
  { id: 'MFP.2.RUNNING', label: 'Main feed pump 2 running', group: 'Feedwater' },
  { id: 'AFW.RUNNING', label: 'AFW pumps running', group: 'Feedwater' },
  { id: 'FW.ISOLATED', label: 'Main feedwater isolated', group: 'Feedwater' },
  { id: 'CST.LEVEL', label: 'Condensate storage tank', group: 'Feedwater', unit: '%', precision: 2, min: 0, max: 100 },
];

// ---------------------------------------------------------------- Initial conditions

export interface SecondaryInitSpec {
  /** SG saturation temperature and heat load per SG from the RCS steady state. */
  sgTsat: number;
  sgHeat: number;
  /** Who takes the steam: turbine (at power), steam dumps (hot standby) or nobody (cold, RHR). */
  steamSink: 'turbine' | 'dumps' | 'none';
}

export interface SecondaryInit {
  state: SecondaryState;
  inputs: Partial<InputValues>;
}

export function initSecondary(spec: SecondaryInitSpec): SecondaryInit {
  const pSg = satPFromT(spec.sgTsat);
  const hg = satP(pSg).hg;
  const rho = 1 / satP(pSg).vg;

  let feedTemp = FW_TEMP_MIN;
  let w = 0; // steam flow per SG
  let load = 0;
  if (spec.steamSink === 'turbine') {
    // Feed temperature depends on turbine load, which depends on steam flow: iterate.
    for (let k = 0; k < 20; k++) {
      w = (spec.sgHeat * 1000) / (hg - hL(feedTemp));
      load = (N_LOOPS * w) / TURBINE_RATED_FLOW;
      feedTemp = feedTempFor(load);
    }
  } else if (spec.steamSink === 'dumps') {
    w = (spec.sgHeat * 1000) / (hg - hL(AFW_TEMP));
  }
  const ph = w > 0 ? pSg - (w / STEAM_LINE_K) ** 2 / rho : pSg;

  const sg = [0, 1].map(() => initSg(pSg, spec.sgHeat));
  const state: SecondaryState = {
    sg,
    msiv: [1, 1],
    headerPressure: ph,
    turbineFlow: spec.steamSink === 'turbine' ? N_LOOPS * w : 0,
    dumpFlow: spec.steamSink === 'dumps' ? N_LOOPS * w : 0,
    turbine: spec.steamSink === 'turbine' ? loadedTurbine(N_LOOPS * w, ph) : trippedTurbine(),
    dumpCtl: { integral: 0, armed: false, lagLoad: load, demand: 0 },
    fwCtl: [{ integral: 0 }, { integral: 0 }],
    afwCtl: { running: false, integral: [0, 0], mfwWasRunning: spec.steamSink === 'turbine' },
    mfpRunning: [spec.steamSink === 'turbine', spec.steamSink === 'turbine'],
    feedTemp,
    cstMass: 0.8 * CST_CAPACITY,
    frv: [0, 0],
    afwValve: [0, 0],
    feedFlow: [0, 0],
    afwFlow: [0, 0],
    fwIsolated: false,
    leakFlow: 0,
    condenserAvailable: true,
  };
  const inputs: Partial<InputValues> = {
    'MFW.RUN': spec.steamSink === 'turbine',
    'TURB.LOAD.SP': state.turbine.loadRef,
    'DUMP.PSP': spec.steamSink === 'dumps' ? ph : 7.6,
  };

  if (spec.steamSink === 'turbine') {
    inputs['DUMP.MODE'] = DUMPS_AUTO;
    inputs['AFW.MODE'] = 1;
    state.frv = [w / FRV_MAX_FLOW, w / FRV_MAX_FLOW];
    state.feedFlow = [w, w];
    sg.forEach((g) => {
      g.steamToHeader = w;
      g.feedFlow = w;
    });
  } else if (spec.steamSink === 'dumps') {
    // Hot standby: AFW feeds, steam dumps in pressure mode hold the header pressure.
    const dump = (N_LOOPS * w) / ((DUMP_CAPACITY * ph) / TURBINE_REF_PRESSURE);
    state.dumpCtl.integral = dump;
    state.dumpCtl.demand = dump;
    state.afwCtl.running = true;
    state.afwCtl.integral = [w, w];
    state.afwValve = [w / AFW_VALVE_MAX, w / AFW_VALVE_MAX];
    state.afwFlow = [w, w];
    inputs['DUMP.MODE'] = DUMPS_AUTO;
    inputs['AFW.MODE'] = AFW_RUN;
    sg.forEach((g) => {
      g.steamToHeader = w;
      g.afwFlow = w;
    });
  } else {
    inputs['DUMP.MODE'] = DUMPS_AUTO;
    inputs['AFW.MODE'] = AFW_OFF;
  }
  return { state, inputs };
}

function satPFromT(t: number): number {
  // Invert saturation temperature by bisection on log pressure.
  let lo = Math.log(0.005);
  let hi = Math.log(21);
  for (let k = 0; k < 80; k++) {
    const mid = 0.5 * (lo + hi);
    if (satP(Math.exp(mid)).t < t) lo = mid;
    else hi = mid;
  }
  return Math.exp(0.5 * (lo + hi));
}

// ---------------------------------------------------------------- Step

export interface SecondaryPlantSignals {
  tavg: number;
  reactorTripped: boolean;
  /** Main feedwater isolation (ESF): FRVs shut. */
  fwIsolated: boolean;
  /** An ESF signal that starts AFW (e.g. SI or FW isolation). */
  afwStart?: string;
  /** Fault effects. */
  mfwFailed?: boolean;
  afwFailed?: boolean;
  /** Condenser unavailable (loss of vacuum or offsite power): reason, if any. */
  condenserLost?: string;
  /** Steam header break coefficient (kg/s per MPa). */
  steamLeakK?: number;
  /** Ruptured-tube leak into SG 1, kg/s and kJ/kg. */
  tubeLeak?: number;
  hTubeLeak?: number;
  /** Turbine load setpoint override (grid auto-dispatch), MWe. */
  loadSetpoint?: number | null;
}

/** Controls and steam flows for this step. */
export function secondaryPreStep(
  s: SecondaryState,
  inputs: Readonly<InputValues>,
  sig: SecondaryPlantSignals,
  dt: number,
  emit: (e: SimEvent) => void,
): void {
  const levels = s.sg.map(nrLevel);

  // --- Turbine trip signals and EHC
  let turbineTrip: string | undefined;
  s.condenserAvailable = !sig.condenserLost;
  if (sig.reactorTripped) turbineTrip = 'Reactor trip';
  else if (levels.some((l) => l > SG_LEVEL_HIGH_HIGH)) turbineTrip = 'SG high-high level';
  else if (sig.condenserLost) turbineTrip = sig.condenserLost;
  controlTurbine(
    s.turbine,
    {
      latch: Boolean(inputs['TURB.LATCH']),
      trip: Boolean(inputs['TURB.TRIP']),
      speedTarget: TURBINE_RATED_RPM,
      sync: Boolean(inputs['TURB.SYNC']),
      loadSetpoint: sig.loadSetpoint ?? Number(inputs['TURB.LOAD.SP']),
      loadRate: Number(inputs['TURB.LOAD.RATE']),
    },
    s.headerPressure,
    turbineTrip,
    dt,
    emit,
  );

  // --- Steam dumps (auto: Tavg mode with the generator on line, steam-pressure mode off line)
  const dumpMode =
    Number(inputs['DUMP.MODE']) === DUMPS_OFF || !s.condenserAvailable
      ? DUMP_OFF
      : s.turbine.breaker
        ? DUMP_TAVG
        : DUMP_PRESSURE;
  const dump = stepDumpCtl(
    s.dumpCtl,
    {
      mode: dumpMode,
      manual: 0,
      pressureSetpoint: Number(inputs['DUMP.PSP']),
      headerPressure: s.headerPressure,
      tavg: sig.tavg,
      tref: trefFor(turbineLoad(s)),
      turbineLoad: turbineLoad(s),
      reactorTripped: sig.reactorTripped,
      turbineTripped: !s.turbine.latched,
    },
    dt,
  );
  s.sg.forEach((g) => (g.arvPos = arvPosition(MODE_AUTO, 0, g.p)));

  // --- MSIVs and the header flow balance
  const msivOpen = Boolean(inputs['MSIV.OPEN']);
  strokeMsivs(s.msiv, [msivOpen, msivOpen], dt);
  const hs = solveHeader({
    sgPressure: s.sg.map((g) => g.p),
    sgSteamDensity: s.sg.map(steamDensity),
    msiv: s.msiv,
    gv: s.turbine.latched ? s.turbine.gv : 0,
    dump,
    leakK: sig.steamLeakK ?? 0,
  });
  s.leakFlow = hs.leakFlow;
  s.headerPressure = hs.pressure > 0 ? hs.pressure : Math.max(...s.sg.map((g) => g.p));
  s.turbineFlow = hs.turbineFlow;
  s.dumpFlow = hs.dumpFlow;
  s.sg.forEach((g, i) => (g.steamToHeader = hs.sgFlow[i]!));

  // --- Main feedwater
  const mfw = Boolean(inputs['MFW.RUN']) && !sig.mfwFailed;
  for (let i = 0; i < N_LOOPS; i++) s.mfpRunning[i] = mfw;
  s.fwIsolated = sig.fwIsolated;
  const nMfp = s.mfpRunning.filter(Boolean).length;
  // Measured steam flow (header + relief, from last step's valve states) for 3-element control.
  const steamFlows = s.sg.map((g) => g.steamToHeader + g.arvFlow + g.safetyFlow);
  // FW isolation shuts the FRVs; the controller tracks a closed valve so it restarts smoothly.
  s.frv = s.sg.map((_, i) =>
    stepFwCtl(
      s.fwCtl[i]!,
      sig.fwIsolated || nMfp === 0 ? MODE_MAN : MODE_AUTO,
      0,
      levels[i]!,
      SG_LEVEL_SETPOINT,
      steamFlows[i]!,
      dt,
    ),
  );
  const fwDemand = s.frv.map((v) => v * FRV_MAX_FLOW);
  const fwTotal = fwDemand.reduce((a, b) => a + b, 0);
  const supply = nMfp * MFP_CAPACITY;
  const fwScale = fwTotal > 0 ? Math.min(1, supply / fwTotal) : 0;
  s.feedFlow = fwDemand.map((d) => d * fwScale);

  // --- Auxiliary feedwater
  const lowLow = levels.some((l) => l < SG_LEVEL_LOW_LOW);
  const started = afwStartLogic(s.afwCtl, Number(inputs['AFW.MODE']), lowLow, nMfp > 0 && !sig.fwIsolated, sig.afwStart);
  if (started) emit({ kind: 'message', text: `AFW pumps auto-started: ${started}` });
  s.afwValve = s.sg.map((_, i) => stepAfwValve(s.afwCtl, i, MODE_AUTO, 0, levels[i]!, SG_LEVEL_SETPOINT, dt));
  if (sig.afwFailed) s.afwCtl.running = false;
  const afwDemand = s.afwValve.map((v) => (s.afwCtl.running && s.cstMass > 0 ? v * AFW_VALVE_MAX : 0));
  const afwTotal = afwDemand.reduce((a, b) => a + b, 0);
  const afwScale = afwTotal > 0 ? Math.min(1, AFW_CAPACITY / afwTotal) : 0;
  s.afwFlow = afwDemand.map((d) => d * afwScale);
}

/** SG mass/energy balance with this step's primary heat; turbine shaft; feed heating. */
export function secondaryPostStep(
  s: SecondaryState,
  sgHeat: readonly number[],
  dt: number,
  emit: (e: SimEvent) => void,
  tubeLeak = 0,
  hTubeLeak = 0,
): void {
  s.feedTemp += (feedTempFor(turbineLoad(s)) - s.feedTemp) * (1 - Math.exp(-dt / 120));
  const hFeed = hL(s.feedTemp);
  const hAfw = hL(AFW_TEMP);
  s.sg.forEach((g, i) =>
    stepSg(
      g,
      {
        heatMW: sgHeat[i]!,
        feed: s.feedFlow[i]!,
        hFeed,
        afw: s.afwFlow[i]!,
        hAfw,
        steamToHeader: g.steamToHeader,
        tubeLeak: i === 0 ? tubeLeak : 0,
        hTubeLeak,
      },
      dt,
    ),
  );
  s.cstMass = Math.max(0, s.cstMass - dt * (s.afwFlow[0]! + s.afwFlow[1]!));
  stepTurbineShaft(s.turbine, s.turbineFlow, s.headerPressure, dt, emit);
}

/** Inputs the RCS needs from the secondary side. */
export const sgSaturationTemps = (s: SecondaryState) => s.sg.map((g) => g.t);
export const sgCoverage = (s: SecondaryState) => s.sg.map(tubeCoverage);
export const sgLevels = (s: SecondaryState) => s.sg.map(nrLevel);

export function turbineStateLabel(t: TurbineState): string {
  if (!t.latched) return t.speed > 1 ? 'Tripped (coasting)' : 'Tripped';
  if (t.breaker) return 'On line';
  return `Rolling → ${Math.round(t.speedRef)} rpm`;
}

export function readSecondary(s: SecondaryState, coreThermalMW: number, out: TagValues): void {
  s.sg.forEach((g, i) => {
    const n = i + 1;
    out[`SG.${n}.NR`] = nrLevel(g);
    out[`SG.${n}.WR`] = wrLevel(g);
    out[`SG.${n}.PRESS`] = g.p;
    out[`SG.${n}.HEAT`] = g.heat;
    out[`SG.${n}.STEAM`] = g.steamToHeader + g.arvFlow + g.safetyFlow;
    out[`SG.${n}.FEED`] = g.feedFlow;
    out[`SG.${n}.AFW`] = g.afwFlow;
    out[`SG.${n}.FRV`] = s.frv[i]! * 100;
    out[`SG.${n}.ARV`] = g.arvPos * 100;
    out[`SG.${n}.SAFETY`] = g.safetyOpen;
    out[`SG.${n}.MASS`] = g.m / 1000;
    out[`SG.${n}.TUBES`] = tubeCoverage(g) * 100;
    out[`MSIV.${n}.POS`] = s.msiv[i]! * 100;
  });
  const t = s.turbine;
  out['STEAM.HEADER.PRESS'] = s.headerPressure;
  out['TURB.STATE'] = turbineStateLabel(t);
  out['TURB.SPEED'] = t.speed;
  out['TURB.GV'] = t.gv * 100;
  out['TURB.STEAM'] = s.turbineFlow;
  out['TURB.LOAD.REF'] = t.loadRef;
  out['GEN.MWE'] = t.mwe;
  out['GEN.BREAKER'] = t.breaker;
  out['PLANT.EFFICIENCY'] = coreThermalMW > 1 ? (Math.max(0, t.mwe) / coreThermalMW) * 100 : 0;
  out['DUMP.DEMAND'] = s.dumpCtl.demand * 100;
  out['DUMP.FLOW'] = s.dumpFlow;
  out['DUMP.ARMED'] = s.dumpCtl.armed;
  out['FW.TEMP'] = s.feedTemp;
  out['MFP.1.RUNNING'] = s.mfpRunning[0]!;
  out['MFP.2.RUNNING'] = s.mfpRunning[1]!;
  out['AFW.RUNNING'] = s.afwCtl.running;
  out['FW.ISOLATED'] = s.fwIsolated;
  out['DUMP.CTL'] = !s.condenserAvailable ? 'Unavailable' : s.turbine.breaker ? 'Tavg' : 'Steam pressure';
  out['STEAM.LEAK'] = s.leakFlow;
  out['CONDENSER.AVAILABLE'] = s.condenserAvailable;
  out['CST.LEVEL'] = (s.cstMass / CST_CAPACITY) * 100;
}
