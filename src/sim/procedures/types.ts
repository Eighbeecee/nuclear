/**
 * Procedures as data (C2). A procedure is a list of steps; each step can carry
 * a live condition on the plant's tags (shown as a tick or a cross) and says
 * where to go next. The crew marks steps done: a procedure never advances by
 * itself, unlike a tutorial.
 *
 * Step kinds:
 * - action:      do something; `expect` is the expected response.
 * - check:       verify `cond`; if it is not met, follow `rno` (response not
 *                obtained) and go to `no` (or carry on, if `no` is absent).
 * - decision:    a question: `yes` or `no` decides the next step.
 * - transition:  go to another procedure (`to`).
 * - note:        information or a caution; just read it.
 * - end:         the procedure is complete.
 * Continuous actions (`continuous`) are watched for the whole procedure.
 */
export type CondOp = '<' | '<=' | '>' | '>=' | '==' | '!=';

export type Cond =
  | { tag: string; op: CondOp; value: number | boolean | string }
  | { all: readonly Cond[] }
  | { any: readonly Cond[] }
  | { not: Cond };

export type StepKind = 'action' | 'check' | 'decision' | 'transition' | 'note' | 'end';

export interface ProcStep {
  /** Unique within the procedure, shown as the step number. */
  id: string;
  kind: StepKind;
  text: string;
  /** Expected response (left column, under the action). */
  expect?: string;
  /** Live condition: the expected response met (action, check) or the question's answer is yes (decision). */
  cond?: Cond;
  /** Response not obtained (right column). */
  rno?: string;
  /** Next step (default: the following one). */
  next?: string;
  /** Decision outcomes; for a check, `no` is where the RNO leads. */
  yes?: string;
  no?: string;
  /** Transition target. */
  to?: { procedure: string; step?: string };
  /** Tag and input ids to point at (tutorial-style "show me"). */
  refs?: string[];
  /** The screen with the controls for this step. */
  screen?: string;
}

export interface ContinuousAction {
  id: string;
  /** What to do if `cond` stops being true. */
  text: string;
  /** The condition that should hold; false lights the action. */
  cond: Cond;
}

export type ProcKind = 'normal' | 'abnormal' | 'emergency' | 'test';

export interface Procedure {
  /** Short reference, e.g. "E-0". */
  id: string;
  title: string;
  kind: ProcKind;
  summary: string;
  /** When to enter it. */
  entry?: string;
  continuous?: ContinuousAction[];
  steps: ProcStep[];
  /** Advisor hint ids that point to this procedure. */
  advisor?: string[];
}

export const PROC_KIND_LABELS: Record<ProcKind, string> = {
  normal: 'Normal operation',
  abnormal: 'Abnormal operation',
  emergency: 'Emergency',
  test: 'Tests',
};
