/**
 * Grid scenarios and scoring (C4). A scenario sets the time of day, the
 * nominal frequency, how each unit starts, and a list of events. The
 * dispatcher is scored on frequency, reserve, energy not served and cost;
 * the units on the orders they were given.
 */
import type { InitialCondition } from '../../engine/types';
import { FREQ_BAND, RESERVE_REQUIRED } from './fleet';
import { log, type GridOptions } from './grid';
import { GRID_UNITS, UNIT_LABEL, type GridResult, type GridState, type GridUnitId } from './types';

export type GridEvent =
  | { at: number; kind: 'unitFault'; unit: GridUnitId; fault: string }
  | { at: number; kind: 'windCollapse'; to: number; over: number }
  | { at: number; kind: 'tieTrip' }
  | { at: number; kind: 'loadStep'; mw: number }
  | { at: number; kind: 'genTrip'; id: string }
  | { at: number; kind: 'say'; text: string };

export interface GridScenarioDef {
  id: string;
  title: string;
  summary: string;
  /** What the dispatcher should achieve, for the briefing. */
  goals: string[];
  minutes: number;
  /** Unit 3 starts like Unit 1 unless given. */
  ic: { u1: InitialCondition; u2: InitialCondition; u3?: InitialCondition };
  grid: GridOptions;
  /** Adjust the grid after it is built (and balanced). */
  setup?(sys: GridState): void;
  events: GridEvent[];
  /** Scored on customers restored instead of energy not served (black start). */
  restoration?: boolean;
}

export const GRID_SCENARIOS: GridScenarioDef[] = [
  {
    id: 'morning-ramp',
    title: 'Morning ramp',
    summary: 'From 05:30 the load climbs by about 1300 MW in three hours. The units start at half power.',
    goals: ['Bring the units up with orders, and start gas in time for the peak', 'Keep frequency within ±0.2 Hz and the reserve above 600 MW'],
    minutes: 150,
    ic: { u1: 'power-50', u2: 'power-50' },
    grid: { f0: 50, startHour: 5.5, seed: 11 },
    events: [{ at: 5, kind: 'say', text: 'Weekday morning: the load forecast rises from 05:30 to the 09:00 plateau' }],
  },
  {
    id: 'unit-trip-peak',
    title: 'Unit trip at the evening peak',
    summary: 'At 17:50, near the evening peak, Unit 1 trips. About 1000 MW is lost at once.',
    goals: ['Ride through the frequency dip without shedding load', 'Restore the tie-line to its schedule and the reserve within 15 minutes'],
    minutes: 45,
    ic: { u1: 'power-100', u2: 'power-100' },
    grid: { f0: 60, startHour: 17.75, seed: 21 },
    events: [{ at: 300, kind: 'unitFault', unit: 'u1', fault: 'TURBINE_TRIP' }],
  },
  {
    id: 'wind-collapse',
    title: 'Wind collapse',
    summary: 'A windy night with low load. From 02:10 the wind drops to a tenth of the forecast over 15 minutes.',
    goals: ['Replace about 500 MW of wind before the frequency suffers', 'Do it as cheaply as you can'],
    minutes: 60,
    ic: { u1: 'power-100', u2: 'power-100' },
    grid: { f0: 50, startHour: 2, seed: 31 },
    setup: (sys) => {
      sys.weather.windError = 0.25;
    },
    events: [{ at: 600, kind: 'windCollapse', to: 0.1, over: 900 }],
  },
  {
    id: 'island',
    title: 'Islanded area',
    summary: 'Midday, importing 500 MW over the tie-line, which trips at 12:03. The area must balance on its own.',
    goals: ['Keep the island alive: under-frequency load shedding may act', 'Restore the shed load, then resynchronise the tie-line within 0.1 Hz'],
    minutes: 40,
    ic: { u1: 'power-100', u2: 'power-100' },
    grid: { f0: 50, startHour: 12, seed: 41, tieSchedule: -500 },
    events: [{ at: 180, kind: 'tieTrip' }],
  },
  {
    id: 'black-start',
    title: 'Black start from hydro',
    summary: 'The area is black at 07:00: every generator is off and all three units have tripped. The hydro station can start without the grid.',
    goals: ['Start the hydro, then pick up load in small blocks', 'Start the gas turbines once the grid is live', 'Have half the customers back within 90 minutes'],
    minutes: 90,
    ic: { u1: 'hot-standby', u2: 'hot-standby' },
    grid: { f0: 50, startHour: 7, seed: 51, dead: true },
    events: [{ at: 2, kind: 'say', text: 'The area is black. Start with the hydro station (black-start capable)' }],
    restoration: true,
  },
];

