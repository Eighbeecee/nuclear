/**
 * The grid model (C4): one control area, stepped with the plants.
 *
 * - Frequency follows the swing equation on the area's rotating energy (the
 *   generators on line and the two units), with load damping.
 * - Dispatchable generators (coal, hydro, gas) follow their setpoints at
 *   their ramp rates, add a governor (droop) response with a lag, and take
 *   a share of automatic generation control. Wind and solar follow the
 *   weather; hydro spends a water budget.
 * - A tie-line to a large neighbour carries power by the phase angle between
 *   the areas, which also lends the neighbour's frequency response. It trips
 *   when overloaded, leaving an island.
 * - The area control error is the tie flow off schedule plus the frequency
 *   bias; AGC (every 2 s, proportional and integral) corrects it.
 * - Under-frequency load shedding trips blocks of load in stages; below
 *   94 % frequency the system collapses.
 *
 * Everything is deterministic (a seeded random walk for load and wind).
 */
import { BIAS_MW_PER_HZ, FREQ_BAND, GENS, HYDRO_WATER, LOAD_DAMPING, RESERVE_REQUIRED, TIE, UFLS_BLOCK, UFLS_STAGES, VOLL, profileLoad, solarForecast, windForecast } from './fleet';
import { GRID_UNITS, UNIT_LABEL, type GenDef, type GridState, type GridUnitId, type Order, type UnitLink } from './types';

const AGC_PERIOD = 2;
/** The neighbour's frequency response as seen through the tie, MW per unit frequency. */
const NEIGHBOUR_DAMPING = 150_000;
/** Below this the area collapses. */
const COLLAPSE_PU = 0.94;
const LOG_KEEP = 80;
/** A dispatchable machine's no-load losses (auxiliaries, windage), fraction of capacity. */
const NO_LOAD = 0.01;

export const genDef = (id: string): GenDef => {
  const d = GENS.find((g) => g.id === id);
  if (!d) throw new Error(`Unknown generator: ${id}`);
  return d;
};

export interface GridOptions {
  f0?: 50 | 60;
  startHour?: number;
  seed?: number;
  /** Load scale on the daily profile. */
  scale?: number;
  /** Flat load on top of the profile, MW (the industry that came with Unit 3). */
  baseLoad?: number;
  /** Start with the grid dead (black start). */
  dead?: boolean;
  tie?: boolean;
  /** Tie-line schedule at the start, MW (export positive). */
  tieSchedule?: number;
  /** Output of each unit at the start, MW (to dispatch the rest around). */
  units?: { mwe: number; rated: number }[];
}

export function newGrid(o: GridOptions = {}): GridState {
  const sys: GridState = {
    f0: o.f0 ?? 50,
    f: 1,
    rocof: 0,
    startHour: o.startHour ?? 12,
    t: 0,
    dead: false,
    gens: GENS.map((d) => ({ id: d.id, online: d.kind === 'wind' || d.kind === 'solar', setpoint: 0, ref: 0, primary: 0, agc: 0, onAgc: d.kind === 'hydro' || d.kind === 'gas', p: 0 })),
    water: HYDRO_WATER,
    ace: 0,
    loadMW: 0,
    demandMW: 0,
    genMW: 0,
    reserve: 0,
    costRate: 0,
    load: { scale: o.scale ?? 1, base: o.baseLoad ?? 0, noise: 0, step: 0, connected: 1, ufls: 0, manual: 0 },
    weather: { windError: 0, windEvent: 1, cloud: 0.1 },
    tie: { connected: o.tie ?? true, scheduled: 0, flow: 0, angle: 0, limit: TIE.limit, overload: 0 },
    agc: { on: true, integral: 0, next: 0 },
    uflsArmed: true,
    orders: [],
    orderSeq: 0,
    autoCrew: { u1: true, u2: true, u3: true },
    score: { seconds: 0, inBand: 0, reserveOk: 0, ens: 0, cost: 0, refCost: 0, worstDev: 0 },
    log: [],
    scenario: null,
    seed: o.seed ?? 12345,
  };
  if (o.dead) {
    sys.dead = true;
    sys.f = 0;
    sys.tie.connected = false;
    sys.load.connected = 0;
    for (const g of sys.gens) g.online = false;
    return sys;
  }
  sys.tie.scheduled = o.tieSchedule ?? 0;
  balance(sys, (o.units ?? []).reduce((a, u) => a + u.mwe, 0));
  return sys;
}

