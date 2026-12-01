/**
 * Scoring the final check (chapter 11). Each question is answered once and
 * scores a point if right; each plant task scores `taskPoints` once its
 * tutorial is completed. The check is finished when every question is
 * answered, and passed when the score reaches the pass mark.
 */
import type { FinalCheck } from './types';

/** The answers given (an option index or a number, by question id). */
export type FinalAnswers = Record<string, number>;

export function answerRight(f: FinalCheck, id: string, answer: number): boolean {
  const q = f.questions.find((x) => x.id === id);
  if (!q) return false;
  return q.kind === 'choice' ? answer === q.answer : Math.abs(answer - q.answer) <= q.tolerance;
}

export interface FinalScore {
  points: number;
  max: number;
  /** The points needed to pass. */
  needed: number;
  right: number;
  answered: number;
  tasksDone: number;
  /** Every question answered. */
  finished: boolean;
  passed: boolean;
}

export function finalScore(f: FinalCheck, answers: FinalAnswers, taskDone: (id: string) => boolean): FinalScore {
  const answered = f.questions.filter((q) => q.id in answers).length;
  const right = f.questions.filter((q) => q.id in answers && answerRight(f, q.id, answers[q.id]!)).length;
  const tasksDone = f.tasks.filter((t) => taskDone(t.id)).length;
  const max = f.questions.length + f.tasks.length * f.taskPoints;
  const points = right + tasksDone * f.taskPoints;
  const needed = Math.ceil(max * f.pass - 1e-9);
  const finished = answered === f.questions.length;
  return { points, max, needed, right, answered, tasksDone, finished, passed: finished && points >= needed };
}
