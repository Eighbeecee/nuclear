/**
 * Instructor mode (C3): malfunctions the instructor sets up, and the
 * instructor's view of them. Plant-agnostic: `withInstructor` wraps any plant
 * model, so both units get the same instructor station.
 *
 * A malfunction is either one of the plant's own faults, or an instrument
 * failure: an indication that lies while the plant itself is fine. It waits
 * for its trigger (a time, a condition on the plant, or the instructor's
 * button), then becomes active after an optional delay. Removing it clears
 * the fault or restores the instrument.
 */
import type { InitialCondition } from '../../engine/types';
import type { Cond } from '../procedures/types';

/**
 * How a failed instrument reads:
 * - high / low: towards the top or bottom of its range (severity is how far, %).
 * - asis:       frozen at the reading it had when it failed.
 * - drift:      creeping away from the true value (severity: % of range per minute; negative drifts down).
 * - noise:      jumping about the true value (severity: % of range).
 */
export type InstrumentMode = 'high' | 'low' | 'asis' | 'drift' | 'noise';

export const INSTRUMENT_MODES: { id: InstrumentMode; label: string; severity: number; unit: string }[] = [
  { id: 'high', label: 'Fails high', severity: 100, unit: '% of the way to the top of range' },
  { id: 'low', label: 'Fails low', severity: 100, unit: '% of the way to the bottom of range' },
  { id: 'asis', label: 'Fails as is', severity: 0, unit: '' },
  { id: 'drift', label: 'Drifts', severity: 2, unit: '% of range per minute' },
  { id: 'noise', label: 'Noisy', severity: 3, unit: '% of range' },
];

export type Trigger =
  | { type: 'manual' }
  /** At this simulated time, seconds. */
  | { type: 'time'; at: number }
  /** As soon as this holds (checked once a simulated second). */
  | { type: 'cond'; cond: Cond };

export type MalfunctionStatus = 'armed' | 'pending' | 'active' | 'removed';

export interface Malfunction {
  id: string;
  kind: 'fault' | 'instrument';
  /** The plant's fault id (kind 'fault'). */
  fault?: string;
  /** The indication that fails (kind 'instrument'). */
  tag?: string;
  mode?: InstrumentMode;
  severity?: number;
  /** Seconds for an instrument failure to reach full effect. */
  ramp?: number;
  trigger: Trigger;
  /** Seconds from the trigger to the malfunction taking effect. */
  delay?: number;
  /** Instructor's note, e.g. what the crew should notice. */
  note?: string;
  status: MalfunctionStatus;
  armedAt: number;
  triggeredAt?: number;
  /** When it takes (or took) effect. */
  activeAt?: number;
  removedAt?: number;
  /** The true reading when an instrument failed (the starting point of the failure). */
  value0?: number | boolean;
  /** Set by a lesson plan: the name its critical tasks use. */
  ref?: string;
  /** Hidden practice: nothing about it is shown or logged until the practice ends. */
  hidden?: boolean;
}

/** What `instr.add` takes (also a lesson plan's malfunctions). */
export interface MalfunctionSpec {
  kind: 'fault' | 'instrument';
  fault?: string;
  tag?: string;
  mode?: InstrumentMode;
  severity?: number;
  ramp?: number;
  trigger?: Trigger;
  delay?: number;
  note?: string;
  ref?: string;
}

// ---------------------------------------------------------------- lesson plans

/**
 * A critical task: something the crew must do within a time once it becomes
 * necessary, such as "trip the reactor coolant pumps within 5 minutes of
 * losing subcooling". It starts when `start` holds (or when the named lesson
 * malfunction takes effect) and is met if `done` holds within `within`
 * seconds. A task the plant cannot check is marked by the instructor.
 */
export interface CriticalTask {
  id: string;
  text: string;
  start: Cond | { after: string };
  /** Met as soon as this holds. Without it, the instructor judges (or `fail` decides). */
  done?: Cond;
  /** Missed as soon as this holds. With no `done`, the task is met if this never holds in time. */
  fail?: Cond;
  within: number;
}

