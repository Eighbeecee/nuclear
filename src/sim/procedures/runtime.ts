/**
 * Placekeeping for procedures (C2). It lives in the simulation, so every
 * window and every member of a crew sees the same place, and it is saved with
 * the game. The crew moves through a procedure with commands:
 *
 * - `proc.enter` {id, step?}  enter a procedure (at its first step, or `step`)
 * - `proc.mark` {result}      mark the current step: 'done', 'yes' or 'no'
 * - `proc.goto` {step}        jump to a step of the active procedure
 * - `proc.back`               undo the last mark
 * - `proc.exit`               leave the procedure
 */
import type { SimEvent, TagValues } from '../../engine/types';
import { evalCond } from './evaluate';
import type { ProcStep, Procedure } from './types';

export type MarkResult = 'done' | 'yes' | 'no';

export interface ProcRun {
  id: string;
  current: string;
  enteredAt: number;
  /** Steps marked, in order. */
  path: { step: string; result: MarkResult; t: number; live?: boolean; disagreed?: boolean }[];
}

export interface ProcRecordEntry {
  t: number;
  procedure: string;
  step?: string;
  what: 'enter' | 'mark' | 'goto' | 'back' | 'exit' | 'complete';
  result?: MarkResult;
  /** The step's live condition when it was marked, and whether the mark contradicted it. */
  live?: boolean;
  disagreed?: boolean;
}

export interface ProcState {
  active: ProcRun | null;
  /** Everything done with procedures (the debrief's record), newest last. */
  record: ProcRecordEntry[];
}

const RECORD_KEEP = 300;

export const newProcState = (): ProcState => ({ active: null, record: [] });

const find = (lib: readonly Procedure[], id: string) => lib.find((p) => p.id === id);

/** The step after `step` for a given result. */
export function nextStep(p: Procedure, step: ProcStep, result: MarkResult): string | undefined {
  const i = p.steps.indexOf(step);
  const following = step.next ?? p.steps[i + 1]?.id;
  if (step.kind === 'decision') return result === 'yes' ? (step.yes ?? following) : (step.no ?? following);
  if (step.kind === 'check' && result === 'no') return step.no ?? following;
  return following;
}

function log(s: ProcState, e: ProcRecordEntry): void {
  s.record.push(e);
  if (s.record.length > RECORD_KEEP) s.record.splice(0, s.record.length - RECORD_KEEP);
}

function enter(s: ProcState, lib: readonly Procedure[], id: string, step: string | undefined, t: number, say: (text: string) => void): void {
  const p = find(lib, id);
  if (!p) throw new Error(`Unknown procedure: ${id}`);
  const start = step ?? p.steps[0]!.id;
  if (!p.steps.some((x) => x.id === start)) throw new Error(`${id} has no step ${start}`);
  s.active = { id, current: start, enteredAt: t, path: [] };
  log(s, { t, procedure: id, step: start, what: 'enter' });
  say(`Procedure ${p.id} entered: ${p.title}${step ? ` (step ${step})` : ''}`);
}

/** Handle a procedure command. Returns false for any other command. */
export function procedureCommand(
  s: ProcState,
  lib: readonly Procedure[],
  name: string,
  args: unknown,
  t: number,
  emit: (e: SimEvent) => void,
  /** The plant's tags now, to record what each marked step's condition showed. */
  tags?: () => TagValues,
): boolean {
  if (!name.startsWith('proc.')) return false;
  const a = (args ?? {}) as { id?: string; step?: string; result?: MarkResult };
  const say = (text: string) => emit({ kind: 'message', text });
  if (name === 'proc.enter') {
    enter(s, lib, String(a.id), a.step, t, say);
    return true;
  }
  const run = s.active;
  if (!run) throw new Error('No procedure is in progress');
  const p = find(lib, run.id)!;
  switch (name) {
    case 'proc.mark': {
      const step = p.steps.find((x) => x.id === run.current)!;
      const result: MarkResult = a.result ?? 'done';
      const live = step.cond && tags ? evalCond(step.cond, tags()) : undefined;
      const disagreed = live === undefined ? undefined : disagrees(result, live);
      run.path.push({ step: step.id, result, t, live, disagreed });
      log(s, { t, procedure: p.id, step: step.id, what: 'mark', result, live, disagreed });
      if (step.kind === 'transition' && step.to) {
        log(s, { t, procedure: p.id, what: 'exit' });
        enter(s, lib, step.to.procedure, step.to.step, t, say);
        return true;
      }
      const next = step.kind === 'end' ? undefined : nextStep(p, step, result);
      if (!next) {
        s.active = null;
        log(s, { t, procedure: p.id, what: 'complete' });
        say(`Procedure ${p.id} complete`);
      } else run.current = next;
      return true;
    }
    case 'proc.goto': {
      if (!p.steps.some((x) => x.id === a.step)) throw new Error(`${p.id} has no step ${String(a.step)}`);
      run.current = String(a.step);
      log(s, { t, procedure: p.id, step: run.current, what: 'goto' });
      return true;
    }
    case 'proc.back': {
      const last = run.path.pop();
      if (last) {
        run.current = last.step;
        log(s, { t, procedure: p.id, step: last.step, what: 'back' });
      }
      return true;
    }
    case 'proc.exit':
      s.active = null;
      log(s, { t, procedure: p.id, what: 'exit' });
      say(`Procedure ${p.id} left`);
      return true;
    default:
      throw new Error(`Unknown command: ${name}`);
  }
}

/** The placekeeping state for the interface (the PROC.STATE tag). */
export const procSummary = (s: ProcState | undefined): string => JSON.stringify({ active: s?.active ?? null, record: (s?.record ?? []).slice(-60) });

export const PROC_TAG = { id: 'PROC.STATE', label: 'Procedure placekeeping (JSON)', group: 'Procedures' };

/** A mark the plant contradicted at the time: "as expected" or "yes" while the condition was false, or the reverse. */
export const disagrees = (result: MarkResult, live: boolean) => (result === 'no' ? live : !live);

/** Whether any of these procedures has been entered (for scenario objectives); reads the PROC.STATE tag. */
export function procedureEntered(tags: TagValues, ids: readonly string[]): boolean {
  try {
    const st = JSON.parse(String(tags['PROC.STATE'] || '{}')) as { active?: { id: string } | null; record?: { procedure: string; what: string }[] };
    return Boolean((st.active && ids.includes(st.active.id)) || st.record?.some((r) => r.what === 'enter' && ids.includes(r.procedure)));
  } catch {
    return false;
  }
}
