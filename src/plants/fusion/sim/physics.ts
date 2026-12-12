/**
 * Plasma physics for Unit 3: the standard zero-dimensional relations,
 * as pure functions. Densities in 10²⁰ m⁻³, temperatures in keV, powers in
 * MW, currents in MA.
 */
import { A, B0, CIRCUMFERENCE, DELTA, EPS, KAPPA, MU0, R0, SURFACE, VOLUME } from './params';

/**
 * D–T reactivity ⟨σv⟩, m³/s, from the Bosch–Hale (1992) fit, valid 0.2–100 keV.
 */
export function sigmaV(T: number): number {
  if (!(T > 0.2)) return 0;
  const bg = 34.3827;
  const mrc2 = 1124656;
  const c = [1.17302e-9, 1.51361e-2, 7.51886e-2, 4.60643e-3, 1.35e-2, -1.0675e-4, 1.366e-5];
  const theta = T / (1 - (T * (c[1]! + T * (c[3]! + T * c[5]!))) / (1 + T * (c[2]! + T * (c[4]! + T * c[6]!))));
  const xi = Math.cbrt(bg ** 2 / (4 * theta));
  return c[0]! * theta * Math.sqrt(xi / (mrc2 * T ** 3)) * Math.exp(-3 * xi) * 1e-6;
}

/** Plasma temperature, keV, from stored energy (MJ) and density: W = 3 n T V. */
export const temperature = (W: number, n: number): number => (n > 1e-4 ? (W * 1e6) / (3 * n * 1e20 * 1.602e-16 * VOLUME) : 0);
export const storedEnergy = (T: number, n: number): number => (3 * n * 1e20 * T * 1.602e-16 * VOLUME) / 1e6;

/** IPB98(y,2) energy confinement time, s. P: loss power, MW; n: 10²⁰ m⁻³; M: mean ion mass. */
export function tauE98(Ip: number, n: number, P: number, M: number): number {
  return 0.0562 * Math.max(Ip, 0.05) ** 0.93 * B0 ** 0.15 * Math.max(P, 1) ** -0.69 * Math.max(n * 10, 0.1) ** 0.41 * M ** 0.19 * R0 ** 1.97 * EPS ** 0.58 * KAPPA ** 0.78;
}

/**
 * Martin (2008) L–H threshold power, MW, with the usual isotope factor (2 / M).
 * Below about 0.4 × 10²⁰ m⁻³ the threshold stops falling (the low-density branch), so a
 * freshly formed plasma is not in H-mode on a few MW.
 */
export const lhThreshold = (n: number, M: number): number => 0.0488 * Math.max(n, 0.4) ** 0.717 * B0 ** 0.803 * SURFACE ** 0.941 * (2 / M);

/** Greenwald density limit, 10²⁰ m⁻³. */
export const greenwald = (Ip: number): number => Ip / (Math.PI * A ** 2);

/** Edge safety factor (the ITER shape formula). */
export function q95(Ip: number): number {
  if (Ip < 0.05) return 99;
  const shape = (1 + KAPPA ** 2 * (1 + 2 * DELTA ** 2 - 1.2 * DELTA ** 3)) / 2;
  return ((5 * A ** 2 * B0) / (R0 * Ip)) * shape * ((1.17 - 0.65 * EPS) / (1 - EPS ** 2) ** 2);
}

/** Volume-average pressure, Pa. */
export const pressure = (W: number): number => ((2 / 3) * W * 1e6) / VOLUME;
/** Toroidal beta, %, and normalised beta. */
export const betaT = (W: number): number => (100 * 2 * MU0 * pressure(W)) / B0 ** 2;
export const betaN = (W: number, Ip: number): number => (Ip > 0.05 ? (betaT(W) * A * B0) / Ip : 0);
/** Poloidal beta. */
export function betaP(W: number, Ip: number): number {
  const Bp = (MU0 * Ip * 1e6) / CIRCUMFERENCE;
  return Ip > 0.05 ? (2 * MU0 * pressure(W)) / Bp ** 2 : 0;
}
/** Bootstrap current, MA: f_bs ≈ 0.7 √ε β_p, at most 95 %. */
export const bootstrap = (W: number, Ip: number): number => Ip * Math.min(0.95, 0.7 * Math.sqrt(EPS) * betaP(W, Ip));

/** Bremsstrahlung, MW. */
export const bremsstrahlung = (n: number, T: number, zeff: number): number => 5.35e-3 * zeff * n ** 2 * Math.sqrt(Math.max(T, 0)) * VOLUME;
/** Impurity line radiation, MW (leap: one cooling curve, falling as T^-1/2, for the seeded neon). */
export const lineRadiation = (n: number, T: number, fImp: number): number => n ** 2 * fImp * (112 / Math.sqrt(Math.max(T, 0.05))) * VOLUME;

/** A deterministic random sequence (mulberry32, exact 32-bit arithmetic): the next state, and its value in [0, 1). */
export const nextRandom = (x: number): number => (x + 0x6d2b79f5) >>> 0;
export function randomValue(x: number): number {
  let t = Math.imul(x ^ (x >>> 15), x | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** How close to a limit, 0 below `from` rising to 1 at `to` (either direction). */
export function approach(x: number, from: number, to: number): number {
  const f = (x - from) / (to - from);
  return Math.max(0, Math.min(1, f));
}