/** Hour of the day now. */
export const hourOf = (sys: GridState, t = sys.t) => sys.startHour + t / 3600;

/** Wind and solar available now, MW. */
export function renewables(sys: GridState): { wind: number; solar: number } {
  const h = hourOf(sys);
  const wind = genDef('wind').capacity * Math.max(0, Math.min(1, windForecast(h) * (1 + sys.weather.windError) * sys.weather.windEvent));
  const solar = genDef('solar').capacity * solarForecast(h) * (1 - sys.weather.cloud);
  return { wind, solar };
}

/** The load as it stands, before shedding and damping, MW. */
export function demand(sys: GridState, t = sys.t): number {
  return (profileLoad(hourOf(sys, t)) * sys.load.scale + sys.load.base) * (1 + sys.load.noise) + sys.load.step;
}

/** Fraction of load in service (feeders connected, less shed blocks). */
export function servedFraction(sys: GridState): number {
  return Math.max(0, sys.load.connected - (sys.load.ufls + sys.load.manual) * UFLS_BLOCK);
}

/**
 * Economic dispatch at the start: the units' output, then free renewables,
 * hydro (water allowing), coal, and gas as needed; the setpoints are set and
 * the governors settled, so the area starts balanced at nominal frequency.
 */
export function balance(sys: GridState, unitsMW: number): void {
  const { wind, solar } = renewables(sys);
  let need = demand(sys) - unitsMW - wind - solar - sys.tie.scheduled;
  const set = (id: string, mw: number) => {
    const g = sys.gens.find((x) => x.id === id)!;
    const d = genDef(id);
    const p = Math.max(d.min, Math.min(d.capacity, mw));
    g.online = true;
    g.setpoint = g.ref = p;
    g.p = p - NO_LOAD * d.capacity;
    need -= g.p;
  };
  set('coal1', need * 0.35);
  set('coal2', need * 0.35 * (need > 900 ? 1 : 0.8));
  set('hydro', need > 400 ? need * 0.8 : Math.max(genDef('hydro').min, need));
  for (const id of ['gas1', 'gas2', 'gas3', 'gas4']) if (need > 20) set(id, need);
  // Whatever is left (positive or negative) goes on hydro, within its limits.
  const hydro = sys.gens.find((x) => x.id === 'hydro')!;
  const extra = Math.max(genDef('hydro').min - hydro.p, Math.min(genDef('hydro').capacity - hydro.p, need));
  hydro.setpoint = hydro.ref = hydro.ref + extra;
  hydro.p += extra;
  // Hold the reserve: while short of it, run another gas turbine at its minimum and take that off the hydro.
  const headroom = () => sys.gens.filter((g) => g.online && genDef(g.id).droop).reduce((a, g) => a + genDef(g.id).capacity - g.ref, 0);
  for (const id of ['gas1', 'gas2', 'gas3', 'gas4']) {
    const g = sys.gens.find((x) => x.id === id)!;
    if (headroom() >= RESERVE_REQUIRED + 50 || hydro.ref - genDef('hydro').min < genDef(id).min) break;
    if (g.online) continue;
    const d = genDef(id);
    g.online = true;
    g.setpoint = g.ref = d.min;
    g.p = d.min - NO_LOAD * d.capacity;
    hydro.setpoint = hydro.ref = hydro.ref - g.p;
    hydro.p -= g.p;
  }
  sys.gens.find((x) => x.id === 'wind')!.p = wind;
  sys.gens.find((x) => x.id === 'solar')!.p = solar;
  sys.load.noise = 0;
  sys.tie.angle = sys.tie.scheduled / TIE.stiffness;
  sys.tie.flow = sys.tie.scheduled;
  sys.agc.integral = 0;
  sys.demandMW = sys.loadMW = demand(sys);
}

