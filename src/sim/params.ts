/**
 * Unit 1 plant constants. All tuning lives here.
 *
 * Conventions:
 * - Reactivity in pcm (1 pcm = 1e-5 Δk/k) at module boundaries; kinetics uses Δk/k.
 * - Temperatures in °C (Doppler converts to K internally).
 * - Neutron population `n` is normalised so n = 1 is 100 % rated fission power.
 * - Rod positions in steps withdrawn, 0 (fully inserted) to 228 (fully withdrawn).
 */

export const RATED_THERMAL_MW = 3000;

// ---------------------------------------------------------------- Kinetics
/** Delayed-neutron data (U-235 thermal, Keepin), scaled to BETA_EFF. */
export const BETA_EFF = 0.0065;
export const DELAYED_FRACTIONS = [0.033, 0.219, 0.196, 0.395, 0.115, 0.042] as const;
export const DELAYED_LAMBDA = [0.0124, 0.0305, 0.111, 0.301, 1.14, 3.01] as const; // 1/s
export const BETA_I = DELAYED_FRACTIONS.map((f) => f * BETA_EFF);
/** Prompt neutron generation time, s. */
export const LAMBDA_PROMPT = 2e-5;
/**
 * Intrinsic + startup source strength, in units of n per second. Chosen so a
 * shutdown core at about -5000 pcm reads about 100 cps on the source range.
 */
export const NEUTRON_SOURCE = 2.5e-6;
/** Kinetics sub-step, s (implicit Euler; stable, accurate for periods ≫ this). */
export const KINETICS_SUBSTEP = 0.005;

// ---------------------------------------------------------------- Reactivity budget (pcm)
/**
 * Core excess reactivity with all rods out, no boron, no xenon or samarium,
 * at the reference (hot zero power) temperatures.
 */
export const CORE_EXCESS_PCM = 16000;
/** Soluble boron worth, pcm per ppm. */
export const BORON_WORTH_PCM_PER_PPM = -10;

/** Reference temperatures for the feedback model (hot zero power). */
export const T_REF_MOD = 291.7; // °C
export const T_REF_FUEL = 291.7; // °C

/** Doppler: ρ = DOPPLER_COEFF × (√T_fuel[K] − √T_ref[K]). About −2.5 pcm/K at 650 °C. */
export const DOPPLER_COEFF = -150; // pcm / √K

/**
 * Moderator temperature coefficient MTC(T, B) = (MTC_BASE + MTC_PER_PPM·B) · f(T),
 * where f(T_ref) = 1 and f falls linearly to MTC_COLD_FACTOR at 20 °C. Hot MTC
 * runs from −45 pcm/K at 0 ppm to about −22 pcm/K at 1500 ppm, and becomes
 * positive above 3000 ppm.
 */
export const MTC_BASE = -45; // pcm/K at 0 ppm, T_ref
export const MTC_PER_PPM = 0.015; // pcm/K per ppm
export const MTC_COLD_FACTOR = 0.2;

/** Equilibrium xenon worth at 100 % power, pcm (positive magnitude). */
export const XENON_EQ100_PCM = 2700;
/** Equilibrium samarium worth during power operation, pcm (positive magnitude). */
export const SAMARIUM_EQ_PCM = 700;

// ---------------------------------------------------------------- Fission products
export const GAMMA_I = 0.0639;
export const GAMMA_XE = 0.00237;
export const LAMBDA_I = 2.87e-5; // 1/s (6.7 h)
export const LAMBDA_XE = 2.09e-5; // 1/s (9.2 h)
/** Xe-135 burnout rate at 100 % flux: σ_a φ, 1/s. */
export const XE_BURNOUT_100 = 7.95e-5;
export const GAMMA_PM = 0.0113;
export const LAMBDA_PM = 3.63e-6; // 1/s (53 h)
/** Sm-149 burnout rate at 100 % flux, 1/s. */
export const SM_BURNOUT_100 = 1.23e-6;

