/**
 * Reactor coolant system: two loops of well-mixed nodes
 *
 *   lower plenum → core → upper plenum ─┬→ hot leg 1 → SG 1 → cold leg 1 (RCP 1) ─┐
 *        ↑                              └→ hot leg 2 → SG 2 → cold leg 2 (RCP 2) ─┤
 *        └────────────────────────────────────────────────────────────────────────┘
 *
 * Each node solves C·dT/dt = W·(h_in − h(T)) + Q implicitly, which is stable at any
 * step and steady exactly when h = h_in + Q/W. RCS pressure effects on liquid
 * properties are neglected (properties are at 15.5 MPa).
 *
 * M2 STAND-IN: each steam generator secondary is a lumped saturated mass whose
 * steam is dumped above a pressure setpoint. M3 replaces it with the real secondary.
 */
import {
  LOOP_FLOW_RATED,
  N_LOOPS,
  NC_COEFF,
  RATED_THERMAL_MW,
  RCP_COASTDOWN_TAU,
  RCP_HEAT_MW,
  RCP_START_TAU,
  RCS_METAL_HEAT_CAPACITY,
  RHR_SINK_TEMP,
  RHR_UA,
  SG_UA,
  SINGLE_PUMP_FLOW_FACTOR,
  V_COLD_LEG,
  V_CORE,
  V_HOT_LEG,
  V_LOWER_PLENUM,
  V_SG_PRIMARY,
  V_UPPER_PLENUM,
} from '../params';
import { cpL, hL, rhoL, tFromHL } from '../water/water';

export const LP = 0;
export const CORE = 1;
export const UP = 2;
/** Per-loop node indices (loop i = 0, 1). */
export const HL = (i: number) => 3 + 3 * i;
export const SG = (i: number) => 4 + 3 * i;
export const CL = (i: number) => 5 + 3 * i;
export const NODE_NAMES = ['Lower plenum', 'Core', 'Upper plenum', 'Hot leg 1', 'SG 1', 'Cold leg 1', 'Hot leg 2', 'SG 2', 'Cold leg 2'];

export const NODE_VOLUMES = [
  V_LOWER_PLENUM,
  V_CORE,
  V_UPPER_PLENUM,
  V_HOT_LEG,
  V_SG_PRIMARY,
  V_COLD_LEG,
  V_HOT_LEG,
  V_SG_PRIMARY,
  V_COLD_LEG,
];
const TOTAL_VOLUME = NODE_VOLUMES.reduce((a, b) => a + b, 0);
const NODE_METAL = NODE_VOLUMES.map((v) => (RCS_METAL_HEAT_CAPACITY * v) / TOTAL_VOLUME);

export interface RcsState {
  /** Node temperatures, °C. */
  t: number[];
  /** RCP speed per loop, fraction of rated. */
  pumpSpeed: number[];
  /** Pump breaker closed (running) per loop. */
  pumpRunning: boolean[];
  /** Loop mass flow per loop, kg/s. */
  flow: number[];
  /** Heat transferred primary → secondary per SG last step, MW. */
  sgHeat: number[];
  /** Heat removed by RHR last step, MW. */
  rhrHeat: number;
  /** Total liquid mass in the loops (excluding the pressurizer), kg. */
  liquidMass: number;
}

export interface RcsInputs {
  /** Heat into the core coolant node, MW. */
  coreHeat: number;
  /** RHR flow fraction (0 when not in service). */
  rhrFlow: number;
  /** SG secondary saturation temperature per SG, °C. */
  sgTsat: readonly number[];
  /** Fraction of the tube bundle covered by water per SG (scales UA). */
  sgUaFactor: readonly number[];
  /** Injection into the lower plenum (safety injection), kg/s and kJ/kg. Its mass goes to the pressurizer balance. */
  injectionFlow?: number;
  injectionEnthalpy?: number;
}

export const pumpHeat = (speed: number) => RCP_HEAT_MW * speed ** 3;

/**
 * Loop flows: pump-driven flow, or natural circulation driven by core heat when
 * that is larger (pumps stopped or coasting down).
 */
export function loopFlows(pumpSpeed: readonly number[], coreHeatMW: number, out: number[] = []): number[] {
  const nc = NC_COEFF * LOOP_FLOW_RATED * Math.cbrt(Math.max(0, coreHeatMW) / RATED_THERMAL_MW);
  for (let i = 0; i < N_LOOPS; i++) {
    const other = pumpSpeed[1 - i]!;
    const forced = pumpSpeed[i]! * LOOP_FLOW_RATED * (1 + (SINGLE_PUMP_FLOW_FACTOR - 1) * (1 - other));
    out[i] = Math.max(forced, nc);
  }
  return out;
}

