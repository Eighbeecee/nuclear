/**
 * The instructor layer over a plant model (C3).
 *
 * `withInstructor(model)` returns the same plant with:
 * - instrument failures applied to the indications, after the model has
 *   written its true values (so trends and every screen show what the
 *   failed instrument shows; the plant's own protection and alarms still act
 *   on the true values);
 * - malfunctions that wait for a time, a condition or the instructor, then
 *   inject the plant's own faults or fail an instrument;
 * - the `instr.*` commands, whose messages are private (the crew's event log
 *   never shows them in an instructor-led session).
 *
 * The state lives in the plant state (`instr`), so saves, snapshots and
 * backtracking carry it.
 *
 * Commands:
 * - `instr.add` { kind, fault?, tag?, mode?, severity?, ramp?, trigger?, delay?, note? }
 *   (no trigger, or `now: true`, takes effect at once)
 * - `instr.fire` { id }      trigger an armed malfunction now
 * - `instr.remove` { id }    clear it (the fault is cleared, the instrument restored)
 * - `instr.clearAll`
 * - `instr.note` { text }    a line in the instructor's log
 */
import type { PlantModel, SimEvent, StepContext, TagDef, TagValues } from '../../engine/types';
import { evalCond } from '../procedures/evaluate';
import {
  INSTR_TAG,
  INSTRUMENT_MODES,
  newInstrState,
  type InstrState,
  type InstrumentMode,
  type Malfunction,
  type Trigger,
} from './types';

interface FaultInfo {
  id: string;
  label: string;
  oneShot?: boolean;
}

type WithInstr = { instr?: InstrState };

const LOG_KEEP = 200;

/** Wrap a plant model with the instructor layer. */
export function withInstructor<S>(model: PlantModel<S>): PlantModel<S> {
  const defs = new Map<string, TagDef>(model.tags.map((t) => [t.id, t]));
  let faultList: FaultInfo[] | undefined;
  const faults = (): FaultInfo[] => (faultList ??= ((model.extras?.() as { faults?: FaultInfo[] } | undefined)?.faults ?? []));
  const scratch: TagValues = {};
  const trueTags = (s: S): TagValues => {
    model.read(s, scratch);
    return scratch;
  };

  const ctxFor = (simTime: number, emit: (e: SimEvent) => void): InstrCtx<S> => ({
    simTime,
    emit,
    defs,
    faults,
    trueTags,
    setFault: (s, inputs, id, active) => {
      // The plant's own fault messages are the instructor's business, not the crew's.
      const quiet: StepContext = { simTime, emit: (e) => emit(e.kind === 'message' ? { ...e, private: true } : e) };
      model.command?.(s, inputs as Record<string, number | boolean>, 'fault.set', { id, active }, quiet);
    },
  });

  return {
    ...model,
    id: model.id,
    name: model.name,
    dt: model.dt,
    tags: [...model.tags, INSTR_TAG],
    inputs: model.inputs,
    initialConditions: model.initialConditions,
    init: (ic) => model.init(ic),
    initInputs: model.initInputs ? (ic) => model.initInputs!(ic) : undefined,
    step(s, inputs, dt, ctx) {
      model.step(s, inputs, dt, ctx);
      const st = (s as WithInstr).instr;
      if (!st) return;
      st.t = ctx.simTime + dt;
      stepInstructor(s, inputs as Record<string, number | boolean>, st, ctxFor(st.t, (e) => ctx.emit(e)));
    },
    read(s, out) {
      model.read(s, out);
      const st = (s as WithInstr).instr;
      const truths = st ? applyInstrumentFailures(st, out, defs) : undefined;
      out[INSTR_TAG.id] = st ? instrSummary(st, truths) : '';
    },
    command(s, inputs, name, args, ctx) {
      if (name.startsWith('instr.')) {
        const holder = s as WithInstr;
        holder.instr ??= newInstrState(ctx.simTime);
        holder.instr.t = ctx.simTime;
        instructorCommand(s, inputs, holder.instr, name, args, ctxFor(ctx.simTime, (e) => ctx.emit(e)));
        return;
      }
      if (!model.command) throw new Error('This model does not accept commands');
      return model.command(s, inputs, name, args, ctx);
    },
    extras: model.extras ? () => model.extras!() : undefined,
  };
}

interface InstrCtx<S> {
  simTime: number;
  emit(e: SimEvent): void;
  defs: ReadonlyMap<string, TagDef>;
  faults(): FaultInfo[];
  trueTags(s: S): TagValues;
  setFault(s: S, inputs: Record<string, number | boolean>, id: string, active: boolean): void;
}

function say<S>(st: InstrState, ctx: InstrCtx<S>, text: string): void {
  st.log.push({ t: ctx.simTime, text });
  if (st.log.length > LOG_KEEP) st.log.splice(0, st.log.length - LOG_KEEP);
  ctx.emit({ kind: 'message', text: `Instructor: ${text}`, private: true });
}

