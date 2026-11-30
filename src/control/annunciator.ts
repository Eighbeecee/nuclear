/**
 * Alarm annunciator, with alarm-flood handling (C1).
 *
 * Each window is in one of six states:
 *   0 NORMAL      condition clear, acknowledged
 *   1 ALERT       condition present, not yet acknowledged (flashing)
 *   2 ACKED       condition present, acknowledged (steady)
 *   3 CLEARED     condition cleared before acknowledgement (ringback)
 *   4 EXPECTED    condition present but explained by the plant's mode (dimmed, silent)
 *   5 SHELVED     put aside by the operator for a set time (hatched, silent)
 * ACK moves 1 → 2 and 3 → 0.
 *
 * On top of the windows:
 * - Priorities 1–3 (1 most urgent), for colour, sound and filtering.
 * - First-out groups: when a group's trigger comes in (a reactor trip, say),
 *   the member that came in first in the minute before it is marked, until
 *   the trigger window returns to normal.
 * - Consequential alarms: an alarm that comes in while a cause it is listed
 *   under is in (a turbine trip after a reactor trip) is filed under that
 *   cause, so a trip reads "Reactor trip + 12 consequential".
 * - Expected alarms: the plant says which present alarms its mode explains
 *   (a pump stopped by the operator at cold shutdown). They stay dimmed until
 *   the mode no longer explains them, then alert as usual.
 * - Shelving: an operator puts a nuisance alarm aside for a set time.
 * - A recent-event list (in, out, acknowledged, shelved) and flood statistics.
 */
import type { SimEvent, TagDef, TagValues } from '../engine/types';

export const ALM_NORMAL = 0;
export const ALM_ALERT = 1;
export const ALM_ACKED = 2;
export const ALM_CLEARED = 3;
export const ALM_EXPECTED = 4;
export const ALM_SHELVED = 5;

export type AlarmPriority = 1 | 2 | 3;

export interface AlarmDef {
  id: string;
  label: string;
  group: string;
  /** Important alarms also post a message to the event log. */
  log?: boolean;
  /** 1 urgent (act now), 2 high (act soon), 3 low (awareness). Default 2. */
  priority?: AlarmPriority;
}

export interface FirstOutGroup {
  id: string;
  label: string;
  /** The window whose arrival starts the group (e.g. the reactor trip). */
  trigger: string;
  /** Windows that can be first out, in order of preference when they come in together. */
  members: readonly string[];
  /** Members that count only if they came in strictly before the trigger (not in the same instant). */
  strictlyBefore?: readonly string[];
}

export interface AlarmConfig {
  defs: readonly AlarmDef[];
  firstOut?: readonly FirstOutGroup[];
  /** Cause window → windows that are expected consequences of it. */
  consequences?: Readonly<Record<string, readonly string[]>>;
}

export type AlarmEventKind = 'in' | 'out' | 'ack' | 'shelve' | 'unshelve';

export interface AlarmEvent {
  /** Increases by one per event, so a reader can tell new ones from those it has. */
  seq: number;
  /** Simulation time, s. */
  t: number;
  id: string;
  kind: AlarmEventKind;
}

export interface AnnunciatorState {
  windows: Record<string, number>;
  prevAck: boolean;
  // C1 additions: optional, so saves from before C1 load (ensureAnnunciator fills them).
  /** Simulation time each window last came in. */
  since?: Record<string, number>;
  /** First-out group id → the window marked first out. */
  firstOut?: Record<string, string>;
  /** Consequential window → its cause. */
  csq?: Record<string, string>;
  /** Shelved window → simulation time the shelving ends. */
  shelved?: Record<string, number>;
  events?: AlarmEvent[];
  seq?: number;
  /** Times of recent arrivals: the last 10 s (flood) and the last hour (rate). */
  recent?: number[];
  hour?: number[];
  stats?: { ins: number; peakFlood: number; since: number };
  /** Simulation time of the last step. */
  t?: number;
}

