/**
 * Main steam lines and header. The header volume is small, so its pressure is
 * solved algebraically each step: steam arriving from the SGs (through the
 * MSIVs, with a pressure drop) balances the loads (turbine governor valves and
 * condenser steam dumps), which pass choked flow proportional to header pressure.
 */
import { DUMP_CAPACITY, MSIV_STROKE, STEAM_LINE_K, TURBINE_REF_PRESSURE, TURBINE_VALVE_CAPACITY } from '../params';

export interface HeaderInputs {
  sgPressure: readonly number[];
  sgSteamDensity: readonly number[];
  /** MSIV positions, 0–1. */
  msiv: readonly number[];
  /** Turbine governor valve position, 0–1 (0 when tripped). */
  gv: number;
  /** Steam dump demand, 0–1. */
  dump: number;
  /** Header break: choked leak, kg/s per MPa of header pressure (0 = none). */
  leakK?: number;
}

export interface HeaderSolution {
  pressure: number;
  sgFlow: number[];
  turbineFlow: number;
  dumpFlow: number;
  leakFlow: number;
}

/** Flow from one SG into the header at header pressure `ph`, kg/s (check valve: no reverse flow). */
export function steamLineFlow(pSg: number, rho: number, msiv: number, ph: number): number {
  return msiv * STEAM_LINE_K * Math.sqrt(Math.max(0, pSg - ph) * rho);
}

export const turbineFlowAt = (gv: number, ph: number) => (gv * TURBINE_VALVE_CAPACITY * ph) / TURBINE_REF_PRESSURE;
export const dumpFlowAt = (dump: number, ph: number) => (dump * DUMP_CAPACITY * ph) / TURBINE_REF_PRESSURE;

export function solveHeader(inp: HeaderInputs): HeaderSolution {
  const n = inp.sgPressure.length;
  const supply = (ph: number) => {
    let w = 0;
    for (let i = 0; i < n; i++) w += steamLineFlow(inp.sgPressure[i]!, inp.sgSteamDensity[i]!, inp.msiv[i]!, ph);
    return w;
  };
  const leakK = inp.leakK ?? 0;
  const load = (ph: number) => turbineFlowAt(inp.gv, ph) + dumpFlowAt(inp.dump, ph) + leakK * ph;
  // supply − load is decreasing in ph; bisect between 0 and the highest connected SG pressure.
  let hi = 0;
  for (let i = 0; i < n; i++) if (inp.msiv[i]! > 0) hi = Math.max(hi, inp.sgPressure[i]!);
  let lo = 0;
  if (hi > 0) {
    for (let k = 0; k < 60; k++) {
      const mid = 0.5 * (lo + hi);
      if (supply(mid) > load(mid)) lo = mid;
      else hi = mid;
    }
  }
  const ph = 0.5 * (lo + hi);
  const tf = turbineFlowAt(inp.gv, ph);
  const df = dumpFlowAt(inp.dump, ph);
  const lf = leakK * ph;
  if (tf + df + lf <= 0) return { pressure: ph, sgFlow: inp.sgPressure.map(() => 0), turbineFlow: 0, dumpFlow: 0, leakFlow: 0 };
  const sgFlow = inp.sgPressure.map((p, i) => steamLineFlow(p, inp.sgSteamDensity[i]!, inp.msiv[i]!, ph));
  // Scale loads to match supply exactly (removes the residual bisection error).
  const total = sgFlow.reduce((a, b) => a + b, 0);
  const k = total / (tf + df + lf);
  return { pressure: ph, sgFlow, turbineFlow: tf * k, dumpFlow: df * k, leakFlow: lf * k };
}

/** Move MSIVs toward their commanded position at the stroke rate. */
export function strokeMsivs(pos: number[], cmdOpen: readonly boolean[], dt: number): void {
  for (let i = 0; i < pos.length; i++) {
    const target = cmdOpen[i] ? 1 : 0;
    const step = dt / MSIV_STROKE;
    pos[i] = pos[i]! < target ? Math.min(target, pos[i]! + step) : Math.max(target, pos[i]! - step);
  }
}
