/** Temperature and boron reactivity feedback (all in pcm). Each is a state function. */
import {
  BORON_WORTH_PCM_PER_PPM,
  DOPPLER_COEFF,
  MTC_BASE,
  MTC_COLD_FACTOR,
  MTC_PER_PPM,
  T_REF_FUEL,
  T_REF_MOD,
} from '../params';

const K = 273.15;
/** Slope of f(T): f(T_ref) = 1, f(20 °C) = MTC_COLD_FACTOR. */
const MTC_F_SLOPE = (1 - MTC_COLD_FACTOR) / (T_REF_MOD - 20);

export function dopplerReactivity(fuelTempC: number): number {
  return DOPPLER_COEFF * (Math.sqrt(fuelTempC + K) - Math.sqrt(T_REF_FUEL + K));
}

/** Doppler coefficient at a fuel temperature, pcm/K. */
export function dopplerCoefficient(fuelTempC: number): number {
  return DOPPLER_COEFF / (2 * Math.sqrt(fuelTempC + K));
}

/** MTC at a moderator temperature and boron concentration, pcm/K. */
export function moderatorCoefficient(tempC: number, boronPpm: number): number {
  const f = 1 + MTC_F_SLOPE * (tempC - T_REF_MOD);
  return (MTC_BASE + MTC_PER_PPM * boronPpm) * f;
}

/** Moderator temperature reactivity relative to T_REF_MOD: the integral of the MTC. */
export function moderatorReactivity(tempC: number, boronPpm: number): number {
  const dT = tempC - T_REF_MOD;
  return (MTC_BASE + MTC_PER_PPM * boronPpm) * (dT + 0.5 * MTC_F_SLOPE * dT * dT);
}

export function boronReactivity(boronPpm: number): number {
  return BORON_WORTH_PCM_PER_PPM * boronPpm;
}
