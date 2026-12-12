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
/** Confinement multiplier on the IPB98(y,2) scaling in H-mode (an advanced scenario; 1.40 with the RMP coils on) and in L-mode. */
export const H_FACTOR_H = 1.47;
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

// ---------------------------------------------------------------- the machine (stage 2)

/** Toroidal field coils, and the field's ramp rate when energising or de-energising, T/s (leap: minutes, not hours). */
export const TF_COILS = 16;
export const TF_RAMP = 0.02;
/** Stored magnetic energy at full field, GJ, and the dump resistors' discharge time constant, s. */
export const TF_ENERGY = 40;
export const TF_DUMP_TAU = 15;
/** The plasma needs the field within 1 % of full; below 97 % it must end. */
export const FIELD_READY = 0.99;
export const FIELD_LOST = 0.97;
/** Coil operating temperature, the helium supply's floor, and the current-sharing temperature at full field, K (leap: HTS margins). */
export const COIL_T_NOMINAL = 20;
export const HE_T_MIN = 18;
export const COIL_T_CS = 32;
/** Coil heat capacity (kJ/K), conductance to the helium (kW/K), and the helium loop's heat capacity (kJ/K). */
export const COIL_C = 37.5;
export const COIL_H = 0.625;
export const HE_C = 300;
/** Heat into the coils: static total (kW) and nuclear, per 100 MW of fusion power (kW), shared unevenly by port shielding. */
export const COIL_STATIC = 5;
export const COIL_NUCLEAR_PER_100MW = 1;
/** Two refrigerator trains, each removing this much at 20 K, kW. */
export const CRYO_TRAIN = 15;
/** A coil past its current-sharing temperature quenches; without protection it burns through in this time, s. */
export const QUENCH_BURN_TIME = 5;

/** Heating: 8 gyrotrons of 5 MW and 2 neutral-beam injectors of 10 MW, with their wall-plug efficiencies. */
export const GYROTRONS = 8;
export const GYRO_MW = 5;
export const NBI_UNITS = 2;
export const NBI_MW = 10;
export const ECRH_EFFICIENCY = 0.5;
export const NBI_EFFICIENCY = 0.35;
/** Units above 90 % of rating trip now and then (mean hours between trips), and need this long to restart after a reset, s. */
export const GYRO_MTBT_H = 8;
export const NBI_MTBT_H = 12;
export const HEAT_RESTART = 30;

/** Divertor: wetted area (m²), tile temperature with no load (°C), °C per MW/m², time constant (s). */
export const DIV_AREA = 3;
export const DIV_T0 = 150;
export const DIV_T_PER_MWM2 = 80;
export const DIV_TAU = 5;
/** Tungsten's limits: alarm, damage (erosion counts), and protection termination after 2 s above, °C. */
export const DIV_T_ALARM = 1000;
export const DIV_T_DAMAGE = 1200;
export const DIV_T_TRIP = 1500;
/** ELMs: each dumps this fraction of the stored energy; RMP coils suppress them at this cost to confinement. */
export const ELM_FRACTION = 0.05;
export const RMP_CONFINEMENT = 0.95;

// ---------------------------------------------------------------- the plant (stage 3)

/** Neutron energy multiplication in the lithium–lead blanket. */
export const BLANKET_MULT = 1.15;
/** Helium: rated outlet and inlet temperatures, °C; outlet setpoint held by the dump valve. */
export const HE_T_OUT = 600;
export const HE_T_IN = 400;
/** Helium loop and blanket structure heat capacities, MJ/K, and the structure–helium conductance at full flow, MW/K. */
export const HE_LOOP_C = 1200;
export const BLANKET_C = 300;
export const BLANKET_UA = 46;
/** Helium flow × heat capacity at full flow, MW/K (about 2200 kg/s; a 200 K rise at 2300 MW). */
export const HE_MCP = 11.5;
/** Leap: a heated standby keeps the loop at no less than this, °C. */
export const HE_T_FLOOR = 300;
/** Blanket structure (EUROFER-like steel) alarm and protection-trip temperatures, °C. */
export const BLANKET_T_ALARM = 680;
export const BLANKET_T_TRIP = 720;
/** Two helium circulators, each 50 % of the flow, drawing this much electricity at full flow, MW. */
export const CIRCULATOR_MW = 35;
/** Heat rejection (dump) capacity, MW. */
export const DUMP_MW = 2600;
/** Decay heat of the activated structure: fraction of the neutron power, and its fall time, s. */
export const ACTIVATION_FRACTION = 0.015;
export const ACTIVATION_TAU = 3600;

/** Supercritical-CO₂ Brayton turbine-generator: efficiency at the rated outlet temperature, maximum output, ramp rate (MW/s). */
export const BRAYTON_EFF = 0.46;
export const GEN_MAX = 1100;
export const GEN_RAMP = 1.0;
/** Shaft speed (rpm, 50 Hz grid), run-up rate (rpm/s) and the sync window (rpm). */
export const TG_RPM = 3000;
export const TG_RUNUP = 50;
export const TG_SYNC_WINDOW = 30;

/** House loads, MW: each refrigerator train, the tritium plant, and everything else (vacuum, magnet supplies, buildings). */
export const CRYO_TRAIN_MWE = 10;
export const TRITIUM_PLANT_MWE = 8;
export const OTHER_MWE = 25;

/** Tritium: atomic mass (kg), decay constant (1/s, 12.3-year half-life). */
export const T_MASS = 3.016 * 1.6605e-27;
export const T_DECAY = Math.LN2 / (12.32 * 365.25 * 86400);
/**
 * Fuel cycle time constants, s. Leap: hours rather than the days of a real
 * plant, so that a shift sees the cycle move.
 */
export const T_PROCESS_TAU = 3600;
export const T_EXTRACT_TAU = 4 * 3600;
/** Breeding ratio with the lithium-6 enrichment at 30 % and at 90 %. */
export const TBR_MIN = 0.98;
export const TBR_MAX = 1.18;
/** Below this, the store cannot supply tritium for fuelling, kg. */
export const T_STORE_MIN = 0.05;