export function liquidMass(t: readonly number[]): number {
  let m = 0;
  for (let i = 0; i < t.length; i++) m += rhoL(t[i]!) * NODE_VOLUMES[i]!;
  return m;
}

/** Heat capacity of a node including its metal, MJ/K. */
function nodeCapacity(i: number, t: number): number {
  return (rhoL(t) * NODE_VOLUMES[i]! * cpL(t)) / 1000 + NODE_METAL[i]!;
}

/**
 * Remove energy (MJ) from the hot nodes (core exit and upper plenum), for
 * example when loop coolant flashes to steam that rises into the pressurizer.
 */
export function removeHotEnergy(s: RcsState, mj: number): void {
  const cCore = nodeCapacity(CORE, s.t[CORE]!);
  const cUp = nodeCapacity(UP, s.t[UP]!);
  const dT = mj / (cCore + cUp);
  s.t[CORE] = s.t[CORE]! - dT;
  s.t[UP] = s.t[UP]! - dT;
}

/** Implicit node update. `hIn` kJ/kg, `w` kg/s, `q` MW. */
function updateNode(t: number[], i: number, hIn: number, w: number, q: number, dt: number): void {
  const T = t[i]!;
  const c = nodeCapacity(i, T);
  const cp = cpL(T);
  t[i] = T + (dt * ((w * (hIn - hL(T))) / 1000 + q)) / (c + (dt * w * cp) / 1000);
}

/** SG primary outlet temperature from inlet temperature, flow and secondary saturation temperature. */
export function sgOutlet(tIn: number, w: number, tSec: number, uaFactor = 1): number {
  if (w <= 1e-6) return tSec;
  const ntu = (SG_UA * uaFactor) / ((w * cpL(tIn)) / 1000);
  return tSec + (tIn - tSec) * Math.exp(-ntu);
}

export function stepPumps(s: RcsState, dt: number): void {
  for (let i = 0; i < N_LOOPS; i++) {
    const w = s.pumpSpeed[i]!;
    s.pumpSpeed[i] = s.pumpRunning[i]
      ? 1 + (w - 1) * Math.exp(-dt / RCP_START_TAU)
      : w / (1 + (w * dt) / RCP_COASTDOWN_TAU); // exact for dω/dt = −ω²/τ
    if (s.pumpSpeed[i]! < 1e-4) s.pumpSpeed[i] = 0;
  }
}

/** Advance loop temperatures. Returns the change in loop liquid mass over the step, kg. */
export function stepRcs(s: RcsState, inp: RcsInputs, dt: number): number {
  const t = s.t;
  loopFlows(s.pumpSpeed, inp.coreHeat, s.flow);
  const wCore = s.flow[0]! + s.flow[1]!;

  // Lower plenum: mixing of the cold legs; RHR heat exchanger takes suction here.
  s.rhrHeat = inp.rhrFlow > 0 ? inp.rhrFlow * RHR_UA * (t[LP]! - RHR_SINK_TEMP) : 0;
  const hMix = wCore > 0 ? (s.flow[0]! * hL(t[CL(0)]!) + s.flow[1]! * hL(t[CL(1)]!)) / wCore : hL(t[LP]!);
  // Injected water displaces its own volume (to the pressurizer); here it only cools the plenum.
  const qInj = inp.injectionFlow ? (inp.injectionFlow * ((inp.injectionEnthalpy ?? 0) - hL(t[LP]!))) / 1000 : 0;
  updateNode(t, LP, hMix, wCore, qInj - s.rhrHeat, dt);
  updateNode(t, CORE, hL(t[LP]!), wCore, inp.coreHeat, dt);
  updateNode(t, UP, hL(t[CORE]!), wCore, 0, dt);

  for (let i = 0; i < N_LOOPS; i++) {
    const w = s.flow[i]!;
    updateNode(t, HL(i), hL(t[UP]!), w, 0, dt);
    // Steam generator: effectiveness-NTU heat exchange, then the outlet plenum/tube inventory mixes.
    const tIn = t[HL(i)]!;
    const tOut = sgOutlet(tIn, w, inp.sgTsat[i]!, inp.sgUaFactor[i]!);
    s.sgHeat[i] = (w * (hL(tIn) - hL(tOut))) / 1000;
    updateNode(t, SG(i), hL(tOut), w, 0, dt);
    updateNode(t, CL(i), hL(t[SG(i)]!), w, pumpHeat(s.pumpSpeed[i]!), dt);
  }

  const m = liquidMass(t);
  const dm = m - s.liquidMass;
  s.liquidMass = m;
  return dm;
}