/** A small seeded random number in [-1, 1]. */
function rand(sys: GridState): number {
  sys.seed = (Math.imul(sys.seed, 1664525) + 1013904223) >>> 0;
  return (sys.seed / 4294967296) * 2 - 1;
}

export function log(sys: GridState, text: string, emit?: (text: string) => void): void {
  sys.log.push({ t: sys.t, text });
  if (sys.log.length > LOG_KEEP) sys.log.splice(0, sys.log.length - LOG_KEEP);
  emit?.(text);
}

const hz = (sys: GridState, pu: number) => pu * sys.f0;

/** Output a unit must reach for an order to count as met, MW either side. */
export const orderTolerance = (rated: number) => Math.max(20, 0.02 * rated);

/** One step of the grid. `units` are the two plants as they stand after their own step. */
export function stepGrid(sys: GridState, units: readonly UnitLink[], dt: number, emit: (text: string) => void): void {
  sys.t += dt;
  const { wind, solar } = renewables(sys);
  // Slow random walks: load within about ±2 %, wind error within about ±30 %.
  sys.load.noise = Math.max(-0.02, Math.min(0.02, sys.load.noise * (1 - dt / 1800) + rand(sys) * 0.0004 * Math.sqrt(dt)));
  sys.weather.windError = Math.max(-0.3, Math.min(0.3, sys.weather.windError * (1 - dt / 3600) + rand(sys) * 0.002 * Math.sqrt(dt)));
  const w = sys.weather;
  if (w.windTarget !== undefined) {
    const step = (w.windRate ?? 0.001) * dt;
    w.windEvent += Math.max(-step, Math.min(step, w.windTarget - w.windEvent));
  }

  // Generators.
  let genMW = 0;
  let ek = 0;
  let reserve = 0;
  let costRate = 0;
  const live = !sys.dead;
  for (const g of sys.gens) {
    const d = genDef(g.id);
    if (d.kind === 'wind' || d.kind === 'solar') {
      // Off line after a collapse until the dispatcher reconnects them.
      g.p = live && g.online ? (d.kind === 'wind' ? wind : solar) : 0;
      genMW += g.p;
      continue;
    }
    if (g.starting !== undefined) {
      g.starting -= dt;
      if (g.starting <= 0) {
        g.starting = undefined;
        g.online = true;
        g.ref = g.p = d.min;
        g.setpoint = Math.max(g.setpoint, d.min);
        g.primary = g.agc = 0;
        if (sys.dead) {
          // A black-start unit energises the dead grid.
          sys.dead = false;
          sys.f = 1;
          sys.tie.angle = 0;
          log(sys, `${d.label} energised the dead grid`, emit);
        } else log(sys, `${d.label} on line`, emit);
      }
    }
    if (!g.online) {
      g.p = 0;
      continue;
    }
    const top = d.kind === 'hydro' && sys.water <= 0 ? 0 : d.capacity;
    const target = Math.max(d.min, Math.min(top, g.setpoint));
    const step = (d.ramp / 60) * dt;
    g.ref += Math.max(-step, Math.min(step, target - g.ref));
    const prim = d.droop ? Math.max(-0.15 * d.capacity, Math.min(0.15 * d.capacity, (-(sys.f - 1) / d.droop) * d.capacity)) : 0;
    g.primary += ((prim - g.primary) * dt) / (d.tGov ?? 5);
    // Output sent out: mechanical power less the machine's own no-load losses.
    g.p = Math.max(0, Math.min(top, g.ref + g.agc + g.primary)) - NO_LOAD * d.capacity;
    if (d.kind === 'hydro') sys.water = Math.max(0, sys.water - (g.p * dt) / 3600);
    genMW += g.p;
    ek += d.h * d.capacity;
    reserve += Math.max(0, top - g.p);
    costRate += g.p * d.cost;
  }
  for (const u of units) {
    if (!u.online) continue;
    genMW += u.mwe;
    ek += u.inertia;
    reserve += Math.max(0, u.rated - u.mwe);
    costRate += u.mwe * u.cost;
  }

  // Load.
  const base = demand(sys);
  const served = servedFraction(sys);
  const loadMW = live ? base * served * (1 + LOAD_DAMPING * (sys.f - 1)) : 0;

  // Tie-line: flow by the angle across it, plus the neighbour's frequency response.
  const tie = sys.tie;
  if (tie.connected && live) {
    tie.flow = TIE.stiffness * tie.angle + NEIGHBOUR_DAMPING * (sys.f - 1);
    if (Math.abs(tie.flow) > tie.limit) {
      tie.overload += dt;
      if (tie.overload > 5) {
        tie.connected = false;
        tie.flow = 0;
        log(sys, `Tie-line tripped on overload: the area is an island`, emit);
      }
    } else tie.overload = 0;
  } else tie.flow = 0;
  if (tie.connected && live) costRate += tie.flow > 0 ? -tie.flow * TIE.exportPrice : -tie.flow * TIE.importPrice;

  // Swing equation (per unit, on the rotating energy on line).
  if (live) {
    const imbalance = genMW - loadMW - tie.flow;
    if (ek < 1) {
      collapse(sys, 'nothing left on line', emit);
    } else {
      sys.rocof = imbalance / (2 * ek);
      sys.f += sys.rocof * dt;
      if (tie.connected) tie.angle += 2 * Math.PI * sys.f0 * (sys.f - 1) * dt;
    }
  } else sys.rocof = 0;

  // Under-frequency load shedding, then collapse.
  if (live && !sys.dead && sys.uflsArmed) {
    const devHz = hz(sys, 1 - sys.f);
    while (sys.load.ufls < UFLS_STAGES.length && devHz > UFLS_STAGES[sys.load.ufls]!) {
      sys.load.ufls++;
      log(sys, `Under-frequency load shedding stage ${sys.load.ufls} (${(sys.f0 - UFLS_STAGES[sys.load.ufls - 1]!).toFixed(1)} Hz): ${Math.round(UFLS_BLOCK * 100)} % of load off`, emit);
    }
  }
  if (!sys.dead && sys.f < COLLAPSE_PU) collapse(sys, `frequency below ${(COLLAPSE_PU * sys.f0).toFixed(1)} Hz`, emit);
  else if (!sys.dead && sys.f > 2 - COLLAPSE_PU) collapse(sys, `frequency above ${((2 - COLLAPSE_PU) * sys.f0).toFixed(1)} Hz`, emit);

  // Area control error and AGC.
  sys.ace = tie.connected ? tie.flow - tie.scheduled + BIAS_MW_PER_HZ * hz(sys, sys.f - 1) : BIAS_MW_PER_HZ * hz(sys, sys.f - 1);
  if (sys.t >= sys.agc.next) {
    sys.agc.next = sys.t + AGC_PERIOD;
    runAgc(sys);
  }

  // Orders.
  for (const o of sys.orders) {
    if (o.status !== 'open' && o.status !== 'late') continue;
    const u = units.find((x) => x.id === o.unit);
    if (u && o.metAt === undefined && Math.abs(u.mwe - o.target) <= orderTolerance(u.rated) && (u.online || o.target === 0)) {
      o.metAt = sys.t;
      if (o.status === 'open') o.status = 'met';
    }
    if (o.status === 'open' && sys.t > o.by) {
      o.status = 'late';
      log(sys, `${UNIT_LABEL[o.unit]} did not reach ${Math.round(o.target)} MW in time`, emit);
    }
  }

  // Totals and score.
  sys.demandMW = live ? base * sys.load.connected : base;
  sys.loadMW = loadMW;
  sys.genMW = genMW;
  sys.reserve = reserve;
  sys.costRate = costRate;
  const sc = sys.score;
  const h = dt / 3600;
  const unserved = Math.max(0, base - (live ? base * served : 0));
  sc.seconds += dt;
  const dev = sys.dead ? sys.f0 : Math.abs(hz(sys, sys.f - 1));
  if (dev <= FREQ_BAND) sc.inBand += dt;
  sc.worstDev = Math.max(sc.worstDev, dev);
  if (reserve >= RESERVE_REQUIRED) sc.reserveOk += dt;
  sc.ens += unserved * h;
  sc.cost += costRate * h + unserved * h * VOLL;
  sc.refCost += meritCost(sys, base, units) * h;
}