/** A short description of a malfunction, e.g. "Pressurizer pressure fails high". */
export function describeMalfunction(m: Pick<Malfunction, 'kind' | 'fault' | 'tag' | 'mode'>, labels: { fault?: string; tag?: string } = {}): string {
  if (m.kind === 'fault') return labels.fault ?? m.fault ?? 'Fault';
  const mode = INSTRUMENT_MODES.find((x) => x.id === m.mode)?.label.toLowerCase() ?? 'fails';
  return `${labels.tag ?? m.tag} ${mode}`;
}

function labelOf<S>(m: Malfunction, ctx: InstrCtx<S>): string {
  return describeMalfunction(m, {
    fault: ctx.faults().find((f) => f.id === m.fault)?.label,
    tag: m.tag ? ctx.defs.get(m.tag)?.label : undefined,
  });
}

function triggerText(t: Trigger): string {
  switch (t.type) {
    case 'manual':
      return 'on the instructor’s command';
    case 'time':
      return `at ${clock(t.at)}`;
    case 'cond':
      return 'when its condition holds';
  }
}

/** Simulated time as h:mm:ss. */
export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function instructorCommand<S>(s: S, inputs: Record<string, number | boolean>, st: InstrState, name: string, args: unknown, ctx: InstrCtx<S>): void {
  const a = (args ?? {}) as Record<string, unknown>;
  switch (name) {
    case 'instr.add': {
      const m = newMalfunction(st, a, ctx);
      st.mal.push(m);
      if (a.now === true || (a.trigger === undefined && a.now !== false)) {
        trigger(s, inputs, st, m, ctx);
      } else {
        say(st, ctx, `armed: ${labelOf(m, ctx)}, ${triggerText(m.trigger)}${m.delay ? ` (+${m.delay} s)` : ''}`);
      }
      return;
    }
    case 'instr.fire': {
      const m = find(st, a.id);
      if (m.status !== 'armed') throw new Error('That malfunction is not waiting for its trigger');
      trigger(s, inputs, st, m, ctx);
      return;
    }
    case 'instr.remove': {
      const m = find(st, a.id);
      remove(s, inputs, st, m, ctx);
      return;
    }
    case 'instr.clearAll': {
      for (const m of st.mal) if (m.status !== 'removed') remove(s, inputs, st, m, ctx);
      return;
    }
    case 'instr.note': {
      const text = String(a.text ?? '').trim().slice(0, 200);
      if (text) say(st, ctx, text);
      return;
    }
    default:
      throw new Error(`Unknown instructor command: ${name}`);
  }
}