/** Recent events kept in the state (and in saves). */
const EVENT_KEEP = 200;
/** Events sent with each frame (the UI keeps its own longer list). */
const EVENT_TAG_COUNT = 40;
/** A flood: more than this many arrivals within FLOOD_WINDOW seconds. */
export const FLOOD_COUNT = 10;
export const FLOOD_WINDOW = 10;
/** How long before its trigger a window can still be first out, s (slow leaks take minutes to trip). */
const FIRST_OUT_LOOKBACK = 1800;
/** How long after its cause an arrival still counts as consequential, s. */
const CONSEQUENCE_WINDOW = 600;

type Full = Required<AnnunciatorState>;

export function initAnnunciator(defs: readonly AlarmDef[], active: Record<string, boolean>, t = 0): AnnunciatorState {
  const windows: Record<string, number> = {};
  const since: Record<string, number> = {};
  for (const d of defs) {
    windows[d.id] = active[d.id] ? ALM_ACKED : ALM_NORMAL;
    if (active[d.id]) since[d.id] = t;
  }
  return ensureAnnunciator({ windows, prevAck: false, since }, t);
}

/** Fill the C1 fields of a state saved before C1. */
export function ensureAnnunciator(s: AnnunciatorState, t = 0): Full {
  s.since ??= {};
  s.firstOut ??= {};
  s.csq ??= {};
  s.shelved ??= {};
  s.events ??= [];
  s.seq ??= 0;
  s.recent ??= [];
  s.hour ??= [];
  s.stats ??= { ins: 0, peakFlood: 0, since: t };
  s.t ??= t;
  return s as Full;
}

function record(s: Full, t: number, id: string, kind: AlarmEventKind): void {
  s.events.push({ seq: ++s.seq, t, id, kind });
  if (s.events.length > EVENT_KEEP) s.events.splice(0, s.events.length - EVENT_KEEP);
}

export interface StepAnnunciatorOptions {
  /** Simulation time, s. */
  t: number;
  /** Present windows the plant's mode explains. */
  expected?: Record<string, boolean>;
}

export function stepAnnunciator(
  state: AnnunciatorState,
  cfg: AlarmConfig | readonly AlarmDef[],
  active: Record<string, boolean>,
  ack: boolean,
  emit: (e: SimEvent) => void,
  opts: StepAnnunciatorOptions = { t: 0 },
): void {
  const c: AlarmConfig = Array.isArray(cfg) ? { defs: cfg as readonly AlarmDef[] } : (cfg as AlarmConfig);
  const { t } = opts;
  const s = ensureAnnunciator(state, t);
  s.t = t;
  const ackEdge = ack && !s.prevAck;
  s.prevAck = ack;
  const arrivals: string[] = [];

  for (const d of c.defs) {
    const on = Boolean(active[d.id]);
    let w = s.windows[d.id] ?? ALM_NORMAL;
    const was = w;
    // Shelving ends.
    const until = s.shelved[d.id];
    if (until !== undefined && t >= until) {
      delete s.shelved[d.id];
      record(s, t, d.id, 'unshelve');
      w = ALM_NORMAL;
    }
    if (s.shelved[d.id] !== undefined) w = ALM_SHELVED;
    else if (on && opts.expected?.[d.id]) w = ALM_EXPECTED;
    else if (on && (w === ALM_NORMAL || w === ALM_CLEARED || w === ALM_EXPECTED || w === ALM_SHELVED)) {
      w = ALM_ALERT;
      arrivals.push(d.id);
      if (d.log) emit({ kind: 'message', text: `ALARM: ${d.label}` });
    } else if (!on && (w === ALM_ACKED || w === ALM_EXPECTED || w === ALM_SHELVED)) w = ALM_NORMAL;
    else if (!on && w === ALM_ALERT) w = ALM_CLEARED;
    if (ackEdge) {
      if (w === ALM_ALERT) {
        w = ALM_ACKED;
        record(s, t, d.id, 'ack');
      } else if (w === ALM_CLEARED) w = ALM_NORMAL;
    }
    // Leaving: the condition is gone (the window may still ring back).
    // (Expected windows come and go silently: no arrival, so no departure either.)
    const wasIn = was === ALM_ALERT || was === ALM_ACKED;
    if (wasIn && !on) {
      record(s, t, d.id, 'out');
      delete s.csq[d.id];
    }
    if (w === ALM_NORMAL) delete s.csq[d.id];
    s.windows[d.id] = w;
  }

  // Arrivals: times, flood statistics, consequences.
  for (const id of arrivals) {
    s.since[id] = t;
    s.stats.ins++;
    s.recent.push(t);
    s.hour.push(t);
    record(s, t, id, 'in');
  }
  while (s.recent.length && s.recent[0]! < t - FLOOD_WINDOW) s.recent.shift();
  while (s.hour.length && s.hour[0]! < t - 3600) s.hour.shift();
  s.stats.peakFlood = Math.max(s.stats.peakFlood, s.recent.length);
  // First out.
  for (const g of c.firstOut ?? []) {
    const tw = s.windows[g.trigger] ?? ALM_NORMAL;
    if (tw === ALM_NORMAL) {
      delete s.firstOut[g.id];
      continue;
    }
    if (s.firstOut[g.id] || !active[g.trigger]) continue;
    const tTrig = s.since[g.trigger] ?? t;
    let best: string | undefined;
    let bestT = Infinity;
    for (const m of g.members) {
      const since = s.since[m];
      if (since === undefined || since < tTrig - FIRST_OUT_LOOKBACK || since > tTrig) continue;
      if (since === tTrig && g.strictlyBefore?.includes(m)) continue;
      const st = s.windows[m] ?? ALM_NORMAL;
      if (st === ALM_NORMAL || st === ALM_SHELVED || st === ALM_EXPECTED) continue;
      if (since < bestT) {
        best = m;
        bestT = since;
      }
    }
    s.firstOut[g.id] = best ?? g.trigger;
  }
  if (c.consequences) {
    for (const id of arrivals) {
      for (const [cause, list] of Object.entries(c.consequences)) {
        if (cause === id || !list.includes(id) || !active[cause]) continue;
        // A cause that is itself a consequence does not collect its own; and the window that
        // set a trigger off (its first out) is its cause, not its consequence.
        if (s.csq[cause]) continue;
        if (c.firstOut?.some((g) => g.trigger === cause && s.firstOut[g.id] === id)) continue;
        const since = s.since[cause];
        if (since !== undefined && t - since <= CONSEQUENCE_WINDOW) {
          s.csq[id] = cause;
          break;
        }
      }
    }
  }
}

