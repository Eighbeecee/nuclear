/**
 * Secondary plant controllers: steam dumps, atmospheric relief valves, main
 * feedwater (3-element) and auxiliary feedwater level control.
 */
import {
  AFW_CAPACITY,
  ARV_BAND,
  ARV_SETPOINT,
  DUMP_ARM_LAG_TAU,
  DUMP_ARM_LOAD_DROP,
  DUMP_TAVG_BAND,
  DUMP_TAVG_DEADBAND,
  FRV_MAX_FLOW,
  TAVG_HZP,
} from '../sim/params';
import { MODE_AUTO } from './pzrControl';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// ---------------------------------------------------------------- Steam dumps
export const DUMP_OFF = 0;
export const DUMP_MANUAL = 1;
export const DUMP_PRESSURE = 2;
export const DUMP_TAVG = 3;
export const DUMP_MODE_OPTIONS = [
  { value: DUMP_OFF, label: 'Off' },
  { value: DUMP_MANUAL, label: 'Manual' },
  { value: DUMP_PRESSURE, label: 'Steam pressure' },
  { value: DUMP_TAVG, label: 'Tavg' },
];

export interface DumpCtlState {
  integral: number;
  armed: boolean;
  /** Lagged turbine load fraction, for detecting a load rejection. */
  lagLoad: number;
  demand: number;
}

export interface DumpCtlInputs {
  mode: number;
  manual: number; // 0–1
  pressureSetpoint: number;
  headerPressure: number;
  tavg: number;
  tref: number;
  turbineLoad: number; // fraction of rated
  reactorTripped: boolean;
  turbineTripped: boolean;
}

export function stepDumpCtl(s: DumpCtlState, inp: DumpCtlInputs, dt: number): number {
  s.lagLoad += (inp.turbineLoad - s.lagLoad) * (1 - Math.exp(-dt / DUMP_ARM_LAG_TAU));
  let demand = 0;
  if (inp.mode === DUMP_MANUAL) {
    demand = clamp01(inp.manual);
    s.integral = demand;
  } else if (inp.mode === DUMP_PRESSURE) {
    const err = inp.headerPressure - inp.pressureSetpoint;
    const p = err / 0.33;
    const raw = p + s.integral;
    if (raw > 0 && raw < 1) s.integral += (err / 0.33 / 60) * dt;
    s.integral = clamp01(s.integral);
    demand = clamp01(raw);
  } else if (inp.mode === DUMP_TAVG) {
    // Armed by a reactor trip, turbine trip or large load rejection; the deadband keeps them shut otherwise.
    const armSignal = inp.reactorTripped || inp.turbineTripped || s.lagLoad - inp.turbineLoad > DUMP_ARM_LOAD_DROP;
    const ref = inp.reactorTripped ? TAVG_HZP : inp.tref;
    const db = inp.reactorTripped ? 0 : DUMP_TAVG_DEADBAND;
    const raw = clamp01((inp.tavg - ref - db) / DUMP_TAVG_BAND);
    if (armSignal) s.armed = true;
    else if (raw <= 0) s.armed = false;
    demand = s.armed ? raw : 0;
    s.integral = demand;
  } else {
    s.integral = 0;
  }
  s.demand = demand;
  return demand;
}

// ---------------------------------------------------------------- Atmospheric relief valves
export function arvPosition(mode: number, manual: number, pressure: number): number {
  return mode === MODE_AUTO ? clamp01((pressure - ARV_SETPOINT) / ARV_BAND) : clamp01(manual);
}

// ---------------------------------------------------------------- Main feedwater (3-element)
const FW_KP = 10; // kg/s per % level error
const FW_TI = 200; // s

export interface FwCtlState {
  integral: number; // kg/s
}

/** Returns the feedwater regulating valve position (0–1). */
export function stepFwCtl(
  s: FwCtlState,
  mode: number,
  manualValve: number,
  level: number,
  setpoint: number,
  steamFlow: number,
  dt: number,
): number {
  const err = setpoint - level;
  if (mode !== MODE_AUTO) {
    s.integral = manualValve * FRV_MAX_FLOW - steamFlow - FW_KP * err;
    return clamp01(manualValve);
  }
  const demand = steamFlow + FW_KP * err + s.integral;
  if (demand > 0 && demand < FRV_MAX_FLOW) s.integral += ((FW_KP / FW_TI) * err) * dt;
  return clamp01(demand / FRV_MAX_FLOW);
}

// ---------------------------------------------------------------- Auxiliary feedwater
export const AFW_OFF = 0;
export const AFW_AUTO = 1;
export const AFW_RUN = 2;
export const AFW_MODE_OPTIONS = [
  { value: AFW_OFF, label: 'Off' },
  { value: AFW_AUTO, label: 'Auto (start on signal)' },
  { value: AFW_RUN, label: 'Run' },
];
const AFW_KP = 2; // kg/s per %
const AFW_TI = 300; // s
/** Maximum flow through one AFW control valve, kg/s. */
export const AFW_VALVE_MAX = AFW_CAPACITY;

export interface AfwCtlState {
  running: boolean;
  integral: number[];
  /** Main feedwater pumps were running last step (for the loss-of-MFW auto-start). */
  mfwWasRunning: boolean;
}

/** AFW pump start logic. Returns a reason when an automatic start occurs. */
export function afwStartLogic(
  s: AfwCtlState,
  mode: number,
  lowLowLevel: boolean,
  mfwRunning: boolean,
  esfSignal?: string,
): string | undefined {
  let started: string | undefined;
  if (mode === AFW_OFF) s.running = false;
  else if (mode === AFW_RUN) s.running = true;
  else if (!s.running) {
    if (lowLowLevel) started = 'SG low-low level';
    else if (esfSignal) started = esfSignal;
    else if (s.mfwWasRunning && !mfwRunning) started = 'loss of main feedwater';
    if (started) s.running = true;
  }
  s.mfwWasRunning = mfwRunning;
  return started;
}

/** AFW valve position (0–1) for one SG. */
export function stepAfwValve(
  s: AfwCtlState,
  i: number,
  mode: number,
  manualValve: number,
  level: number,
  setpoint: number,
  dt: number,
): number {
  const err = setpoint - level;
  if (mode !== MODE_AUTO) {
    s.integral[i] = manualValve * AFW_VALVE_MAX - AFW_KP * err;
    return clamp01(manualValve);
  }
  const demand = AFW_KP * err + s.integral[i]!;
  if (demand > 0 && demand < AFW_VALVE_MAX) s.integral[i] = s.integral[i]! + ((AFW_KP / AFW_TI) * err) * dt;
  return clamp01(demand / AFW_VALVE_MAX);
}
