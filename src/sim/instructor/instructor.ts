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
 * - `instr.lesson.start` { id } / `instr.lesson.end` / `instr.lesson.task` { id, met }
 * - `instr.remote` { fn, delay? }       the field operators carry out a local action
 * - `instr.field.say` { text, request? } the field operators report to the crew
 * - `instr.practice.start` { seed, instruments? } / `instr.practice.diagnose` { guess } / `instr.practice.end`
 * - `field.request` { text }  (anyone) ask the field operators for something
 *
 * It also keeps the debrief timeline: what the instructor did, what the plant
 * reported and what each person did (through the host's `observe`).
 */
import type { InputValues, PlantModel, SimEvent, StepContext, TagDef, TagValues } from '../../engine/types';
import { evalCond } from '../procedures/evaluate';
import { gradeLesson, gradePractice } from './grade';
import {
  INSTR_TAG,
  INSTRUMENT_MODES,
  newInstrState,
  type InstrState,
  type InstructorPlant,
  type InstrumentMode,
  type Lesson,
  type Malfunction,
  type TimelineEntry,
  type TimelineKind,
  type Trigger,
} from './types';

interface FaultInfo {
  id: string;
  label: string;
  oneShot?: boolean;
}

type WithInstr = { instr?: InstrState };

const LOG_KEEP = 200;
const TIMELINE_KEEP = 3000;

type Inputs = Record<string, number | boolean>;

/** Wrap a plant model with the instructor layer. */
export function withInstructor<S>(model: PlantModel<S>, plant: InstructorPlant = {}): PlantModel<S> {
  const inputDefs = new Map(model.inputs.map((d) => [d.id, d]));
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
    plant,
    hasInput: (id) => inputDefs.has(id),
    setFault: (s, inputs, id, active, silent) => {
      // The plant's own fault messages are the instructor's business, not the crew's.
      const quiet: StepContext = { simTime, emit: (e) => (silent && e.kind === 'message' ? undefined : emit(e.kind === 'message' ? { ...e, private: true } : e)) };
      model.command?.(s, inputs, 'fault.set', { id, active }, quiet);
    },
  });

  /** A fresh plant for a lesson: the model's start and its default controls. */
  const freshPlant = (lesson: Lesson): { state: S; inputs: InputValues } => {
    const inputs: InputValues = {};
    for (const d of model.inputs) inputs[d.id] = d.default;
    return { state: model.init(lesson.ic), inputs: { ...inputs, ...(model.initInputs?.(lesson.ic) ?? {}) } as InputValues };
  };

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
      stepInstructor(s, inputs as Inputs, st, ctxFor(st.t, (e) => ctx.emit(e)));
    },
    observe(s, entry) {
      model.observe?.(s, entry);
      const st = (s as WithInstr).instr;
      if (st) record(st, entry.t, entry.kind, entry.text, entry.who);
    },
    read(s, out) {
      model.read(s, out);
      const st = (s as WithInstr).instr;
      const truths = st ? applyInstrumentFailures(st, out, defs) : undefined;
      out[INSTR_TAG.id] = st ? instrSummary(st, truths) : '';
    },
    command(s, inputs, name, args, ctx) {
      if (name === 'instr.lesson.start') {
        const lesson = plant.lessons?.find((l) => l.id === (args as { id?: string } | undefined)?.id);
        if (!lesson) throw new Error(`Unknown lesson: ${String((args as { id?: string } | undefined)?.id)}`);
        const fresh = freshPlant(lesson);
        const st = newInstrState(0);
        (fresh.state as WithInstr).instr = st;
        startLesson(st, lesson, ctxFor(0, (e) => ctx.emit(e)));
        return { restart: { state: fresh.state, inputs: fresh.inputs, initialCondition: lesson.ic } };
      }
      if (name.startsWith('instr.') || name === 'field.request') {
        const holder = s as WithInstr;
        holder.instr ??= newInstrState(ctx.simTime);
        holder.instr.t = ctx.simTime;
        instructorCommand(s, inputs, holder.instr, name, args, ctxFor(ctx.simTime, (e) => ctx.emit(e)));
        return;
      }
      if (!model.command) throw new Error('This model does not accept commands');
      return model.command(s, inputs, name, args, ctx);
    },
    extras: () => ({
      ...((model.extras?.() as object | undefined) ?? {}),
      instructor: { lessons: plant.lessons ?? [], remote: plant.remote ?? [], practiceTags: plant.practiceTags ?? [] },
    }),
  };
}

