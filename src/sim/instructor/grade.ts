/**
 * Grading for lesson plans and solo practice (C3). Pure functions of the
 * instructor state and the plant's tags at the end of the run.
 *
 * A grade is a list of lines, each with points out of a maximum; the score is
 * the percentage of the points available. What is graded:
 * - critical tasks met (lessons);
 * - the diagnosis: the right one (practice), and how soon (the first entry
 *   into a procedure for the event, or the practice answer);
 * - procedure use: entering the right procedure, and marks the plant
 *   contradicted (C2);
 * - alarm handling: how long priority 1 alarms were left flashing (C1).
 */
import type { TagValues } from '../../engine/types';
import type { ProcRecordEntry } from '../procedures/runtime';
import type { Grade, GradeLine, Lesson, LessonRun, Measures } from './types';

/** Full points up to `good` seconds, none from `bad`, linear between. */
export function timePoints(seconds: number, good: number, bad: number, max: number): number {
  if (seconds <= good) return max;
  if (seconds >= bad) return 0;
  return Math.round((max * (bad - seconds)) / (bad - good));
}

export function procRecord(tags: TagValues): ProcRecordEntry[] {
  try {
    return (JSON.parse(String(tags['PROC.STATE'] || '{}')) as { record?: ProcRecordEntry[] }).record ?? [];
  } catch {
    return [];
  }
}

/** When one of these procedures was first entered at or after `since`. */
export function firstEntry(record: readonly ProcRecordEntry[], ids: readonly string[], since: number): ProcRecordEntry | undefined {
  return record.find((r) => r.what === 'enter' && r.t >= since - 1e-6 && ids.includes(r.procedure));
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The marks since `since` that the plant contradicted. */
function contradicted(record: readonly ProcRecordEntry[], since: number): ProcRecordEntry[] {
  return record.filter((r) => r.what === 'mark' && r.disagreed && r.t >= since);
}

function alarmLine(m: Measures | null | undefined, max: number): GradeLine {
  const s = m?.p1Unacked ?? 0;
  return {
    label: 'Alarm handling',
    detail: `Priority 1 alarms left flashing for ${mmss(s)} in all${m?.p1Peak ? ` (up to ${m.p1Peak} at once)` : ''}`,
    points: timePoints(s, 30, 300, max),
    max,
  };
}

function marksLine(record: readonly ProcRecordEntry[], since: number, max: number, entered: boolean | undefined, expected?: readonly string[]): GradeLine {
  const bad = contradicted(record, since);
  const used = [...new Set(record.filter((r) => r.what === 'enter' && r.t >= since).map((r) => r.procedure))];
  let points = max - 5 * bad.length;
  const parts: string[] = [];
  if (expected?.length) {
    if (!entered) points -= Math.round(max / 2);
    parts.push(entered ? `entered ${expected.filter((p) => used.includes(p)).join(' or ')}` : `did not enter ${expected.join(' or ')}`);
  } else parts.push(used.length ? `used ${used.join(', ')}` : 'no procedure used');
  parts.push(bad.length ? `${bad.length} mark${bad.length > 1 ? 's' : ''} the plant contradicted` : 'no marks against the plant');
  return { label: 'Procedure use', detail: parts.join('; '), points: Math.max(0, points), max };
}

export function total(lines: GradeLine[]): Grade {
  const max = lines.reduce((a, l) => a + l.max, 0);
  const got = lines.reduce((a, l) => a + l.points, 0);
  return { score: max ? Math.round((100 * got) / max) : 0, lines };
}

/**
 * A lesson's grade. `activeAt` gives when each named lesson malfunction took
 * effect (the diagnosis clock starts there).
 */
export function gradeLesson(lesson: Lesson, run: LessonRun, measures: Measures | null | undefined, tags: TagValues, activeAt: (ref: string) => number | undefined, now: number): Grade {
  const lines: GradeLine[] = [];
  const record = procRecord(tags);
  if (lesson.criticalTasks.length) {
    for (const task of lesson.criticalTasks) {
      const tr = run.tasks.find((x) => x.id === task.id);
      const met = tr?.status === 'met';
      const detail =
        tr?.status === 'met'
          ? `met${tr.startedAt !== undefined && tr.doneAt !== undefined ? ` in ${mmss(tr.doneAt - tr.startedAt)}` : ''}`
          : tr?.status === 'missed'
            ? 'missed'
            : tr?.status === 'running'
              ? 'not done by the end'
              : 'never needed';
      // A task the plant never called for is neither met nor missed.
      if (tr?.status === 'waiting') continue;
      lines.push({ label: `Critical task: ${task.text}`, detail, points: met ? 20 : 0, max: 20 });
    }
  }
  if (lesson.diagnosis) {
    const from = (lesson.diagnosis.after ? activeAt(lesson.diagnosis.after) : run.startedAt) ?? undefined;
    const entry = from !== undefined ? firstEntry(record, lesson.diagnosis.procedures, from) : undefined;
    lines.push({
      label: 'Diagnosis',
      detail:
        from === undefined
          ? 'the event never happened'
          : entry
            ? `${entry.procedure} entered ${mmss(entry.t - from)} after the event`
            : `${lesson.diagnosis.procedures.join(' or ')} not entered (${mmss(now - from)} available)`,
      points: from === undefined ? 0 : entry ? timePoints(entry.t - from, 180, 900, 20) : 0,
      max: from === undefined ? 0 : 20,
    });
    lines.push(marksLine(record, run.startedAt, 15, Boolean(entry), lesson.diagnosis.procedures));
  } else lines.push(marksLine(record, run.startedAt, 15, undefined));
  lines.push(alarmLine(measures, 15));
  return total(lines);
}

/** Solo practice's grade. */
export function gradePractice(
  p: { correct?: boolean; guessedAt?: number; answerLabel: string; guessLabel?: string },
  activeAt: number | undefined,
  procedures: readonly string[] | undefined,
  measures: Measures | null | undefined,
  tags: TagValues,
): Grade {
  const record = procRecord(tags);
  const lines: GradeLine[] = [];
  lines.push({
    label: 'Diagnosis',
    detail: p.guessLabel ? `${p.correct ? 'Right' : 'Wrong'}: you said “${p.guessLabel}”; it was “${p.answerLabel}”` : `No diagnosis; it was “${p.answerLabel}”`,
    points: p.correct ? 40 : 0,
    max: 40,
  });
  const took = activeAt !== undefined && p.guessedAt !== undefined ? p.guessedAt - activeAt : undefined;
  lines.push({
    label: 'Time to diagnose',
    detail: activeAt === undefined ? 'the fault had not happened yet' : took !== undefined ? `${mmss(Math.max(0, took))} after it happened` : 'not diagnosed',
    points: p.correct && took !== undefined ? timePoints(took, 120, 900, 20) : 0,
    max: 20,
  });
  const entered = procedures?.length && activeAt !== undefined ? Boolean(firstEntry(record, procedures, activeAt)) : undefined;
  if (activeAt === undefined) {
    // Called off before anything happened: nothing else to grade.
    lines.push({ label: 'Procedure use and alarm handling', detail: 'nothing had happened yet', points: 0, max: 0 });
    return total(lines);
  }
  lines.push(marksLine(record, activeAt, 20, entered, procedures));
  lines.push(alarmLine(measures, 20));
  return total(lines);
}
