/**
 * Unit 3's machine (C6): a fictional compact D–T tokamak of about 2060.
 * Figures are design values; where the model takes a leap to stay
 * operable, the constant says so.
 */

/** Major radius, m. */
export const R0 = 4.0;
/** Minor radius, m (aspect ratio 3). */
export const A = R0 / 3;
export const KAPPA = 1.8;
export const DELTA = 0.4;
/** Toroidal field on axis, T (HTS coils at 20 K). */
export const B0 = 6.0;
export const EPS = A / R0;
/** Plasma volume, m³: 2π² R a² κ. */
export const VOLUME = 2 * Math.PI ** 2 * R0 * A ** 2 * KAPPA;
/** Plasma surface, m². */
export const SURFACE = 4 * Math.PI ** 2 * R0 * A * Math.sqrt((1 + KAPPA ** 2) / 2);
/** Poloidal circumference, m. */
export const CIRCUMFERENCE = 2 * Math.PI * A * Math.sqrt((1 + KAPPA ** 2) / 2);
export const MU0 = 4e-7 * Math.PI;

/** Energy per D–T fusion, J (17.6 MeV), and the alpha particle's share. */
export const E_FUSION = 17.6e6 * 1.602e-19;
export const ALPHA_FRACTION = 3.5 / 17.6;

/** Design point: plasma current, MA, and fusion power, MW. */
export const IP_RATED = 11;
export const PFUS_RATED = 2000;

/**
 * Leap: one profile shape for the whole plasma. Fusion power from the
 * volume-average density and temperature is multiplied by this peaking
 * factor (peaked profiles burn more than flat ones).
 */
export const PEAKING = 2.0;
/** Confinement multiplier on the IPB98(y,2) scaling in H-mode (an advanced scenario) and in L-mode. */
export const H_FACTOR_H = 1.4;
export const H_FACTOR_L = 0.55;
/** H-mode ends below this fraction of the L–H threshold (hysteresis). */
export const HL_FRACTION = 0.75;

/** Particle confinement, s, in H- and L-mode (leap: fixed times, scaled by pumping). */
export const TAU_P_H = 4;
export const TAU_P_L = 1.5;
/** Helium ash is held this many energy confinement times at full pumping (leap: an excellent divertor pump; designs assume about 5). */
export const TAU_HE_RATIO = 3;
/** Intrinsic impurity fraction, and the extra a full seeding valve sustains (neon, Z = 10). */
export const IMP_INTRINSIC = 0.001;
export const IMP_SEED_MAX = 0.006;
export const IMP_Z = 10;
export const IMP_TAU = 3;

/**
 * Leap: plasma resistance, Ω, at 10 keV and Zeff = 1, falling as 1/T (Spitzer
 * falls as T^-1.5). Set so that the solenoid's flux lasts about an hour at full
 * power without more current drive, and ten minutes or so in low-power L-mode.
 */
export const R_PLASMA_10KEV = 15e-9;
/** Plasma self-inductance, H: μ0 R (ln(8R/a) + li/2 − 2) with li = 0.8. */
export const L_PLASMA = MU0 * R0 * (Math.log((8 * R0) / A) + 0.4 - 2);
/** Central solenoid flux budget, Wb, and its recharge rate with no plasma, Wb/s. */
export const FLUX_MAX = 220;
export const FLUX_RECHARGE = 5;
/** With the flux spent, the plasma current relaxes to the non-inductive current with this time, s. */
export const TAU_LR = 60;
/** Current drive efficiency, 10²⁰ A/(W m²) (electron-cyclotron and beams alike). */
export const CD_EFFICIENCY = 0.3;

/**
 * Vertical stability. Leap: the conducting wall slows the instability to a
 * growth time of 125 ms (real ones are a few ms), so it can be stepped at 5 ms.
 */
export const VS_GROWTH = 8;
/** The position controller's gain (1/s) and its fastest correction, m/s. */
export const VS_GAIN = 40;
export const VS_MAX_RATE = 0.6;
/** A vertical displacement event: the plasma touches the wall past this, m. */
export const VDE_LIMIT = 0.15;

/** Operating limits. Leap: a wall-stabilised βN limit (no-wall plasmas reach about 3.5). */
export const BETA_N_LIMIT = 4.8;
/** The predictor starts counting a limit at these: βN, density / Greenwald, q95 (from above). */
export const BETA_N_WARN = 4.2;
export const DENSITY_WARN = 0.9;
export const Q95_WARN = 3.0;
/** Burn control never asks for more than this fraction of the Greenwald density, nor density control for more than this. */
export const BURN_DENSITY_GUARD = 0.88;
export const DENSITY_GUARD = 0.85;
/** Density just after breakdown, 10²⁰ m⁻³ (under the Greenwald limit at 0.5 MA). */
export const BREAKDOWN_DENSITY = 0.04;
export const Q95_LIMIT = 2.2;
export const GREENWALD_LIMIT = 1.0;
/** Ramp-down: the plasma is ended cleanly below this current, MA. */
export const SOFT_LANDING_IP = 0.5;
/** Breakdown needs this much electron-cyclotron power, MW, and solenoid flux, Wb. */
export const BREAKDOWN_ECRH = 5;
export const BREAKDOWN_FLUX = 150;

/** First wall: life used by a disruption, %, by kind (per MA of current). */
export const WALL_DAMAGE_MITIGATED = 0.05;
export const WALL_DAMAGE_UNMITIGATED = 1.5;
/** An unmitigated disruption above this current, MA, makes a runaway-electron beam that burns through the wall. */
export const RUNAWAY_BURN_THROUGH_IP = 8;