/** Grid-side scenario events now due; the unit faults are returned for the caller to inject. */
export function scenarioEvents(sys: GridState, emit: (text: string) => void): { unit: GridUnitId; fault: string }[] {
  const run = sys.scenario;
  if (!run || run.status !== 'running') return [];
  const def = GRID_SCENARIOS.find((d) => d.id === run.id);
  if (!def) return [];
  const out: { unit: GridUnitId; fault: string }[] = [];
  while (run.next < def.events.length && sys.t >= def.events[run.next]!.at) {
    const e = def.events[run.next++]!;
    switch (e.kind) {
      case 'unitFault':
        out.push({ unit: e.unit, fault: e.fault });
        break;
      case 'windCollapse':
        sys.weather.windTarget = e.to;
        sys.weather.windRate = Math.abs(sys.weather.windEvent - e.to) / e.over;
        break;
      case 'tieTrip':
        if (sys.tie.connected) {
          sys.tie.connected = false;
          sys.tie.flow = 0;
          log(sys, 'Tie-line tripped by its protection: the area is an island', emit);
        }
        break;
      case 'loadStep':
        sys.load.step += e.mw;
        break;
      case 'genTrip': {
        const g = sys.gens.find((x) => x.id === e.id);
        if (g?.online) {
          g.online = false;
          g.p = g.agc = g.primary = g.ref = 0;
          log(sys, `${e.id} tripped`, emit);
        }
        break;
      }
      case 'say':
        log(sys, e.text, emit);
        break;
    }
  }
  if (sys.t >= run.startedAt + run.duration) endScenario(sys, emit);
  return out;
}

export function endScenario(sys: GridState, emit: (text: string) => void): void {
  const run = sys.scenario;
  if (!run || run.status !== 'running') return;
  run.status = 'ended';
  run.result = gridResult(sys, GRID_SCENARIOS.find((d) => d.id === run.id)?.restoration);
  log(sys, `Scenario over: ${run.title}, score ${run.result.score} %`, emit);
}

const pct = (a: number, b: number) => (b > 0 ? a / b : 1);
const lin = (x: number, good: number, bad: number) => Math.max(0, Math.min(1, (bad - x) / (bad - good)));

/** The dispatcher's score, and how each unit followed its orders. */
export function gridResult(sys: GridState, restoration = false): GridResult {
  const sc = sys.score;
  const lines: GridResult['lines'] = [];
  const inBand = pct(sc.inBand, sc.seconds);
  lines.push({ label: 'Frequency', detail: `within ±${FREQ_BAND} Hz for ${Math.round(inBand * 100)} % of the time; worst ${sc.worstDev.toFixed(2)} Hz off`, points: Math.round(40 * inBand), max: 40 });
  const res = pct(sc.reserveOk, sc.seconds);
  lines.push({ label: 'Reserve', detail: `at least ${RESERVE_REQUIRED} MW spinning for ${Math.round(res * 100)} % of the time`, points: Math.round(20 * res), max: 20 });
  if (restoration) {
    const served = Math.max(0, sys.load.connected - (sys.load.ufls + sys.load.manual) * 0.1);
    lines.push({ label: 'Customers restored', detail: `${Math.round(served * 100)} % in service at the end (goal 50 %)`, points: Math.round(20 * Math.min(1, served / 0.5)), max: 20 });
  } else {
    lines.push({ label: 'Energy not served', detail: sc.ens < 0.05 ? 'none' : `${sc.ens.toFixed(1)} MWh`, points: Math.round(20 * lin(sc.ens, 0, 100)), max: 20 });
    const ratio = sc.refCost > 0 ? sc.cost / sc.refCost : 1;
    lines.push({ label: 'Cost', detail: `${Math.round(ratio * 100)} % of the merit-order cost`, points: Math.round(20 * lin(ratio, 1.05, 1.5)), max: 20 });
  }
  const units = GRID_UNITS.map((unit) => {
    const os = sys.orders.filter((o) => o.unit === unit && o.status !== 'replaced');
    return {
      unit,
      orders: os.length,
      acked: os.filter((o) => o.ackedAt !== undefined && o.ackedAt - o.issuedAt <= 60).length,
      met: os.filter((o) => o.metAt !== undefined && o.metAt <= o.by).length,
    };
  });
  const total = units.reduce((a, u) => a + u.orders, 0);
  if (total) {
    const got = units.reduce((a, u) => a + u.acked + u.met, 0);
    lines.push({ label: 'Unit orders', detail: units.filter((u) => u.orders).map((u) => `${UNIT_LABEL[u.unit]}: ${u.met}/${u.orders} met, ${u.acked}/${u.orders} acknowledged within a minute`).join('; '), points: Math.round((10 * got) / (2 * total)), max: 10 });
  }
  const max = lines.reduce((a, l) => a + l.max, 0);
  const got = lines.reduce((a, l) => a + l.points, 0);
  return { score: Math.round((100 * got) / max), lines, units };
}
