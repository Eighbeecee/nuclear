/**
 * Lumped fuel and clad nodes:
 *   C_f dT_f/dt = P − (T_f − T_c)/R_fc
 *   C_c dT_c/dt = (T_f − T_c)/R_fc − (T_c − T_mod)/R_cm(flow)
 * P is total core thermal power (fission plus decay heat) as a fraction of
 * rated. Each node is updated implicitly so it stays stable at any step size.
 */
import { C_CLAD, C_FUEL, R_CLAD_TO_COOLANT, R_FUEL_TO_CLAD } from '../params';

export interface FuelState {
  fuel: number; // average fuel temperature, °C
  clad: number; // clad temperature, °C
}

/** Film resistance grows at low flow; natural circulation keeps some heat transfer. */
export function filmResistance(flowFrac: number): number {
  return R_CLAD_TO_COOLANT / Math.max(0.05, flowFrac) ** 0.8;
}

export function steadyFuel(power: number, modTemp: number, flowFrac = 1): FuelState {
  const clad = modTemp + power * filmResistance(flowFrac);
  return { clad, fuel: clad + power * R_FUEL_TO_CLAD };
}

/**
 * Advance fuel and clad temperatures. Returns the heat transferred to the
 * coolant during the step, as a fraction of rated power.
 */
export function stepFuel(s: FuelState, power: number, modTemp: number, flowFrac: number, dt: number): number {
  const rcm = filmResistance(flowFrac);
  // Implicit (backward Euler) solve of the coupled 2x2 linear system.
  const a11 = C_FUEL / dt + 1 / R_FUEL_TO_CLAD;
  const a12 = -1 / R_FUEL_TO_CLAD;
  const b1 = (C_FUEL / dt) * s.fuel + power;
  const a21 = -1 / R_FUEL_TO_CLAD;
  const a22 = C_CLAD / dt + 1 / R_FUEL_TO_CLAD + 1 / rcm;
  const b2 = (C_CLAD / dt) * s.clad + modTemp / rcm;
  const det = a11 * a22 - a12 * a21;
  s.fuel = (b1 * a22 - a12 * b2) / det;
  s.clad = (a11 * b2 - a21 * b1) / det;
  return (s.clad - modTemp) / rcm;
}