// ---------------------------------------------------------------- Steady states

export interface RcsSteadySpec {
  /** Core heat into the coolant, MW. */
  coreHeat: number;
  /**
   * `sg`: SG steam dumps remove the heat and the loop Tavg (hot leg + cold leg)/2 = `temp`.
   * `rhr`: RHR removes the heat with the lower plenum at `temp`, and the SGs are idle.
   */
  sink: 'sg' | 'rhr';
  temp: number;
  pumpsRunning: boolean;
}

export interface RcsSteady {
  rcs: RcsState;
  /** SG secondary saturation temperature that holds this state, °C (both SGs). */
  sgTsat: number;
  /** Heat to each SG, MW. */
  sgHeat: number;
  /** RHR flow fraction that holds this state (0 for `sg`). */
  rhrFlow: number;
}

/** Build an exactly steady RCS state (both loops symmetric). */
export function steadyRcs(spec: RcsSteadySpec): RcsSteady {
  const speed = spec.pumpsRunning ? 1 : 0;
  const flow = loopFlows([speed, speed], spec.coreHeat);
  const w = flow[0]!;
  const qp = pumpHeat(speed);
  const dhCore = (spec.coreHeat * 1000) / (2 * w);
  const dhPump = (qp * 1000) / w;
  const t = new Array<number>(9).fill(spec.temp);
  let sgT: number;
  let sgHeat = 0;
  let rhrFlow = 0;

  if (spec.sink === 'sg') {
    // Find the cold leg temperature giving the requested loop Tavg.
    let lo = spec.temp - 60;
    let hi = spec.temp;
    let tc = spec.temp;
    let th = spec.temp;
    for (let k = 0; k < 80; k++) {
      tc = 0.5 * (lo + hi);
      th = tFromHL(hL(tc) + dhCore);
      if ((th + tc) / 2 > spec.temp) hi = tc;
      else lo = tc;
    }
    const tsgOut = tFromHL(hL(tc) - dhPump);
    const e = Math.exp(-SG_UA / ((w * cpL(th)) / 1000));
    sgT = (tsgOut - th * e) / (1 - e);
    sgHeat = (w * (hL(th) - hL(tsgOut))) / 1000;
    t[LP] = tc;
    t[CORE] = th;
    t[UP] = th;
    for (let i = 0; i < 2; i++) {
      t[HL(i)] = th;
      t[SG(i)] = tsgOut;
      t[CL(i)] = tc;
    }
  } else {
    const qRhr = spec.coreHeat + 2 * qp;
    const tLp = spec.temp;
    const tCore = tFromHL(hL(tLp) + dhCore);
    const tCl = tFromHL(hL(tLp) + (qRhr * 1000) / (2 * w));
    t[LP] = tLp;
    t[CORE] = tCore;
    t[UP] = tCore;
    for (let i = 0; i < 2; i++) {
      t[HL(i)] = tCore;
      t[SG(i)] = tCore;
      t[CL(i)] = tCl;
    }
    sgT = tCore; // idle SGs at loop temperature
    rhrFlow = qRhr / (RHR_UA * (tLp - RHR_SINK_TEMP));
  }

  const rcs: RcsState = {
    t,
    pumpSpeed: [speed, speed],
    pumpRunning: [spec.pumpsRunning, spec.pumpsRunning],
    flow,
    sgHeat: [sgHeat, sgHeat],
    rhrHeat: 0,
    liquidMass: liquidMass(t),
  };
  return { rcs, sgTsat: sgT, sgHeat, rhrFlow };
}

/** Loop average temperature (hot leg + cold leg)/2, averaged over both loops, °C. */
export function loopTavg(s: RcsState): number {
  return (s.t[HL(0)]! + s.t[CL(0)]! + s.t[HL(1)]! + s.t[CL(1)]!) / 4;
}

/** Core flow as a fraction of rated (both loops at rated flow = 1). */
export const coreFlowFrac = (s: RcsState) => (s.flow[0]! + s.flow[1]!) / (N_LOOPS * LOOP_FLOW_RATED);

/** Average moderator temperature in the core, °C. */
export const coreModTemp = (s: RcsState) => (s.t[LP]! + s.t[CORE]!) / 2;
