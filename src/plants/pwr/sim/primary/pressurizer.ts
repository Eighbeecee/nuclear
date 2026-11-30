/**
 * Pressurizer: a fixed volume of saturated water and steam in thermodynamic
 * equilibrium, tracked by total mass and internal energy. Pressure comes from
 * the two-phase solve.
 *
 * - Insurge water (hot leg, subcooled) does not mix instantly: it stratifies in
 *   a bottom layer, so an insurge compresses the steam the way a real
 *   pressurizer does. The layer's enthalpy deficit (below saturation) mixes
 *   into the bulk over PZR_INSURGE_MIX_TAU. It is drained first by outsurge and
 *   warmed first by the bottom-mounted heaters. `u` is the equilibrium-region
 *   energy; the true energy is u − layerMass·layerDeficit.
 * - Outsurge leaves as saturated liquid (or the cool layer).
 * - Spray (cold-leg water) condenses steam and lowers pressure.
 * - Heaters add energy; ambient losses remove it.
 * - PORVs and code safety valves relieve steam to the relief tank (PRT).
 */
import {
  PORV_CAPACITY,
  PORV_CLOSE_P,
  PORV_OPEN_P,
  PZR_HEAT_LOSS_MW,
  PZR_INSURGE_MIX_TAU,
  PZR_VOLUME,
  SAFETY_CAPACITY,
  SAFETY_CLOSE_P,
  SAFETY_OPEN_P,
} from '../params';
import { satP, saturatedContents, solveTwoPhase } from '../../../../sim/water/water';

export interface PzrState {
  /** Total mass, kg. */
  m: number;
  /** Internal energy of the equilibrium region (the cool insurge layer counted as saturated), kJ. */
  u: number;
  /** Mass of the stratified insurge layer, kg, and its enthalpy deficit below saturation, kJ/kg. */
  layerMass: number;
  layerDeficit: number;
  /** Pressure, MPa. */
  p: number;
  /** Temperature, °C (saturation). */
  t: number;
  /** Liquid level, % of volume. */
  level: number;
  porvOpen: boolean;
  safetyOpen: boolean;
  /** Last-step flows for display, kg/s (surge positive into the pressurizer). */
  surge: number;
  spray: number;
  relief: number;
  /** Heater power last step, MW. */
  heaterMW: number;
  /** Cumulative mass discharged to the pressurizer relief tank, kg. */
  prtMass: number;
}

export const PORV_CLOSED = 0;
export const PORV_AUTO = 1;
export const PORV_OPEN = 2;

export interface PzrFlows {
  /** Net surge into the pressurizer, kg/s (negative = outsurge). */
  surge: number;
  /** Enthalpy of insurge water (hot leg), kJ/kg. */
  hInsurge: number;
  /** Spray flow, kg/s, and its enthalpy (cold leg), kJ/kg. */
  spray: number;
  hSpray: number;
  heaterMW: number;
  porvMode: number;
}

export function initPzr(p: number, levelPct: number): PzrState {
  const { m, u } = saturatedContents(p, levelPct / 100, PZR_VOLUME);
  const s: PzrState = {
    m,
    u,
    layerMass: 0,
    layerDeficit: 0,
    p,
    t: 0,
    level: levelPct,
    porvOpen: false,
    safetyOpen: false,
    surge: 0,
    spray: 0,
    relief: 0,
    heaterMW: 0,
    prtMass: 0,
  };
  solve(s);
  return s;
}

export function pzrHeatLoss(t: number): number {
  return Math.max(0, (PZR_HEAT_LOSS_MW * (t - 40)) / (345 - 40));
}

/** Relief valve logic and flow at the current pressure, kg/s. */
function reliefFlow(s: PzrState, porvMode: number): number {
  if (porvMode === PORV_OPEN) s.porvOpen = true;
  else if (porvMode === PORV_CLOSED) s.porvOpen = false;
  else if (s.p >= PORV_OPEN_P) s.porvOpen = true;
  else if (s.p <= PORV_CLOSE_P) s.porvOpen = false;
  if (s.p >= SAFETY_OPEN_P) s.safetyOpen = true;
  else if (s.p <= SAFETY_CLOSE_P) s.safetyOpen = false;
  let w = 0;
  if (s.porvOpen) w += (PORV_CAPACITY * s.p) / 16;
  if (s.safetyOpen) w += (SAFETY_CAPACITY * s.p) / SAFETY_OPEN_P;
  return w;
}