/** Put a window aside for `seconds`. */
export function shelveAlarm(state: AnnunciatorState, id: string, t: number, seconds: number): void {
  const s = ensureAnnunciator(state, t);
  if (!(id in s.windows)) throw new Error(`Unknown alarm: ${id}`);
  s.shelved[id] = t + Math.max(60, Math.min(8 * 3600, seconds));
  s.windows[id] = ALM_SHELVED;
  delete s.csq[id];
  record(s, t, id, 'shelve');
}

/** Bring a shelved window back now (it alerts at once if its condition is present). */
export function unshelveAlarm(state: AnnunciatorState, id: string, t: number): void {
  const s = ensureAnnunciator(state, t);
  if (s.shelved[id] === undefined) return;
  s.shelved[id] = t;
}

export const unacknowledgedCount = (s: AnnunciatorState) =>
  Object.values(s.windows).filter((w) => w === ALM_ALERT || w === ALM_CLEARED).length;

/** Alarm arrivals per 10 minutes over the last hour (or since the start, if sooner). */
export function alarmRate(state: AnnunciatorState, t: number): number {
  const s = ensureAnnunciator(state, t);
  const span = Math.min(3600, Math.max(60, t - s.stats.since));
  return (s.hour.length * 600) / span;
}

// ---------------------------------------------------------------- tags