export interface Lesson {
  id: string;
  title: string;
  summary: string;
  ic: InitialCondition;
  /** About how long it runs. */
  minutes: number;
  /** Read to the crew at the start (the only part of the lesson they see). */
  briefing: string;
  /** For the instructor: what to watch for, what the crew should do. */
  notes: string[];
  malfunctions: MalfunctionSpec[];
  criticalTasks: CriticalTask[];
  /** The procedures that show the crew has diagnosed the event. */
  diagnosis?: { procedures: string[]; after?: string };
}

export type TaskStatus = 'waiting' | 'running' | 'met' | 'missed';

export interface TaskRun {
  id: string;
  status: TaskStatus;
  startedAt?: number;
  doneAt?: number;
}

export interface GradeLine {
  label: string;
  detail: string;
  points: number;
  max: number;
}

export interface Grade {
  score: number;
  lines: GradeLine[];
}

export interface LessonRun {
  id: string;
  title: string;
  startedAt: number;
  status: 'running' | 'ended';
  tasks: TaskRun[];
  endedAt?: number;
  grade?: Grade;
}

// ---------------------------------------------------------------- measures, timeline, field

/** Running measures for grading, from the start of a lesson or practice. */
export interface Measures {
  since: number;
  /** Seconds with a priority 1 alarm flashing (not acknowledged). */
  p1Unacked: number;
  /** Most priority 1 alarms flashing at once. */
  p1Peak: number;
}

export type TimelineKind = 'instructor' | 'plant' | 'crew' | 'task' | 'field';

export interface TimelineEntry {
  t: number;
  kind: TimelineKind;
  who?: string;
  text: string;
}

/** A local action the field operators (played by the instructor) can carry out. */
export interface RemoteFunction {
  id: string;
  label: string;
  group: string;
  description: string;
  /** Typical time it takes, seconds (the instructor can change it). */
  delay: number;
  action: { clearFault: string } | { input: string; value: number | boolean };
  /** Reported to the crew when done. */
  done: string;
}

export interface FieldRequest {
  id: string;
  t: number;
  who?: string;
  text: string;
  answered?: boolean;
}

export interface FieldJob {
  id: string;
  fn: string;
  label: string;
  orderedAt: number;
  dueAt: number;
  status: 'under way' | 'done';
}

// ---------------------------------------------------------------- solo practice

export interface PracticeRun {
  status: 'waiting' | 'running' | 'ended';
  startedAt: number;
  /** The hidden malfunction's id. */
  mal: string;
  /** What it was, revealed at the end. */
  answer?: string;
  /** The player's diagnosis: a fault id, or `tag:<id>` for an instrument. */
  guess?: string;
  guessedAt?: number;
  correct?: boolean;
  endedAt?: number;
  grade?: Grade;
}

/** What a plant gives the instructor layer. */
export interface InstructorPlant {
  lessons?: Lesson[];
  remote?: RemoteFunction[];
  /** Indications solo practice may fail. */
  practiceTags?: string[];
  /** The procedures for each fault (practice grading). */
  faultProcedures?: Record<string, string[]>;
}

/** One entry in the instructor's own log (never shown to the crew). */
export interface InstrLogEntry {
  t: number;
  text: string;
}

export interface InstrState {
  seq: number;
  /** Simulated time of the last step (read() has no clock of its own). */
  t: number;
  nextCheck: number;
  mal: Malfunction[];
  log: InstrLogEntry[];
  lesson?: LessonRun | null;
  practice?: PracticeRun | null;
  measures?: Measures | null;
  timeline?: TimelineEntry[];
  requests?: FieldRequest[];
  jobs?: FieldJob[];
}

export const newInstrState = (t = 0): InstrState => ({ seq: 0, t, nextCheck: t, mal: [], log: [], timeline: [], requests: [], jobs: [] });

/** The instructor state for the station (the INSTR.STATE tag). */
export const INSTR_TAG = { id: 'INSTR.STATE', label: 'Instructor station (JSON)', group: 'Instructor' };

/** Tag ids the crew must not see while an instructor runs the session. */
export function isInstructorTag(id: string): boolean {
  return id.startsWith('INSTR.') || id.startsWith('FAULT.') || id === 'SCN.STATE';
}