function find(st: InstrState, id: unknown): Malfunction {
  const m = st.mal.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown malfunction: ${String(id)}`);
  return m;
}

function newMalfunction<S>(st: InstrState, a: Record<string, unknown>, ctx: InstrCtx<S>): Malfunction {
  const kind = a.kind === 'instrument' ? 'instrument' : 'fault';
  const trigger = parseTrigger(a.trigger);
  const delay = num(a.delay, 0, 0, 86_400);
  const note = typeof a.note === 'string' && a.note.trim() ? a.note.trim().slice(0, 200) : undefined;
  const base = { id: `m${++st.seq}`, trigger, delay: delay || undefined, note, status: 'armed' as const, armedAt: ctx.simTime };
  if (kind === 'fault') {
    const f = ctx.faults().find((x) => x.id === a.fault);
    if (!f) throw new Error(`Unknown fault: ${String(a.fault)}`);
    return { ...base, kind, fault: f.id };
  }
  const tag = String(a.tag ?? '');
  const def = ctx.defs.get(tag);
  if (!def || def.id === INSTR_TAG.id) throw new Error(`Unknown indication: ${tag}`);
  const mode = INSTRUMENT_MODES.find((x) => x.id === a.mode);
  if (!mode) throw new Error(`Unknown failure mode: ${String(a.mode)}`);
  if (st.mal.some((x) => x.kind === 'instrument' && x.tag === tag && x.status !== 'removed')) {
    throw new Error(`${def.label} already has a failure set; remove it first`);
  }
  return {
    ...base,
    kind,
    tag,
    mode: mode.id,
    severity: num(a.severity, mode.severity, -1000, 1000),
    ramp: num(a.ramp, 0, 0, 3600) || undefined,
  };
}

function num(v: unknown, dflt: number, lo: number, hi: number): number {
  const n = Number(v);
  return v === undefined || v === null || v === '' || !Number.isFinite(n) ? dflt : Math.min(hi, Math.max(lo, n));
}

function parseTrigger(t: unknown): Trigger {
  const x = (t ?? { type: 'manual' }) as Partial<Trigger> & { at?: unknown; cond?: unknown };
  if (x.type === 'time') return { type: 'time', at: num(x.at, 0, 0, 1e9) };
  if (x.type === 'cond' && x.cond && typeof x.cond === 'object') return { type: 'cond', cond: x.cond as Extract<Trigger, { type: 'cond' }>['cond'] };
  return { type: 'manual' };
}

/** The trigger has come: start the delay, or take effect now. */
function trigger<S>(s: S, inputs: Record<string, number | boolean>, st: InstrState, m: Malfunction, ctx: InstrCtx<S>): void {
  m.triggeredAt = ctx.simTime;
  if (m.delay) {
    m.status = 'pending';
    say(st, ctx, `triggered: ${labelOf(m, ctx)}, in effect in ${m.delay} s`);
    return;
  }
  activate(s, inputs, st, m, ctx);
}

function activate<S>(s: S, inputs: Record<string, number | boolean>, st: InstrState, m: Malfunction, ctx: InstrCtx<S>): void {
  m.status = 'active';
  m.activeAt = ctx.simTime;
  if (m.kind === 'fault') {
    ctx.setFault(s, inputs, m.fault!, true);
  } else {
    const v = ctx.trueTags(s)[m.tag!];
    m.value0 = typeof v === 'number' || typeof v === 'boolean' ? v : 0;
  }
  say(st, ctx, `in effect: ${labelOf(m, ctx)}`);
}

function remove<S>(s: S, inputs: Record<string, number | boolean>, st: InstrState, m: Malfunction, ctx: InstrCtx<S>): void {
  if (m.status === 'removed') return;
  const wasActive = m.status === 'active';
  m.status = 'removed';
  m.removedAt = ctx.simTime;
  const oneShot = m.kind === 'fault' && ctx.faults().find((f) => f.id === m.fault)?.oneShot;
  if (wasActive && m.kind === 'fault' && !oneShot) ctx.setFault(s, inputs, m.fault!, false);
  say(st, ctx, `${wasActive ? 'removed' : 'cancelled'}: ${labelOf(m, ctx)}`);
}

/** After each plant step: due delays, time triggers, and (once a simulated second) conditions. */
function stepInstructor<S>(s: S, inputs: Record<string, number | boolean>, st: InstrState, ctx: InstrCtx<S>): void {
  let tags: TagValues | undefined;
  const checkConds = st.t >= st.nextCheck;
  if (checkConds) st.nextCheck = Math.floor(st.t) + 1;
  for (const m of st.mal) {
    if (m.status === 'pending' && st.t >= (m.triggeredAt ?? 0) + (m.delay ?? 0)) activate(s, inputs, st, m, ctx);
    if (m.status !== 'armed') continue;
    if (m.trigger.type === 'time' && st.t >= m.trigger.at) trigger(s, inputs, st, m, ctx);
    else if (m.trigger.type === 'cond' && checkConds) {
      tags ??= ctx.trueTags(s);
      if (evalCond(m.trigger.cond, tags) === true) trigger(s, inputs, st, m, ctx);
    }
  }
}

/** Overwrite the indications of failed instruments in `out`. */
export function applyInstrumentFailures(st: InstrState, out: TagValues, defs: ReadonlyMap<string, TagDef>): Record<string, number | boolean> {
  const truths: Record<string, number | boolean> = {};
  for (const m of st.mal) {
    if (m.status !== 'active' || m.kind !== 'instrument' || !m.tag) continue;
    const v = out[m.tag];
    if (typeof v === 'number' || typeof v === 'boolean') truths[m.tag] = v;
    if (typeof v === 'boolean') {
      if (m.mode === 'high') out[m.tag] = true;
      else if (m.mode === 'low') out[m.tag] = false;
      else if (m.mode === 'asis') out[m.tag] = Boolean(m.value0);
      continue;
    }
    if (typeof v !== 'number') continue;
    out[m.tag] = failedReading(m, v, st.t, defs.get(m.tag));
  }
  return truths;
}

/** What a failed instrument reads, given the true value. */
export function failedReading(m: Malfunction, truth: number, t: number, def: TagDef | undefined): number {
  const v0 = typeof m.value0 === 'number' ? m.value0 : truth;
  const lo = def?.min ?? Math.min(0, v0);
  const hi = def?.max ?? (v0 > 0 ? v0 * 1.5 : 1);
  const span = Math.max(hi - lo, Math.abs(v0) * 0.1, 1e-9);
  const since = Math.max(0, t - (m.activeAt ?? t));
  const k = m.ramp ? Math.min(1, since / m.ramp) : 1;
  const sev = (m.severity ?? 0) / 100;
  switch (m.mode as InstrumentMode) {
    case 'high': {
      const target = v0 + sev * (hi - v0);
      return truth + (target - truth) * k;
    }
    case 'low': {
      const target = v0 - sev * (v0 - lo);
      return truth + (target - truth) * k;
    }
    case 'asis':
      return v0;
    case 'drift':
      return truth + sev * span * (since / 60);
    case 'noise':
      return truth + sev * span * k * jitter(m.id, Math.floor(t * 2));
    default:
      return truth;
  }
}

/** A repeatable pseudo-random number in [-1, 1] (the model must be deterministic). */
function jitter(id: string, n: number): number {
  let h = 2166136261 ^ n;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** The instructor state for the station, with the true readings of failed instruments. */
export function instrSummary(st: InstrState, truths: Record<string, number | boolean> = {}): string {
  return JSON.stringify({ t: st.t, mal: st.mal, log: st.log.slice(-60), truths });
}