/** What serving `load` would cost in merit order with what is available, $/h (the benchmark). */
export function meritCost(sys: GridState, load: number, units: readonly UnitLink[]): number {
  const { wind, solar } = renewables(sys);
  const sources: { mw: number; cost: number }[] = [
    { mw: wind + solar, cost: 0 },
    { mw: sys.water > 0 ? genDef('hydro').capacity : 0, cost: genDef('hydro').cost },
    ...units.map((u) => ({ mw: u.rated, cost: u.cost })),
    ...GENS.filter((d) => d.kind === 'coal' || d.kind === 'gas').map((d) => ({ mw: d.capacity, cost: d.cost })),
    { mw: TIE.limit, cost: TIE.importPrice },
  ].sort((a, b) => a.cost - b.cost);
  let left = load;
  let cost = 0;
  for (const s of sources) {
    const take = Math.min(left, s.mw);
    cost += take * s.cost;
    left -= take;
    if (left <= 0) break;
  }
  return cost + Math.max(0, left) * VOLL;
}

function runAgc(sys: GridState): void {
  const parts = sys.gens.filter((g) => g.online && g.onAgc && genDef(g.id).droop);
  if (!sys.agc.on || sys.dead || !parts.length) {
    for (const g of sys.gens) g.agc *= 0.9;
    sys.agc.integral = 0;
    return;
  }
  let lo = 0;
  let hi = 0;
  for (const g of parts) {
    const d = genDef(g.id);
    lo += d.min - g.ref;
    hi += (d.kind === 'hydro' && sys.water <= 0 ? 0 : d.capacity) - g.ref;
  }
  sys.agc.integral = Math.max(lo, Math.min(hi, sys.agc.integral - sys.ace * AGC_PERIOD * 0.02));
  const want = Math.max(lo, Math.min(hi, sys.agc.integral - 0.3 * sys.ace));
  // Each takes a share in proportion to its room in the direction needed, so a
  // machine at its limit does not hold back the others.
  const room = (g: (typeof parts)[number]) => {
    const d = genDef(g.id);
    const top = d.kind === 'hydro' && sys.water <= 0 ? 0 : d.capacity;
    return Math.max(0, want >= 0 ? top - g.ref : g.ref - d.min);
  };
  const total = parts.reduce((a, g) => a + room(g), 0);
  for (const g of parts) {
    const d = genDef(g.id);
    const share = total > 0 ? (want * room(g)) / total : 0;
    const step = (d.ramp / 60) * AGC_PERIOD;
    g.agc += Math.max(-step, Math.min(step, share - g.agc));
  }
  for (const g of sys.gens) if (!parts.includes(g)) g.agc *= 0.9;
}

