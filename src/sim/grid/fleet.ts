/**
 * The control area's own generators, load profile and weather (C4).
 *
 * A mid-sized system around the two nuclear units (2 GW between them): peak
 * load about 4.6 GW, night about 2.9 GW.
 */
import type { GenDef } from './types';

export const GENS: GenDef[] = [
  { id: 'coal1', label: 'Coal A', kind: 'coal', capacity: 600, min: 280, ramp: 6, cost: 38, startCost: 60_000, startTime: Infinity, h: 4, droop: 0.05, tGov: 20 },
  { id: 'coal2', label: 'Coal B', kind: 'coal', capacity: 600, min: 280, ramp: 6, cost: 41, startCost: 60_000, startTime: Infinity, h: 4, droop: 0.05, tGov: 20 },
  { id: 'hydro', label: 'Hydro', kind: 'hydro', capacity: 800, min: 40, ramp: 120, cost: 8, startCost: 500, startTime: 120, h: 3, droop: 0.04, tGov: 3, blackStart: true },
  { id: 'gas1', label: 'Gas turbine 1', kind: 'gas', capacity: 160, min: 40, ramp: 25, cost: 115, startCost: 4_000, startTime: 600, h: 5, droop: 0.05, tGov: 4 },
  { id: 'gas2', label: 'Gas turbine 2', kind: 'gas', capacity: 160, min: 40, ramp: 25, cost: 118, startCost: 4_000, startTime: 600, h: 5, droop: 0.05, tGov: 4 },
  { id: 'gas3', label: 'Gas turbine 3', kind: 'gas', capacity: 160, min: 40, ramp: 25, cost: 121, startCost: 4_000, startTime: 600, h: 5, droop: 0.05, tGov: 4 },
  { id: 'gas4', label: 'Gas turbine 4', kind: 'gas', capacity: 160, min: 40, ramp: 25, cost: 124, startCost: 4_000, startTime: 600, h: 5, droop: 0.05, tGov: 4 },
  { id: 'wind', label: 'Wind farms', kind: 'wind', capacity: 700, min: 0, ramp: 0, cost: 0, startCost: 0, startTime: 0, h: 0 },
  { id: 'solar', label: 'Solar parks', kind: 'solar', capacity: 450, min: 0, ramp: 0, cost: 0, startCost: 0, startTime: 0, h: 0 },
];

/** Hydro's water for the day, MWh. */
export const HYDRO_WATER = 6000;

/** Hourly load, MW, on a weekday (index = hour; interpolated). */
const PROFILE = [3000, 2900, 2850, 2850, 2900, 3050, 3400, 3900, 4250, 4300, 4250, 4200, 4150, 4100, 4050, 4050, 4150, 4400, 4600, 4550, 4300, 3950, 3550, 3200, 3000];

/** Load at a time of day (hours, wraps at 24), MW. */
export function profileLoad(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const i = Math.floor(h);
  const k = h - i;
  return PROFILE[i]! * (1 - k) + PROFILE[i + 1]! * k;
}

/** Forecast wind availability (fraction of capacity) through the day: windier at night. */
export function windForecast(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  return 0.45 + 0.15 * Math.cos(((h - 3) / 24) * 2 * Math.PI);
}

/** Clear-sky solar availability (fraction of capacity). */
export function solarForecast(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h < 6 || h > 20) return 0;
  return Math.max(0, Math.sin(((h - 6) / 14) * Math.PI)) * 0.85;
}

/** Spinning reserve the area must hold, MW (the largest unit's infeed). */
export const RESERVE_REQUIRED = 600;

/** Under-frequency load shedding: stage thresholds (Hz below nominal) and the share of load each sheds. */
export const UFLS_STAGES = [0.8, 1.1, 1.4];
export const UFLS_BLOCK = 0.1;

/** Frequency band the dispatcher is scored on, Hz either side of nominal. */
export const FREQ_BAND = 0.2;

/** Load damping: % change of load per % change of frequency. */
export const LOAD_DAMPING = 1.5;

/** Frequency bias for the area control error, MW per Hz. */
export const BIAS_MW_PER_HZ = 1500;

/**
 * Tie-line: synchronising power (MW per radian), the overload limit (it must
 * carry the loss of the largest unit), the largest schedule, and the import
 * and export prices, $/MWh.
 */
export const TIE = { stiffness: 4000, limit: 1500, schedule: 800, importPrice: 90, exportPrice: 35 };

/** Value of lost load, $/MWh (energy not served is costed at this in the totals). */
export const VOLL = 5000;
