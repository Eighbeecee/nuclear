/**
 * The grid control centre (C4): one control area that both units feed, with
 * other generators, a tie-line to a neighbour, and its own load.
 *
 * Frequency is carried per unit (1.0 = nominal); each scenario chooses 50 or
 * 60 Hz. The units' turbines run at their own rated speed times the per-unit
 * frequency, so the 60 Hz PWR and the 50 Hz RBMK share one grid.
 */

export type GenKind = 'gas' | 'hydro' | 'coal' | 'wind' | 'solar';

/** A generator other than the two units. */
export interface GenDef {
  id: string;
  label: string;
  kind: GenKind;
  /** Maximum output, MW. */
  capacity: number;
  /** Minimum stable output when on line, MW. */
  min: number;
  /** Setpoint ramp, MW/min. */
  ramp: number;
  /** Running cost, $/MWh. */
  cost: number;
  /** Cost of a start, $. */
  startCost: number;
  /** Time from start to on line, s (Infinity: cannot be started in a scenario). */
  startTime: number;
  /** Inertia constant, s, on `capacity`. */
  h: number;
  /** Governor droop (fraction) for primary response; none for wind and solar. */
  droop?: number;
  /** Governor time constant, s. */
  tGov?: number;
  /** Can start with the grid dead. */
  blackStart?: boolean;
}

export interface GenState {
  id: string;
  online: boolean;
  /** Seconds until on line, while starting. */
  starting?: number;
  /** Dispatcher's setpoint, MW. */
  setpoint: number;
  /** Setpoint as ramped, MW. */
  ref: number;
  /** Primary (governor) response, MW, lagged. */
  primary: number;
  /** Share of automatic generation control, MW. */
  agc: number;
  /** Takes part in AGC. */
  onAgc: boolean;
  /** Actual output, MW. */
  p: number;
  tripped?: boolean;
}

/** The area's nuclear units: Unit 1 (PWR), Unit 2 (RBMK), Unit 3 (fusion). */
export type GridUnitId = 'u1' | 'u2' | 'u3';
export const GRID_UNITS: readonly GridUnitId[] = ['u1', 'u2', 'u3'];
export const UNIT_LABEL: Record<GridUnitId, string> = { u1: 'Unit 1', u2: 'Unit 2', u3: 'Unit 3' };

/** One of the units, as the grid sees it each step. */
export interface UnitLink {
  id: GridUnitId;
  label: string;
  /** Electrical output, MW. */
  mwe: number;
  /** Generator breaker(s) closed. */
  online: boolean;
  /** Rated output, MW. */
  rated: number;
  /** Rotating energy at nominal speed while on line, MW·s (H × MVA). */
  inertia: number;
  /** Marginal cost, $/MWh. */
  cost: number;
}

/** An instruction to a unit's crew. */
export interface Order {
  id: number;
  unit: GridUnitId;
  /** Target output, MW. */
  target: number;
  issuedAt: number;
  /** Deadline, simulated time. */
  by: number;
  ackedAt?: number;
  /** When the unit's output came within tolerance of the target. */
  metAt?: number;
  status: 'open' | 'met' | 'late' | 'replaced';
}

export interface GridLogEntry {
  t: number;
  text: string;
}

export interface GridScore {
  seconds: number;
  /** Seconds with |Δf| within ±0.2 Hz. */
  inBand: number;
  /** Seconds with spinning reserve at or above the requirement. */
  reserveOk: number;
  /** Energy not served, MWh. */
  ens: number;
  /** Running cost, $. */
  cost: number;
  /** Merit-order cost of the same energy, $ (the benchmark). */
  refCost: number;
  /** Largest frequency deviation, Hz. */
  worstDev: number;
}

export interface GridScenarioRun {
  id: string;
  title: string;
  startedAt: number;
  duration: number;
  status: 'running' | 'ended';
  /** Events still to come. */
  next: number;
  result?: GridResult;
}

export interface GridResult {
  score: number;
  lines: { label: string; detail: string; points: number; max: number }[];
  units: { unit: GridUnitId; orders: number; acked: number; met: number }[];
}

export interface GridState {
  /** Nominal frequency, Hz. */
  f0: 50 | 60;
  /** Frequency, per unit. */
  f: number;
  /** Rate of change of frequency, per unit per second. */
  rocof: number;
  /** Simulated time of day at t = 0, hours. */
  startHour: number;
  /** Simulated time, s. */
  t: number;
  /** Whole-system collapse (black). */
  dead: boolean;
  gens: GenState[];
  /** Hydro's water left, MWh. */
  water: number;
  /** Area control error, MW (positive: generating too much). */
  ace: number;
  /** Load as connected, MW (after shedding and damping). */
  loadMW: number;
  /** Load that would be connected with every customer in service, MW. */
  demandMW: number;
  /** Total generation, MW. */
  genMW: number;
  /** Spinning reserve, MW. */
  reserve: number;
  /** Running cost, $/h. */
  costRate: number;
  /** Load model. */
  load: {
    /** Scale on the daily profile. */
    scale: number;
    /** Flat industrial load on top of the profile, MW. */
    base: number;
    /** Slow random walk, fraction. */
    noise: number;
    /** Step change from events, MW. */
    step: number;
    /** Fraction of load connected (feeders in service), 0–1. */
    connected: number;
    /** Under-frequency stages tripped (each sheds a block). */
    ufls: number;
    /** Blocks shed by hand. */
    manual: number;
  };
  /** Weather: wind and solar availability, and their errors from forecast. */
  /** Wind availability errors: a random walk, and an event factor moving toward `windTarget` at `windRate` per second. */
  weather: { windError: number; windEvent: number; windTarget?: number; windRate?: number; cloud: number };
  tie: { connected: boolean; scheduled: number; flow: number; angle: number; limit: number; overload: number };
  agc: { on: boolean; integral: number; next: number };
  /** Under-frequency load shedding armed. */
  uflsArmed: boolean;
  orders: Order[];
  orderSeq: number;
  /** Automatic crews follow orders for the units. */
  autoCrew: Record<GridUnitId, boolean>;
  score: GridScore;
  log: GridLogEntry[];
  scenario: GridScenarioRun | null;
  seed: number;
}