function collapse(sys: GridState, why: string, emit: (text: string) => void): void {
  sys.dead = true;
  sys.f = 0;
  sys.rocof = 0;
  sys.tie.connected = false;
  sys.tie.flow = 0;
  sys.load.connected = 0;
  sys.load.ufls = sys.load.manual = 0;
  for (const g of sys.gens) {
    g.online = false;
    g.starting = undefined;
    g.p = g.agc = g.primary = 0;
  }
  log(sys, `SYSTEM COLLAPSE: ${why}. The area is black`, emit);
}

// ---------------------------------------------------------------- dispatcher commands

/** Simulated time as h:mm on the clock of the day. */
export function dayClock(sys: GridState, t = sys.t): string {
  const h = hourOf(sys, t);
  const hh = Math.floor(((h % 24) + 24) % 24);
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

const unitOf = (v: unknown): GridUnitId => (GRID_UNITS as readonly unknown[]).includes(v) ? (v as GridUnitId) : 'u1';

/**
 * Dispatcher commands, all under `sys.`:
 * - `sys.gen.set` { id, mw } / `sys.gen.start` { id } / `sys.gen.stop` { id } / `sys.gen.agc` { id, on }
 * - `sys.agc` { on } / `sys.ufls` { armed }
 * - `sys.tie.schedule` { mw } / `sys.tie.close`
 * - `sys.order` { unit, target, minutes } / `sys.order.ack` { unit } (the unit's crew)
 * - `sys.shed` / `sys.restore`   a block of load off, or back (shed blocks first, then feeders after a black-out)
 * - `sys.auto` { unit, on }      the unit's automatic crew follows orders
 * Returns false if the command is not a grid command.
 */
export function gridCommand(sys: GridState, name: string, args: unknown, units: readonly UnitLink[], emit: (text: string) => void): boolean {
  const a = (args ?? {}) as Record<string, unknown>;
  const gen = () => {
    const g = sys.gens.find((x) => x.id === a.id);
    if (!g) throw new Error(`Unknown generator: ${String(a.id)}`);
    return { g, d: genDef(g.id) };
  };
  switch (name) {
    case 'sys.gen.set': {
      const { g, d } = gen();
      if (d.kind === 'wind' || d.kind === 'solar') throw new Error(`${d.label} follows the weather`);
      g.setpoint = Math.max(d.min, Math.min(d.capacity, Number(a.mw) || 0));
      return true;
    }
    case 'sys.gen.start': {
      const { g, d } = gen();
      if (g.online || g.starting !== undefined) return true;
      if ((d.kind === 'wind' || d.kind === 'solar') && !sys.dead) {
        g.online = true;
        log(sys, `${d.label} reconnected`, emit);
        return true;
      }
      if (!Number.isFinite(d.startTime)) throw new Error(`${d.label} cannot be started in the time of a scenario`);
      if (sys.dead && !d.blackStart) throw new Error(`${d.label} needs a live grid to start; black-start the hydro first`);
      g.starting = d.startTime;
      g.setpoint = Math.max(g.setpoint, d.min);
      sys.score.cost += d.startCost;
      log(sys, `${d.label} starting (on line in ${Math.round(d.startTime / 60)} min)`, emit);
      return true;
    }
    case 'sys.gen.stop': {
      const { g, d } = gen();
      if (!g.online && g.starting === undefined) return true;
      g.online = false;
      g.starting = undefined;
      g.p = g.agc = g.primary = g.ref = 0;
      log(sys, `${d.label} taken off line`, emit);
      return true;
    }
    case 'sys.gen.agc': {
      const { g } = gen();
      g.onAgc = a.on !== false;
      return true;
    }
    case 'sys.agc':
      sys.agc.on = a.on !== false;
      log(sys, `AGC ${sys.agc.on ? 'on' : 'off'}`, emit);
      return true;
    case 'sys.ufls':
      sys.uflsArmed = a.armed !== false;
      log(sys, `Under-frequency load shedding ${sys.uflsArmed ? 'armed' : 'disarmed'}`, emit);
      return true;
    case 'sys.tie.schedule':
      sys.tie.scheduled = Math.max(-TIE.schedule, Math.min(TIE.schedule, Number(a.mw) || 0));
      log(sys, `Tie-line schedule ${sys.tie.scheduled >= 0 ? 'export' : 'import'} ${Math.abs(Math.round(sys.tie.scheduled))} MW`, emit);
      return true;
    case 'sys.tie.close': {
      if (sys.tie.connected) return true;
      if (sys.dead) throw new Error('The area is black: energise it before closing the tie');
      if (Math.abs(hz(sys, sys.f - 1)) > 0.1) throw new Error('Frequency must be within 0.1 Hz of nominal to close the tie');
      sys.tie.connected = true;
      sys.tie.angle = 0;
      sys.tie.overload = 0;
      log(sys, 'Tie-line closed: back in step with the neighbour', emit);
      return true;
    }
    case 'sys.order': {
      const unit = unitOf(a.unit);
      const u = units.find((x) => x.id === unit);
      const target = Math.max(0, Math.min(u?.rated ?? 1100, Number(a.target) || 0));
      const minutes = Math.max(1, Math.min(240, Number(a.minutes) || 15));
      for (const o of sys.orders) if (o.unit === unit && (o.status === 'open' || o.status === 'late')) o.status = 'replaced';
      const o: Order = { id: ++sys.orderSeq, unit, target, issuedAt: sys.t, by: sys.t + minutes * 60, status: 'open' };
      if (sys.autoCrew[unit]) o.ackedAt = sys.t;
      sys.orders.push(o);
      if (sys.orders.length > 60) sys.orders.splice(0, sys.orders.length - 60);
      log(sys, `Order to ${UNIT_LABEL[unit]}: ${Math.round(target)} MW by ${dayClock(sys, o.by)}`, emit);
      return true;
    }
    case 'sys.order.ack': {
      const unit = unitOf(a.unit);
      let n = 0;
      for (const o of sys.orders) {
        if (o.unit !== unit || o.ackedAt !== undefined || o.status === 'replaced') continue;
        o.ackedAt = sys.t;
        n++;
      }
      if (n) log(sys, `${UNIT_LABEL[unit]} acknowledged the order`, emit);
      return true;
    }
    case 'sys.shed':
      if (servedFraction(sys) <= 0) return true;
      sys.load.manual++;
      log(sys, `Load shed by hand: ${Math.round(UFLS_BLOCK * 100)} % off`, emit);
      return true;
    case 'sys.restore': {
      if (sys.dead) throw new Error('The area is black: energise it first');
      if (hz(sys, sys.f - 1) < -0.15) throw new Error('Frequency too low to restore load');
      if (sys.load.ufls > 0) {
        sys.load.ufls--;
        log(sys, 'Restored a block of load shed by under-frequency', emit);
      } else if (sys.load.manual > 0) {
        sys.load.manual--;
        log(sys, 'Restored a block of load shed by hand', emit);
      } else if (sys.load.connected < 1 - 1e-9) {
        // A feeder block sized to what is on line: about 6 % of the running capacity (a black start picks up load in small steps).
        const running = sys.gens.filter((g) => g.online && genDef(g.id).droop).reduce((a, g) => a + genDef(g.id).capacity, 0) + units.filter((u) => u.online).reduce((a, u) => a + u.rated, 0);
        const block = Math.max(0.005, Math.min(UFLS_BLOCK, (0.06 * running) / Math.max(1, demand(sys))));
        sys.load.connected = Math.min(1, sys.load.connected + block);
        log(sys, `Feeder block restored: ${Math.round(sys.load.connected * 100)} % of customers in service`, emit);
      }
      return true;
    }
    case 'sys.auto': {
      const unit = unitOf(a.unit);
      sys.autoCrew[unit] = a.on !== false;
      log(sys, `${UNIT_LABEL[unit]}: ${sys.autoCrew[unit] ? 'automatic crew follows orders' : 'crew on the desk'}`, emit);
      return true;
    }
    default:
      return false;
  }
}

/** The open order for a unit, if any (the latest not replaced). */
export function currentOrder(sys: GridState, unit: GridUnitId): Order | undefined {
  for (let i = sys.orders.length - 1; i >= 0; i--) {
    const o = sys.orders[i]!;
    if (o.unit === unit && o.status !== 'replaced') return o;
  }
  return undefined;
}