// ---------------------------------------------------------------- Decay heat
/**
 * Exponential fit to Way–Wigner decay heat after about 1 year of operation
 * (within ±3 % from 1 s to 30 days). Amplitudes are fractions of the
 * pre-shutdown fission power.
 */
export const DECAY_HEAT_AMPLITUDE = [
  0.01095, 0.01814, 0.01218, 0.007911, 0.004835, 0.003278, 0.001738, 0.001533,
] as const;
export const DECAY_HEAT_LAMBDA = [1.0, 0.1, 0.01, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7] as const;
/** Share of fission energy released later as decay heat (about 6 %). */
export const DECAY_HEAT_FRACTION = DECAY_HEAT_AMPLITUDE.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------- Fuel heat transfer
/** Thermal resistances in K per unit (normalised) power. */
export const R_FUEL_TO_CLAD = 318; // gives a fuel average of about 650 °C at 100 %
export const R_CLAD_TO_COOLANT = 25; // film, at rated flow
/** Heat capacities in (normalised power · s) per K: gives τ_fuel ≈ 5 s and τ_clad ≈ 0.5 s. */
export const C_FUEL = 5 / R_FUEL_TO_CLAD;
export const C_CLAD = 0.5 / R_CLAD_TO_COOLANT;
/** Peak-to-average ratio for an estimated fuel centreline temperature. */
export const FUEL_CENTRELINE_FACTOR = 2.0;

// ---------------------------------------------------------------- Coolant (M1 test harness)
/** Core coolant temperature rise at 100 % power and rated flow, K. */
export const CORE_DT_RATED = 33;
/** Programmed Tavg: hot zero power to full power, °C. */
export const TAVG_HZP = 291.7;
export const TAVG_HFP = 307.0;
export const T_COLD_SHUTDOWN = 60;

// ---------------------------------------------------------------- Rods
export const ROD_STEPS = 228;
/** Steps a bank still has to travel when the next bank starts moving (100-step overlap). */
export const BANK_OVERLAP_START = 128;
export interface BankDef {
  id: string;
  label: string;
  worthPcm: number;
  kind: 'shutdown' | 'control';
}
export const BANKS: readonly BankDef[] = [
  { id: 'SA', label: 'Shutdown A', worthPcm: 1500, kind: 'shutdown' },
  { id: 'SB', label: 'Shutdown B', worthPcm: 1500, kind: 'shutdown' },
  { id: 'CA', label: 'Control A', worthPcm: 800, kind: 'control' },
  { id: 'CB', label: 'Control B', worthPcm: 1100, kind: 'control' },
  { id: 'CC', label: 'Control C', worthPcm: 1100, kind: 'control' },
  { id: 'CD', label: 'Control D', worthPcm: 1000, kind: 'control' },
];
export const CONTROL_BANK_IDX = [2, 3, 4, 5] as const;
/** Maximum value of the control-bank overlap counter (all control banks fully out). */
export const OVERLAP_COUNTER_MAX = 3 * BANK_OVERLAP_START + ROD_STEPS; // 612
/** Rod speed limits, steps per minute. */
export const ROD_SPEED_MIN = 8;
export const ROD_SPEED_MAX = 72;
export const ROD_SPEED_DEFAULT = 48;
/** Time for a fully withdrawn rod to fall to the bottom after a trip, s. */
export const ROD_DROP_TIME = 2.0;

// ---------------------------------------------------------------- Instruments
/** Source range counts per second per unit n. */
export const SR_CPS_PER_N = 1e11;
export const SR_MAX_CPS = 1e6;
export const SR_MIN_CPS = 0.1;
/** Intermediate range amps per unit n. */
export const IR_AMPS_PER_N = 1e-3;
export const IR_MIN_AMPS = 1e-11;
export const IR_MAX_AMPS = 1e-3;
/** Startup-rate meter filter time constant, s. */
export const SUR_FILTER_TAU = 2.0;

// ---------------------------------------------------------------- Interim core protection (full RPS in M4)
export const TRIP_HIGH_FLUX_PCT = 109;
export const TRIP_HIGH_SUR_DPM = 5;
