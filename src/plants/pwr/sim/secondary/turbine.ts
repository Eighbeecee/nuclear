/**
 * Turbine-generator with a simplified electro-hydraulic control system (EHC).
 *
 * States: TRIPPED (stop valves shut) → LATCHED, rolling under speed control
 * toward a speed target → SYNCHRONISED (breaker closed, speed locked to the
 * grid) under load control, which ramps a load reference toward the load setpoint.
 *
 * Mechanical power = steam flow × effective enthalpy drop. Unsynchronised
 * speed follows the swing equation with windage and friction losses.
 */
import type { SimEvent } from '../../../../engine/types';
import {
  GENERATOR_MVA,
  SYNC_MIN_LOAD,
  SYNC_WINDOW_RPM,
  TURBINE_ACCEL_RPM_PER_MIN,
  TURBINE_DH_EFF,
  TURBINE_INERTIA_H,
  TURBINE_LOSS_MW,
  TURBINE_OVERSPEED_RPM,
  TURBINE_RATED_RPM,
  TURBINE_REF_PRESSURE,
  TURBINE_VALVE_CAPACITY,
} from '../params';

export interface TurbineState {
  latched: boolean;
  breaker: boolean;
  /** Shaft speed, rpm. */
  speed: number;
  /** Governor valve position, 0–1. */
  gv: number;
  /** Ramped speed reference (rolling) or load reference (synchronised). */
  speedRef: number;
  loadRef: number;
  integral: number;
  /** Mechanical power and generator output, MW. */
  mech: number;
  mwe: number;
  tripCause: string;
  prevLatch: boolean;
  prevSync: boolean;
  /**
   * Grid frequency, per unit, when the unit runs on the shared grid (C4).
   * Undefined: the plant's own grid, which holds rated speed. Zero: the grid
   * is dead.
   */
  freqPu?: number;
}

/** Governor droop on the shared grid, and the most the droop may move the load reference (fraction of rating). */
const DROOP = 0.05;
const DROOP_LIMIT = 0.1;
/** Below this grid frequency (per unit) the generator protection trips the turbine. */
const UNDERFREQUENCY_TRIP = 0.95;

/** The load-reference change the governor's droop asks for at grid frequency `f` (per unit), MW. */
export function droopMW(f: number | undefined): number {
  if (f === undefined || f <= 0) return 0;
  const rated = 0.9 * GENERATOR_MVA;
  return Math.max(-DROOP_LIMIT * rated, Math.min(DROOP_LIMIT * rated, (-(f - 1) / DROOP) * rated));
}

export interface TurbineInputs {
  latch: boolean;
  trip: boolean;
  speedTarget: number;
  sync: boolean;
  loadSetpoint: number;
  loadRate: number; // MWe/min
}

/** Effective enthalpy drop (to electrical output) at throttle pressure `ph`, kJ/kg. */
export const turbineDh = (ph: number) => TURBINE_DH_EFF * Math.pow(Math.max(ph, 0.05) / TURBINE_REF_PRESSURE, 0.2);
const loss = (speed: number) => TURBINE_LOSS_MW * (speed / TURBINE_RATED_RPM) ** 2;

export function trippedTurbine(): TurbineState {
  return {
    latched: false,
    breaker: false,
    speed: 0,
    gv: 0,
    speedRef: 0,
    loadRef: 0,
    integral: 0,
    mech: 0,
    mwe: 0,
    tripCause: '',
    prevLatch: false,
    prevSync: false,
  };
}

/** A synchronised turbine carrying steam flow `w` at header pressure `ph` in steady state. */
export function loadedTurbine(w: number, ph: number): TurbineState {
  const s = trippedTurbine();
  s.latched = true;
  s.breaker = true;
  s.speed = TURBINE_RATED_RPM;
  s.speedRef = TURBINE_RATED_RPM;
  s.gv = (w * TURBINE_REF_PRESSURE) / (TURBINE_VALVE_CAPACITY * ph);
  s.mech = (w * turbineDh(ph)) / 1000;
  s.mwe = s.mech - loss(TURBINE_RATED_RPM);
  s.loadRef = s.mwe;
  s.integral = s.gv - feedForward(s.loadRef, ph);
  return s;
}

/** Governor valve position expected to produce `mwe` at header pressure `ph`. */
function feedForward(mwe: number, ph: number): number {
  const perGv = (TURBINE_VALVE_CAPACITY * (ph / TURBINE_REF_PRESSURE) * turbineDh(ph)) / 1000;
  return perGv > 0 ? (mwe + loss(TURBINE_RATED_RPM)) / perGv : 0;
}

export function tripTurbine(s: TurbineState, cause: string, emit: (e: SimEvent) => void): void {
  if (!s.latched) return;
  s.latched = false;
  s.breaker = false;
  s.gv = 0;
  s.loadRef = 0;
  s.integral = 0;
  s.tripCause = cause;
  emit({ kind: 'message', text: `TURBINE TRIP: ${cause}` });
}

