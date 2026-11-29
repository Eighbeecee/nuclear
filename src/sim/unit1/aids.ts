/**
 * Operator aids:
 * - Estimated critical position (ECP): the control-bank overlap counter at
 *   which the core would be critical with today's boron, xenon and temperatures.
 * - Critical boron: the boron concentration that would make the core critical
 *   with the rods where they are.
 * - Inverse count rate (1/M): source-range counts recorded each time the rods
 *   are held still during a startup. Plotted against rod position, 1/M falls
 *   toward zero at criticality, and a straight-line extrapolation predicts it.
 */
import { computeReactivity, type CoreBoundary } from '../core/core';
import { sourceRangeCps } from '../core/instruments';
import { controlPositionsFromCounter, overlapCounter } from '../core/rods';
import { BANK_OVERLAP_START, CONTROL_BANK_IDX, OVERLAP_COUNTER_MAX } from '../params';
import { coreFlowFrac, coreModTemp } from '../primary/rcs';
import { DROPPED_ROD_PCM, fault } from './faults';
import type { Unit1State } from './state';

function boundary(s: Unit1State, boronPpm = s.boron): CoreBoundary {
  return {
    boronPpm,
    modTemp: coreModTemp(s.rcs),
    flowFrac: coreFlowFrac(s.rcs),
    extraRodPcm: fault(s, 'ROD_DROP') ? DROPPED_ROD_PCM : 0,
  };
}

/** Total reactivity (pcm) with the control banks at overlap counter `counter`. */
function rhoAtCounter(s: Unit1State, counter: number): number {
  const pos = [...s.core.rods.pos];
  controlPositionsFromCounter(counter).forEach((p, k) => (pos[CONTROL_BANK_IDX[k]!] = p));
  return computeReactivity({ ...s.core, rods: { ...s.core.rods, pos } }, boundary(s)).total;
}

/**
 * Estimated critical overlap counter (0–612). NaN when even all control banks
 * out would leave the core subcritical; 0 when it is critical with them all in.
 */
export function estimatedCriticalCounter(s: Unit1State): number {
  if (rhoAtCounter(s, OVERLAP_COUNTER_MAX) < 0) return NaN;
  if (rhoAtCounter(s, 0) >= 0) return 0;
  let lo = 0;
  let hi = OVERLAP_COUNTER_MAX;
  for (let k = 0; k < 40; k++) {
    const mid = 0.5 * (lo + hi);
    if (rhoAtCounter(s, mid) < 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** Bank D position (steps) for an overlap counter, or NaN if bank D would still be fully in. */
export const bankDForCounter = (counter: number) =>
  Number.isFinite(counter) && counter > 3 * BANK_OVERLAP_START ? counter - 3 * BANK_OVERLAP_START : NaN;

/** Boron (ppm) that would make the core critical with the rods where they are. */
export function criticalBoron(s: Unit1State): number {
  // Reactivity is linear in boron (boron worth plus the boron-dependent MTC).
  const r0 = computeReactivity(s.core, boundary(s, s.boron)).total;
  const r1 = computeReactivity(s.core, boundary(s, s.boron + 100)).total;
  const slope = (r1 - r0) / 100;
  return slope < 0 ? Math.max(0, s.boron - r0 / slope) : NaN;
}

// ---------------------------------------------------------------- 1/M

export interface InvMState {
  /** Recorded points: overlap counter and source-range counts. */
  points: [counter: number, cps: number][];
  /** Seconds the rods have been still. */
  still: number;
}

export const newInvM = (): InvMState => ({ points: [], still: 0 });

/** Rods must be still this long before a point is recorded (counts settle), s. */
const SETTLE_TIME = 60;

export function stepInvM(s: Unit1State, dt: number): void {
  const m = s.invm;
  const counter = overlapCounter(s.core.rods);
  if (s.core.tripped || s.core.rho.total > -20) {
    // Only meaningful while clearly subcritical; a trip or criticality ends the series.
    if (s.core.tripped) m.points = [];
    m.still = 0;
    return;
  }
  const last = m.points[m.points.length - 1];
  if (last && counter < last[0] - 2) m.points = []; // rods went back in: start again
  // Baseline: the counts just before the first withdrawal (rods were parked, so they had settled).
  if (!m.points.length && s.rodSpeed > 0) m.points.push([counter, sourceRangeCps(s.core.kinetics.n)]);
  m.still = s.rodSpeed === 0 ? m.still + dt : 0;
  if (m.still < SETTLE_TIME) return;
  const prev = m.points[m.points.length - 1];
  if (!prev || counter > prev[0] + 2) {
    m.points.push([counter, sourceRangeCps(s.core.kinetics.n)]);
    if (m.points.length > 20) m.points.shift();
  }
}

/** 1/M points (normalised to the first count) and the extrapolated critical counter. */
export function invMSummary(s: Unit1State): { points: [number, number][]; predicted: number } {
  const pts = s.invm.points;
  if (!pts.length) return { points: [], predicted: NaN };
  const ref = pts[0]![1];
  const inv = pts.map(([c, cps]) => [c, ref / cps] as [number, number]);
  let predicted = NaN;
  if (inv.length >= 2) {
    const [c1, m1] = inv[inv.length - 2]!;
    const [c2, m2] = inv[inv.length - 1]!;
    if (m2 < m1 && c2 > c1) predicted = c2 + (m2 * (c2 - c1)) / (m1 - m2);
  }
  return { points: inv, predicted };
}