interface InstrCtx<S> {
  simTime: number;
  emit(e: SimEvent): void;
  defs: ReadonlyMap<string, TagDef>;
  faults(): FaultInfo[];
  trueTags(s: S): TagValues;
  plant: InstructorPlant;
  hasInput(id: string): boolean;
  setFault(s: S, inputs: Inputs, id: string, active: boolean, silent?: boolean): void;
}

/** A line in the instructor's log and the timeline, and a private message. */
function say<S>(st: InstrState, ctx: InstrCtx<S>, text: string, timeline = true): void {
  st.log.push({ t: ctx.simTime, text });
  if (st.log.length > LOG_KEEP) st.log.splice(0, st.log.length - LOG_KEEP);
  if (timeline) record(st, ctx.simTime, 'instructor', text);
  ctx.emit({ kind: 'message', text: `Instructor: ${text}`, private: true });
}

/** A message everyone sees (the field operators, a lesson's briefing, practice). */
function announce<S>(ctx: InstrCtx<S>, text: string): void {
  ctx.emit({ kind: 'message', text });
}

function record(st: InstrState, t: number, kind: TimelineKind, text: string, who?: string): void {
  const tl = (st.timeline ??= []);
  const e: TimelineEntry = { t, kind, text };
  if (who) e.who = who;
  tl.push(e);
  if (tl.length > TIMELINE_KEEP) tl.splice(0, tl.length - TIMELINE_KEEP);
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

export function instructorCommand<S>(s: S, inputs: Inputs, st: InstrState, name: string, args: unknown, ctx: InstrCtx<S>): void {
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
      // A hidden practice fault is the practice's, not the instructor's to clear.
      for (const m of st.mal) if (m.status !== 'removed' && !m.hidden) remove(s, inputs, st, m, ctx);
      return;
    }
    case 'instr.note': {
      const text = String(a.text ?? '').trim().slice(0, 200);
      if (text) say(st, ctx, text);
      return;
    }
    case 'instr.lesson.end':
      return endLesson(s, st, ctx);
    case 'instr.lesson.task': {
      const run = st.lesson;
      const tr = run?.tasks.find((x) => x.id === a.id);
      if (!run || run.status !== 'running' || !tr) throw new Error('No such critical task in a running lesson');
      tr.status = a.met === false ? 'missed' : 'met';
      tr.startedAt ??= ctx.simTime;
      tr.doneAt = ctx.simTime;
      const task = ctx.plant.lessons?.find((l) => l.id === run.id)?.criticalTasks.find((x) => x.id === tr.id);
      record(st, ctx.simTime, 'task', `Critical task ${tr.status} (instructor): ${task?.text ?? tr.id}`);
      say(st, ctx, `marked critical task ${tr.status}: ${task?.text ?? tr.id}`, false);
      return;
    }
    case 'field.request': {
      const text = String(a.text ?? '').trim().slice(0, 200);
      if (!text) throw new Error('Say what the field should do');
      const who = typeof a.who === 'string' ? a.who.slice(0, 40) : undefined;
      const reqs = (st.requests ??= []);
      reqs.push({ id: `r${++st.seq}`, t: ctx.simTime, who, text });
      if (reqs.length > 100) reqs.splice(0, reqs.length - 100);
      announce(ctx, `To the field${who ? ` from ${who}` : ''}: ${text}`);
      return;
    }
    case 'instr.field.say': {
      const text = String(a.text ?? '').trim().slice(0, 200);
      if (!text) return;
      announce(ctx, `Field operator: ${text}`);
      record(st, ctx.simTime, 'field', text);
      const req = st.requests?.find((r) => r.id === a.request);
      if (req) req.answered = true;
      return;
    }
    case 'instr.field.answered': {
      const req = st.requests?.find((r) => r.id === a.id);
      if (req) req.answered = a.answered !== false;
      return;
    }
    case 'instr.remote': {
      const fn = ctx.plant.remote?.find((f) => f.id === a.fn);
      if (!fn) throw new Error(`Unknown field action: ${String(a.fn)}`);
      const delay = num(a.delay, fn.delay, 0, 7200);
      const jobs = (st.jobs ??= []);
      jobs.push({ id: `j${++st.seq}`, fn: fn.id, label: fn.label, orderedAt: ctx.simTime, dueAt: ctx.simTime + delay, status: 'under way' });
      if (jobs.length > 100) jobs.splice(0, jobs.length - 100);
      announce(ctx, `Field operator: on the way — ${fn.label}`);
      record(st, ctx.simTime, 'field', `Sent: ${fn.label} (about ${Math.round(delay)} s)`);
      say(st, ctx, `field: ${fn.label}, done in ${Math.round(delay)} s`, false);
      const req = st.requests?.find((r) => r.id === a.request);
      if (req) req.answered = true;
      if (delay === 0) runJobs(s, inputs, st, ctx);
      return;
    }
    case 'instr.practice.start':
      return startPractice(s, inputs, st, a, ctx);
    case 'instr.practice.diagnose':
    case 'instr.practice.end':
      return endPractice(s, st, name === 'instr.practice.diagnose' ? String(a.guess ?? '') : undefined, ctx);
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
  const ref = typeof a.ref === 'string' ? a.ref : undefined;
  const base = { id: `m${++st.seq}`, trigger, delay: delay || undefined, note, ref, hidden: a.hidden === true || undefined, status: 'armed' as const, armedAt: ctx.simTime };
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
function trigger<S>(s: S, inputs: Inputs, st: InstrState, m: Malfunction, ctx: InstrCtx<S>): void {
  m.triggeredAt = ctx.simTime;
  if (m.delay) {
    m.status = 'pending';
    if (!m.hidden) say(st, ctx, `triggered: ${labelOf(m, ctx)}, in effect in ${m.delay} s`);
    return;
  }
  activate(s, inputs, st, m, ctx);
}

function activate<S>(s: S, inputs: Inputs, st: InstrState, m: Malfunction, ctx: InstrCtx<S>): void {
  m.status = 'active';
  m.activeAt = ctx.simTime;
  if (m.kind === 'fault') {
    ctx.setFault(s, inputs, m.fault!, true, m.hidden);
  } else {
    const v = ctx.trueTags(s)[m.tag!];
    m.value0 = typeof v === 'number' || typeof v === 'boolean' ? v : 0;
  }
  // A hidden practice fault is written to the timeline when the practice ends.
  if (!m.hidden) say(st, ctx, `in effect: ${labelOf(m, ctx)}`);
}

function remove<S>(s: S, inputs: Inputs, st: InstrState, m: Malfunction, ctx: InstrCtx<S>): void {
  if (m.status === 'removed') return;
  const wasActive = m.status === 'active';
  m.status = 'removed';
  m.removedAt = ctx.simTime;
  const oneShot = m.kind === 'fault' && ctx.faults().find((f) => f.id === m.fault)?.oneShot;
  if (wasActive && m.kind === 'fault' && !oneShot) ctx.setFault(s, inputs, m.fault!, false);
  say(st, ctx, `${wasActive ? 'removed' : 'cancelled'}: ${labelOf(m, ctx)}`);
}

/** After each plant step: due delays, time triggers, and (once a simulated second) conditions. */
function stepInstructor<S>(s: S, inputs: Inputs, st: InstrState, ctx: InstrCtx<S>): void {
  let tags: TagValues | undefined;
  const checkConds = st.t >= st.nextCheck;
  if (checkConds) st.nextCheck = Math.floor(st.t) + 1;
  if (st.jobs?.some((j) => j.status === 'under way' && st.t >= j.dueAt)) runJobs(s, inputs, st, ctx);
  for (const m of st.mal) {
    if (m.status === 'pending' && st.t >= (m.triggeredAt ?? 0) + (m.delay ?? 0)) activate(s, inputs, st, m, ctx);
    if (m.status !== 'armed') continue;
    if (m.trigger.type === 'time' && st.t >= m.trigger.at) trigger(s, inputs, st, m, ctx);
    else if (m.trigger.type === 'cond' && checkConds) {
      tags ??= ctx.trueTags(s);
      if (evalCond(m.trigger.cond, tags) === true) trigger(s, inputs, st, m, ctx);
    }
  }
  if (st.practice?.status === 'waiting' && st.mal.find((m) => m.id === st.practice!.mal)?.status === 'active') st.practice.status = 'running';
  if (!checkConds) return;
  if (st.measures) {
    tags ??= ctx.trueTags(s);
    const p1 = Number(tags['ALARM.ALERT.P1']) || 0;
    if (p1 > 0) st.measures.p1Unacked += 1;
    st.measures.p1Peak = Math.max(st.measures.p1Peak, p1);
  }
  if (st.lesson?.status === 'running') {
    tags ??= ctx.trueTags(s);
    stepTasks(st, tags, ctx);
  }
}

// ---------------------------------------------------------------- lessons

function startLesson<S>(st: InstrState, lesson: Lesson, ctx: InstrCtx<S>): void {
  st.lesson = { id: lesson.id, title: lesson.title, startedAt: 0, status: 'running', tasks: lesson.criticalTasks.map((t) => ({ id: t.id, status: 'waiting' })) };
  st.measures = { since: 0, p1Unacked: 0, p1Peak: 0 };
  announce(ctx, `Lesson: ${lesson.title}. ${lesson.briefing}`);
  say(st, ctx, `lesson started: ${lesson.title}`);
  for (const spec of lesson.malfunctions) {
    // A lesson's "now" is the first step of the run.
    const m = newMalfunction(st, { ...spec, trigger: spec.trigger ?? { type: 'time', at: 0 } } as Record<string, unknown>, ctx);
    st.mal.push(m);
  }
}

function stepTasks<S>(st: InstrState, tags: TagValues, ctx: InstrCtx<S>): void {
  const run = st.lesson!;
  const lesson = ctx.plant.lessons?.find((l) => l.id === run.id);
  if (!lesson) return;
  for (const task of lesson.criticalTasks) {
    const tr = run.tasks.find((x) => x.id === task.id);
    if (!tr) continue;
    if (tr.status === 'waiting') {
      const started = 'after' in task.start ? st.mal.some((m) => m.ref === (task.start as { after: string }).after && m.status === 'active') : evalCond(task.start, tags) === true;
      if (!started) continue;
      tr.status = 'running';
      tr.startedAt = st.t;
      record(st, st.t, 'task', `Critical task begins: ${task.text} (within ${Math.round(task.within / 60) || 1} min)`);
    }
    if (tr.status !== 'running') continue;
    let outcome: 'met' | 'missed' | undefined;
    if (task.fail && evalCond(task.fail, tags) === true) outcome = 'missed';
    else if (task.done && evalCond(task.done, tags) === true) outcome = 'met';
    else if (st.t >= tr.startedAt! + task.within) outcome = !task.done && task.fail ? 'met' : 'missed';
    if (!outcome) continue;
    tr.status = outcome;
    tr.doneAt = st.t;
    record(st, st.t, 'task', `Critical task ${outcome}: ${task.text}`);
    say(st, ctx, `critical task ${outcome}: ${task.text}`, false);
  }
}

function endLesson<S>(s: S, st: InstrState, ctx: InstrCtx<S>): void {
  const run = st.lesson;
  if (!run || run.status !== 'running') throw new Error('No lesson is running');
  const lesson = ctx.plant.lessons?.find((l) => l.id === run.id);
  if (!lesson) throw new Error(`Unknown lesson: ${run.id}`);
  // Tasks still open at the end: the plant ones are missed; unstarted ones were never needed.
  for (const tr of run.tasks) if (tr.status === 'running') tr.status = 'missed';
  run.status = 'ended';
  run.endedAt = ctx.simTime;
  const activeAt = (ref: string) => st.mal.find((m) => m.ref === ref)?.activeAt;
  run.grade = gradeLesson(lesson, run, st.measures, ctx.trueTags(s), activeAt, ctx.simTime);
  st.measures = null;
  say(st, ctx, `lesson ended: ${lesson.title}, score ${run.grade.score} %`);
}

// ---------------------------------------------------------------- the field

function runJobs<S>(s: S, inputs: Inputs, st: InstrState, ctx: InstrCtx<S>): void {
  for (const j of st.jobs ?? []) {
    if (j.status !== 'under way' || ctx.simTime + 1e-9 < j.dueAt) continue;
    j.status = 'done';
    const fn = ctx.plant.remote?.find((f) => f.id === j.fn);
    if (!fn) continue;
    if ('clearFault' in fn.action) {
      const id = fn.action.clearFault;
      const mal = st.mal.find((m) => m.kind === 'fault' && m.fault === id && m.status === 'active');
      if (mal) remove(s, inputs, st, mal, ctx);
      else ctx.setFault(s, inputs, id, false);
    } else if (ctx.hasInput(fn.action.input)) {
      inputs[fn.action.input] = fn.action.value;
    }
    announce(ctx, `Field operator: ${fn.done}`);
    record(st, ctx.simTime, 'field', fn.done);
  }
}

// ---------------------------------------------------------------- solo practice

/** A small seeded random generator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The answers practice can choose from: faults (not one-shot) and the plant's practice indications. */
export function practiceChoices(faults: readonly { id: string; label: string; oneShot?: boolean }[], tags: readonly string[]): string[] {
  return [...faults.filter((f) => !f.oneShot).map((f) => f.id), ...tags.map((t) => `tag:${t}`)];
}

function startPractice<S>(s: S, inputs: Inputs, st: InstrState, a: Record<string, unknown>, ctx: InstrCtx<S>): void {
  if (st.practice && st.practice.status !== 'ended') throw new Error('A practice is already running');
  const rand = rng(Number(a.seed) || 1);
  const choices = practiceChoices(ctx.faults(), a.instruments === false ? [] : (ctx.plant.practiceTags ?? []).filter((t) => ctx.defs.has(t)));
  if (!choices.length) throw new Error('This plant has nothing to practise on');
  const answer = choices[Math.floor(rand() * choices.length)]!;
  const lo = num(a.from, 60, 0, 3600);
  const hi = Math.max(lo, num(a.to, 600, 0, 7200));
  const at = ctx.simTime + lo + rand() * (hi - lo);
  const spec: Record<string, unknown> = answer.startsWith('tag:')
    ? { kind: 'instrument', tag: answer.slice(4), mode: (['high', 'low', 'drift'] as const)[Math.floor(rand() * 3)], severity: 60, ramp: 60 }
    : { kind: 'fault', fault: answer };
  if (spec.mode === 'drift') spec.severity = rand() < 0.5 ? -6 : 6;
  const m = newMalfunction(st, { ...spec, trigger: { type: 'time', at }, hidden: true }, ctx);
  st.mal.push(m);
  st.practice = { status: 'waiting', startedAt: ctx.simTime, mal: m.id, answer };
  st.measures = { since: ctx.simTime, p1Unacked: 0, p1Peak: 0 };
  announce(ctx, `Practice: something will go wrong in the next ${Math.round(hi / 60)} minutes. Find it, then say what it is.`);
  record(st, ctx.simTime, 'instructor', 'Practice started');
  void s;
  void inputs;
}

function choiceLabel<S>(key: string | undefined, ctx: InstrCtx<S>): string {
  if (!key) return '';
  if (key.startsWith('tag:')) return `${ctx.defs.get(key.slice(4))?.label ?? key.slice(4)} instrument failure`;
  return ctx.faults().find((f) => f.id === key)?.label ?? key;
}

function endPractice<S>(s: S, st: InstrState, guess: string | undefined, ctx: InstrCtx<S>): void {
  const p = st.practice;
  if (!p || p.status === 'ended') throw new Error('No practice is running');
  const m = st.mal.find((x) => x.id === p.mal);
  if (guess) {
    p.guess = guess;
    p.guessedAt = ctx.simTime;
    // An instrument is named by its tag, whatever the failure mode; a fault by its id.
    p.correct = m?.status === 'active' && guess === p.answer;
  }
  p.status = 'ended';
  p.endedAt = ctx.simTime;
  if (m) {
    m.hidden = undefined;
    // A fault that never came is called off.
    if (m.status === 'armed' || m.status === 'pending') {
      m.status = 'removed';
      m.removedAt = ctx.simTime;
    }
  }
  const procs = p.answer && !p.answer.startsWith('tag:') ? ctx.plant.faultProcedures?.[p.answer] : undefined;
  p.grade = gradePractice(
    { correct: p.correct, guessedAt: p.guessedAt, answerLabel: choiceLabel(p.answer, ctx), guessLabel: guess ? choiceLabel(guess, ctx) : undefined },
    m?.activeAt,
    procs,
    st.measures,
    ctx.trueTags(s),
  );
  st.measures = null;
  announce(ctx, `Practice over: it was ${choiceLabel(p.answer, ctx)}${guess ? ` (${p.correct ? 'right' : 'wrong'})` : ''}. Score ${p.grade.score} %.`);
  if (m?.activeAt !== undefined) record(st, m.activeAt, 'instructor', `Practice fault took effect: ${choiceLabel(p.answer, ctx)}`);
  record(st, ctx.simTime, 'instructor', `Practice ended: ${choiceLabel(p.answer, ctx)}, score ${p.grade.score} %`);
  st.timeline?.sort((x, y) => x.t - y.t);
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
  const hidden = new Set(st.mal.filter((m) => m.hidden).map((m) => m.tag));
  const shownTruths: Record<string, number | boolean> = {};
  for (const [k, v] of Object.entries(truths)) if (!hidden.has(k)) shownTruths[k] = v;
  const p = st.practice;
  // Until a practice ends, its answer stays out of the summary (the player's own station reads it).
  const practice = p && p.status !== 'ended' ? { status: p.status, startedAt: p.startedAt } : p;
  return JSON.stringify({
    t: st.t,
    mal: st.mal.filter((m) => !m.hidden),
    log: st.log.slice(-60),
    truths: shownTruths,
    lesson: st.lesson ?? null,
    practice: practice ?? null,
    timeline: (st.timeline ?? []).slice(-150),
    timelineLength: st.timeline?.length ?? 0,
    requests: (st.requests ?? []).slice(-30),
    jobs: (st.jobs ?? []).slice(-30),
  });
}