/** Operator commands and governor valve control. Call before the header solve. */
export function controlTurbine(
  s: TurbineState,
  inp: TurbineInputs,
  ph: number,
  tripSignal: string | undefined,
  dt: number,
  emit: (e: SimEvent) => void,
): void {
  if (inp.trip) tripTurbine(s, 'Manual trip', emit);
  if (tripSignal) tripTurbine(s, tripSignal, emit);

  if (inp.latch && !s.prevLatch && !s.latched) {
    if (tripSignal || inp.trip) emit({ kind: 'message', text: `Turbine latch refused: ${tripSignal ?? 'manual trip held'}` });
    else {
      s.latched = true;
      s.tripCause = '';
      s.speedRef = s.speed;
      s.integral = 0;
      emit({ kind: 'message', text: 'Turbine latched' });
    }
  }
  s.prevLatch = inp.latch;

  if (inp.sync && !s.prevSync && s.latched && !s.breaker) {
    const gridRpm = TURBINE_RATED_RPM * (s.freqPu ?? 1);
    if (s.freqPu === 0) {
      emit({ kind: 'message', text: 'Synchronising refused: no voltage on the grid' });
    } else if (Math.abs(s.speed - gridRpm) <= SYNC_WINDOW_RPM) {
      s.breaker = true;
      s.speed = gridRpm;
      s.loadRef = Math.max(s.mwe, SYNC_MIN_LOAD);
      s.integral = s.gv - feedForward(s.loadRef, ph);
      emit({ kind: 'message', text: 'Generator synchronised to the grid' });
    } else {
      emit({ kind: 'message', text: `Synchronising refused: speed must be within ${SYNC_WINDOW_RPM} rpm of ${Math.round(gridRpm)}` });
    }
  }
  s.prevSync = inp.sync;

  if (!s.latched) {
    s.gv = 0;
    return;
  }
  if (s.breaker) {
    // Load control: ramp the reference, feedforward on expected output plus PI trim.
    const target = Math.max(0, inp.loadSetpoint);
    const maxStep = (Math.max(0.1, inp.loadRate) / 60) * dt;
    s.loadRef += Math.max(-maxStep, Math.min(maxStep, target - s.loadRef));
    // On the shared grid the governor's droop adds to the reference: more load when frequency sags.
    const ref = Math.max(0, s.loadRef + droopMW(s.freqPu));
    const err = (ref - s.mwe) / 1000;
    s.integral += (err / 20) * dt;
    s.integral = Math.max(-0.5, Math.min(0.5, s.integral));
    s.gv = Math.max(0, Math.min(1, feedForward(ref, ph) + 0.5 * err + s.integral));
  } else {
    // Speed control: ramp the speed reference at the roll rate.
    const target = Math.max(0, Math.min(TURBINE_RATED_RPM, inp.speedTarget));
    const maxStep = (TURBINE_ACCEL_RPM_PER_MIN / 60) * dt;
    s.speedRef += Math.max(-maxStep, Math.min(maxStep, target - s.speedRef));
    const err = (s.speedRef - s.speed) / TURBINE_RATED_RPM;
    // Feedforward for windage and friction at the reference speed.
    const ff = feedForward(loss(s.speedRef) - loss(TURBINE_RATED_RPM), ph);
    s.integral += (err / 10) * dt;
    s.integral = Math.max(-0.2, Math.min(0.2, s.integral));
    s.gv = Math.max(0, Math.min(1, ff + 5 * err + s.integral));
  }
}

/** Shaft and generator response to the turbine steam flow `w`. Call after the header solve. */
export function stepTurbineShaft(s: TurbineState, w: number, ph: number, dt: number, emit: (e: SimEvent) => void): void {
  s.mech = (w * turbineDh(ph)) / 1000;
  if (s.breaker && s.freqPu === 0) {
    s.breaker = false;
    emit({ kind: 'message', text: 'Generator breaker opened: loss of grid voltage' });
  } else if (s.breaker && s.freqPu !== undefined && s.freqPu < UNDERFREQUENCY_TRIP) {
    tripTurbine(s, 'Grid underfrequency', emit);
  }
  if (s.breaker) {
    s.speed = TURBINE_RATED_RPM * (s.freqPu ?? 1);
    s.mwe = s.mech - loss(s.speed);
    if (s.mwe < -5) {
      s.breaker = false;
      emit({ kind: 'message', text: 'Generator breaker opened: reverse power' });
    }
    return;
  }
  s.mwe = 0;
  const omega = s.speed / TURBINE_RATED_RPM;
  const accel = (s.mech - loss(s.speed)) / (2 * TURBINE_INERTIA_H * GENERATOR_MVA * Math.max(omega, 0.05));
  s.speed = Math.max(0, s.speed + accel * TURBINE_RATED_RPM * dt);
  if (s.speed > TURBINE_OVERSPEED_RPM) tripTurbine(s, 'Overspeed', emit);
}