export function stepPzr(s: PzrState, f: PzrFlows, dt: number): void {
  const relief = Math.min(reliefFlow(s, f.porvMode), s.m / dt / 10);
  const sat = satP(s.p);
  // Relief draws steam from the top unless the pressurizer is nearly water-solid.
  const hRelief = s.level > 95 ? sat.hf : sat.hg;
  const loss = pzrHeatLoss(s.t);

  // --- Stratified insurge layer
  let heat = (f.heaterMW - loss) * 1000 * dt; // kJ
  if (f.surge > 0) {
    const dm = f.surge * dt;
    const deficit = Math.max(0, sat.hf - f.hInsurge);
    s.layerDeficit = (s.layerMass * s.layerDeficit + dm * deficit) / (s.layerMass + dm);
    s.layerMass += dm;
  } else if (f.surge < 0) {
    // Outsurge drains the bottom layer first; in equilibrium-energy terms it always leaves at h_f.
    s.layerMass = Math.max(0, s.layerMass + f.surge * dt);
  }
  if (s.layerMass > 0) {
    // Heaters sit in the bottom layer and warm it first (u is unchanged by that part).
    const layerEnergy = s.layerMass * s.layerDeficit;
    const absorbed = Math.min(Math.max(0, f.heaterMW * 1000 * dt), layerEnergy);
    heat -= absorbed;
    // Slow mixing of the remaining deficit into the bulk.
    const mixed = (layerEnergy - absorbed) * (1 - Math.exp(-dt / PZR_INSURGE_MIX_TAU));
    heat -= mixed;
    s.layerDeficit = s.layerMass > 1e-9 ? (layerEnergy - absorbed - mixed) / s.layerMass : 0;
    if (s.layerMass < 1e-3 || s.layerDeficit < 1e-6) {
      heat -= s.layerMass * s.layerDeficit;
      s.layerMass = 0;
      s.layerDeficit = 0;
    }
  }

  s.m += dt * (f.surge + f.spray - relief);
  s.u += dt * (f.surge * sat.hf + f.spray * f.hSpray - relief * hRelief) + heat;
  s.surge = f.surge;
  s.spray = f.spray;
  s.relief = relief;
  s.heaterMW = f.heaterMW;
  s.prtMass += relief * dt;
  solve(s);
}

/** True internal energy, kJ (equilibrium energy less the insurge layer's deficit). */
export const pzrTrueEnergy = (s: PzrState) => s.u - s.layerMass * s.layerDeficit;

/**
 * Loop flashing floor: if the pressurizer falls below the saturation pressure
 * of the hottest coolant, that coolant boils and steam enters the pressurizer.
 * We add just enough energy to hold the floor and return it (kJ) so the
 * caller can take it from the loops. Mass transfer is neglected.
 */
export function applyFlashingFloor(s: PzrState, floorP: number): number {
  if (s.p >= floorP) return 0;
  let added = 0;
  for (let k = 0; k < 6 && s.p < floorP - 1e-4; k++) {
    // Secant estimate of dP/dU from a small probe.
    const probe = Math.max(1000, s.m * 2);
    const p1 = solveTwoPhase(s.m, s.u + probe, PZR_VOLUME, s.p).p;
    const slope = (p1 - s.p) / probe;
    if (!(slope > 0)) break;
    const du = Math.min((floorP - s.p) / slope, s.m * 500);
    s.u += du;
    added += du;
    solve(s);
  }
  return added;
}

function solve(s: PzrState): void {
  const r = solveTwoPhase(s.m, s.u, PZR_VOLUME, s.p);
  s.p = r.p;
  s.t = r.t;
  s.level = r.liquidFrac * 100;
}
