/** Excore nuclear instrumentation: source, intermediate and power range, plus startup rate. */
import {
  IR_AMPS_PER_N,
  IR_MAX_AMPS,
  IR_MIN_AMPS,
  SR_CPS_PER_N,
  SR_MAX_CPS,
  SR_MIN_CPS,
  SUR_FILTER_TAU,
} from '../params';

export interface NisState {
  /** ln(n) at the previous step, for the rate calculation. */
  lastLogN: number;
  /** Filtered startup rate, decades per minute. */
  sur: number;
}

export function initNis(n: number): NisState {
  return { lastLogN: Math.log(Math.max(n, 1e-30)), sur: 0 };
}

export function stepNis(s: NisState, n: number, dt: number): void {
  const logN = Math.log(Math.max(n, 1e-30));
  const rawSur = ((logN - s.lastLogN) / dt) * (60 / Math.LN10);
  s.lastLogN = logN;
  s.sur += (rawSur - s.sur) * (1 - Math.exp(-dt / SUR_FILTER_TAU));
}

export const sourceRangeCps = (n: number) => Math.min(SR_MAX_CPS, Math.max(SR_MIN_CPS, n * SR_CPS_PER_N));
export const intermediateRangeAmps = (n: number) => Math.min(IR_MAX_AMPS, Math.max(IR_MIN_AMPS, n * IR_AMPS_PER_N));
/** Power range reads neutron flux (fission power), not thermal power. */
export const powerRangePct = (n: number) => n * 100;

/** Reactor period in seconds from a startup rate (∞ when steady). */
export function periodFromSur(surDpm: number): number {
  if (Math.abs(surDpm) < 1e-6) return Infinity;
  return 60 / Math.LN10 / surDpm;
}