/** Tags every plant publishes for its annunciator. */
export function annunciatorTagDefs(defs: readonly AlarmDef[]): TagDef[] {
  return [
    { id: 'ALARM.UNACKED', label: 'Unacknowledged alarms', group: 'Alarms', precision: 0 },
    { id: 'ALARM.LIST', label: 'Alarms present', group: 'Alarms' },
    { id: 'ALARM.ALERT.P1', label: 'Priority 1 alarms flashing', group: 'Alarms', precision: 0 },
    { id: 'ALARM.ALERT.P2', label: 'Priority 2 alarms flashing', group: 'Alarms', precision: 0 },
    { id: 'ALARM.ALERT.P3', label: 'Priority 3 alarms flashing', group: 'Alarms', precision: 0 },
    { id: 'ALARM.FLOOD', label: 'Alarm flood', group: 'Alarms' },
    { id: 'ALARM.RATE', label: 'Alarm rate (per 10 min, last hour)', group: 'Alarms', unit: '/10 min', precision: 1, min: 0, max: 20 },
    { id: 'ALARM.FLOOD.PEAK', label: 'Largest flood (alarms in 10 s)', group: 'Alarms', precision: 0 },
    { id: 'ALARM.FIRSTOUT', label: 'First-out alarms (JSON)', group: 'Alarms' },
    { id: 'ALARM.CSQ', label: 'Consequential alarms (JSON)', group: 'Alarms' },
    { id: 'ALARM.SHELVED', label: 'Shelved alarms (JSON)', group: 'Alarms' },
    { id: 'ALARM.EVENTS', label: 'Recent alarm events (JSON)', group: 'Alarms' },
    ...defs.map((a) => ({ id: `ALM.${a.id}`, label: a.label, group: `Annunciator: ${a.group}`, precision: 0, min: 0, max: 5 })),
  ];
}

/** Write the annunciator's tags. */
export function readAnnunciator(state: AnnunciatorState, defs: readonly AlarmDef[], active: Record<string, boolean>, out: TagValues, time?: number): void {
  const s = ensureAnnunciator(state, time ?? 0);
  const t = time ?? s.t;
  const alerts = [0, 0, 0, 0];
  for (const d of defs) {
    const w = s.windows[d.id] ?? 0;
    out[`ALM.${d.id}`] = w;
    if (w === ALM_ALERT) alerts[d.priority ?? 2]!++;
  }
  out['ALARM.UNACKED'] = unacknowledgedCount(s);
  const present = defs.filter((d) => active[d.id] && s.windows[d.id] !== ALM_SHELVED).map((d) => d.label);
  out['ALARM.LIST'] = present.length ? present.join('; ') : '—';
  out['ALARM.ALERT.P1'] = alerts[1]!;
  out['ALARM.ALERT.P2'] = alerts[2]!;
  out['ALARM.ALERT.P3'] = alerts[3]!;
  out['ALARM.FLOOD'] = s.recent.length > FLOOD_COUNT;
  out['ALARM.RATE'] = alarmRate(s, t);
  out['ALARM.FLOOD.PEAK'] = s.stats.peakFlood;
  out['ALARM.FIRSTOUT'] = JSON.stringify(s.firstOut);
  out['ALARM.CSQ'] = JSON.stringify(s.csq);
  out['ALARM.SHELVED'] = JSON.stringify(Object.fromEntries(Object.entries(s.shelved).map(([id, until]) => [id, Math.max(0, until - t)])));
  out['ALARM.EVENTS'] = JSON.stringify(s.events.slice(-EVENT_TAG_COUNT));
}

/** Static alarm metadata for the UI (model extras). */
export function alarmExtras(cfg: AlarmConfig): Record<string, unknown> {
  return {
    alarms: cfg.defs.map((d) => ({ id: d.id, label: d.label, group: d.group, priority: d.priority ?? 2 })),
    firstOutGroups: (cfg.firstOut ?? []).map(({ id, label, trigger }) => ({ id, label, trigger })),
  };
}

/**
 * The annunciator's commands: `alarm.shelve` {id, minutes} and
 * `alarm.unshelve` {id}. Returns false for any other command.
 */
export function alarmCommand(state: AnnunciatorState, defs: readonly AlarmDef[], name: string, args: unknown, t: number, emit: (e: SimEvent) => void): boolean {
  const a = (args ?? {}) as { id?: string; minutes?: number };
  const label = defs.find((d) => d.id === a.id)?.label ?? String(a.id);
  if (name === 'alarm.shelve') {
    const minutes = Number(a.minutes ?? 30);
    shelveAlarm(state, String(a.id), t, minutes * 60);
    emit({ kind: 'message', text: `Alarm shelved for ${minutes} min: ${label}` });
    return true;
  }
  if (name === 'alarm.unshelve') {
    unshelveAlarm(state, String(a.id), t);
    emit({ kind: 'message', text: `Alarm unshelved: ${label}` });
    return true;
  }
  return false;
}
