/**
 * Chemical and volume control system (simplified for play):
 * - Letdown runs at a fixed flow, isolating automatically on low pressurizer level.
 * - Charging is set by the pressurizer level controller.
 * - Boron: the operator sets a TARGET concentration. The makeup system
 *   feeds and bleeds pure water (dilute) or boric acid (borate) until the
 *   RCS reaches it, slowing as it approaches so it never overshoots. Feed and
 *   bleed are equal, so RCS inventory is unaffected.
 *
 * RCS boron follows from mixing: M·dB/dt = W_makeup·(C_makeup − B).
 */
import type { SimEvent } from '../../../../engine/types';
import { BORIC_ACID_PPM, CHARGING_MAX, LETDOWN_FLOW, MAKEUP_RATE_MAX, PZR_HEATER_CUTOFF_LEVEL } from '../params';

export const MAKEUP_HOLD = 0;
export const MAKEUP_DILUTE = 1;
export const MAKEUP_BORATE = 2;
const MAKEUP_LABELS = ['Holding', 'Diluting', 'Borating'];

/** Time constant for the final approach to the boron target, s. */
const APPROACH_TAU = 60;
/** Treat the target as reached within this band, ppm. */
const TARGET_BAND = 0.05;

export interface CvcsState {
  letdownIsolated: boolean;
  /** Last-step flows for display, kg/s. */
  charging: number;
  letdown: number;
  makeup: number;
  makeupMode: number;
}

export interface CvcsInputs {
  chargingDemand: number;
  boronTarget: number;
  rcsBoron: number;
  rcsMass: number;
  pzrLevel: number;
}

export function initCvcs(): CvcsState {
  return { letdownIsolated: false, charging: LETDOWN_FLOW, letdown: LETDOWN_FLOW, makeup: 0, makeupMode: MAKEUP_HOLD };
}

export const makeupLabel = (s: CvcsState) => MAKEUP_LABELS[s.makeupMode] ?? '';

/** Advance the CVCS. Returns the RCS boron change over the step, ppm. */
export function stepCvcs(s: CvcsState, inp: CvcsInputs, dt: number, emit: (e: SimEvent) => void): number {
  // --- Letdown, with isolation on low pressurizer level
  if (inp.pzrLevel < PZR_HEATER_CUTOFF_LEVEL && !s.letdownIsolated) {
    s.letdownIsolated = true;
    emit({ kind: 'message', text: 'Letdown isolated: low pressurizer level' });
  } else if (s.letdownIsolated && inp.pzrLevel > PZR_HEATER_CUTOFF_LEVEL + 3) {
    s.letdownIsolated = false;
    emit({ kind: 'message', text: 'Letdown restored' });
  }
  s.letdown = s.letdownIsolated ? 0 : LETDOWN_FLOW;
  s.charging = Math.min(CHARGING_MAX, Math.max(0, inp.chargingDemand));

  // --- Boron feed and bleed toward the target
  const b = inp.rcsBoron;
  const err = inp.boronTarget - b;
  if (Math.abs(err) <= TARGET_BAND) {
    s.makeupMode = MAKEUP_HOLD;
    s.makeup = 0;
    return 0;
  }
  s.makeupMode = err > 0 ? MAKEUP_BORATE : MAKEUP_DILUTE;
  const cIn = err > 0 ? BORIC_ACID_PPM : 0;
  const drive = cIn - b; // ppm difference the makeup water brings
  if (Math.abs(drive) < 1e-6) {
    s.makeup = 0;
    return 0;
  }
  // Full rate far from the target; first-order approach close to it.
  const wanted = (Math.abs(err) * inp.rcsMass) / (Math.abs(drive) * APPROACH_TAU);
  s.makeup = Math.min(MAKEUP_RATE_MAX, wanted);
  const db = (dt * s.makeup * drive) / inp.rcsMass;
  // Never step past the target.
  return err > 0 ? Math.min(db, err) : Math.max(db, err);
}
