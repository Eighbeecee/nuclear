/**
 * The debrief timeline (C3): what the instructor inserted, what the plant
 * did, what each person did and which procedure steps were marked, on one
 * time axis. Built from the instructor layer's timeline and the procedure
 * record; exported as text or JSON.
 */
import type { ProcRecordEntry } from '../procedures/runtime';
import { clock } from './instructor';
import type { Grade, TimelineEntry, TimelineKind } from './types';

export type DebriefKind = TimelineKind | 'procedure';

export interface DebriefEntry {
  t: number;
  kind: DebriefKind;
  who?: string;
  text: string;
}

export const DEBRIEF_KINDS: { id: DebriefKind; label: string }[] = [
  { id: 'instructor', label: 'Instructor' },
  { id: 'plant', label: 'Plant' },
  { id: 'crew', label: 'Crew actions' },
  { id: 'procedure', label: 'Procedures' },
  { id: 'task', label: 'Critical tasks' },
  { id: 'field', label: 'Field' },
];

const PROC_WHAT: Record<ProcRecordEntry['what'], string> = {
  enter: 'entered',
  mark: 'marked',
  goto: 'went to',
  back: 'undid a mark in',
  exit: 'left',
  complete: 'completed',
};

function procText(r: ProcRecordEntry): string {
  const step = r.step ? ` step ${r.step}` : '';
  const res = r.result ? ` (${r.result})` : '';
  const against = r.disagreed ? ' — the plant showed otherwise' : '';
  return r.what === 'mark' ? `${r.procedure}${step} marked${res}${against}` : `${PROC_WHAT[r.what]} ${r.procedure}${r.what === 'goto' ? step : ''}`;
}

/** Everything on one time axis, oldest first. Instructor lines can be left out (for a crew's copy). */
export function buildDebrief(timeline: readonly TimelineEntry[], procs: readonly ProcRecordEntry[], opts: { instructor?: boolean } = {}): DebriefEntry[] {
  const out: DebriefEntry[] = [];
  for (const e of timeline) {
    if (e.kind === 'instructor' && opts.instructor === false) continue;
    out.push({ ...e });
  }
  for (const r of procs) out.push({ t: r.t, kind: 'procedure', text: procText(r) });
  // A stable sort keeps same-time entries in the order they happened.
  return out.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || a.i - b.i).map((x) => x.e);
}

/** A plain-text debrief, one line per entry, for printing or a shared folder. */
export function debriefText(entries: readonly DebriefEntry[], head: { title: string; plant: string; grade?: Grade; when?: string }): string {
  const lines = [`${head.title}`, `${head.plant}${head.when ? ` — ${head.when}` : ''}`, ''];
  if (head.grade) {
    lines.push(`Score: ${head.grade.score} %`);
    for (const l of head.grade.lines) lines.push(`  ${l.label}: ${l.points}/${l.max} — ${l.detail}`);
    lines.push('');
  }
  const label = new Map(DEBRIEF_KINDS.map((k) => [k.id, k.label]));
  for (const e of entries) lines.push(`${clock(e.t)}  ${(label.get(e.kind) ?? e.kind).padEnd(14)}  ${e.who ? `${e.who}: ` : ''}${e.text}`);
  return `${lines.join('\n')}\n`;
}
