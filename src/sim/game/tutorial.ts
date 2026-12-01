/**
 * Guided tutorials, run inside the simulation so progress is saved with the
 * game. Each step has an instruction, a short "why", a completion check (omit
 * it for steps the player confirms with Next), an optional hint shown after a
 * while, and focus targets the UI can highlight ("show me").
 */
import type { InitialCondition, InputValues, StepContext, TagValues } from '../../engine/types';
import type { Cond, GameDefs } from './types';

export interface TutorialStep<S> {
  title: string;
  text: string;
  why?: string;
  /** Completion check; absent = the player clicks Next. */
  check?: Cond<S>;
  /** Seconds the check must hold. */
  hold?: number;
  hint?: string;
  /** Simulated seconds on the step before the hint is shown (default 300). */
  hintAfter?: number;
  /** Tag or input ids to highlight, and the screen to open for "show me". */
  focus?: string[];
  screen?: string;
  /** Suggested time speed for this step. */
  speed?: number;
  /** Replays: the time of day the step stands for (e.g. "01:23:04"). */
  clock?: string;
  /** Replays: momentary buttons the replay presses as the step begins (held for its first second). */
  press?: string[];
  /** Replays: simulated seconds on the step before it moves on by itself. */
  after?: number;
}

export interface TutorialDef<S> {
  id: string;
  title: string;
  summary: string;
  ic: InitialCondition;
  minutes: string;
  steps: TutorialStep<S>[];
  /** Advice shown while a condition holds (never fails the tutorial). */
  warnings: { text: string; check: Cond<S> }[];
  /** Adjust the starting state (and the operator's inputs). */
  setup?: (s: S, inputs: InputValues) => void;
  /**
   * A replay: the steps act on the plant themselves (`press`) and move on by
   * themselves (`after`, or their check), with narration in place of
   * instructions. A trip or a destroyed core is part of the story, not a
   * failure; steps without `after` or a check wait for Next.
   */
  replay?: boolean;
}

export interface TutorialRun {
  id: string;
  step: number;
  /** Simulated seconds on the current step, and seconds the check has held. */
  stepTime: number;
  held: number;
  status: 'running' | 'complete' | 'failed';
  message: string;
  checkClock: number;
  /** Active warning texts, refreshed with each check. */
  warnings: string[];
}

const scratch: TagValues = {};

export function newTutorialRun<S>(defs: GameDefs<S>, id: string): TutorialRun {
  if (!defs.tutorials.some((t) => t.id === id)) throw new Error(`Unknown tutorial: ${id}`);
  return { id, step: 0, stepTime: 0, held: 0, status: 'running', message: '', checkClock: 0, warnings: [] };
}

function enterStep(run: TutorialRun, step: number, total: number): void {
  run.step = Math.max(0, Math.min(total - 1, step));
  run.stepTime = 0;
  run.held = 0;
}

/** Player navigation: Next (or skip) and Back. */
export function tutorialNavigate<S>(defs: GameDefs<S>, s: S, dir: 1 | -1): void {
  const run = defs.game(s).tutorial;
  if (!run || run.status !== 'running') return;
  const def = defs.tutorials.find((t) => t.id === run.id)!;
  if (def.replay) {
    // A replay cannot be wound back or hurried past a step that acts on the plant.
    const st = def.steps[run.step]!;
    if (dir < 0 || st.check || st.after !== undefined) return;
  }
  if (dir > 0 && run.step === def.steps.length - 1) {
    run.status = 'complete';
    run.message = 'Tutorial complete';
    return;
  }
  enterStep(run, run.step + dir, def.steps.length);
}

export function stepTutorial<S>(defs: GameDefs<S>, s: S, dt: number, ctx: StepContext): void {
  const run = defs.game(s).tutorial;
  if (!run || run.status !== 'running') return;
  const def = defs.tutorials.find((t) => t.id === run.id);
  if (!def) return;
  run.stepTime += dt;
  run.checkClock += dt;
  if (run.checkClock < 1 - 1e-9) return;
  const elapsed = run.checkClock;
  run.checkClock = 0;

  defs.read(s, scratch);
  run.warnings = def.warnings.filter((w) => w.check(scratch, s)).map((w) => w.text);

  const step = def.steps[run.step]!;
  if (def.replay && step.after !== undefined && run.stepTime >= step.after - 1e-6) {
    enterStep(run, run.step + 1, def.steps.length);
    return;
  }

  // A trip ends a tutorial unless the trip is part of the lesson.
  if (defs.tripped(s) && !def.replay && !(defs.tripAllowedIn ?? []).includes(def.id)) {
    run.status = 'failed';
    run.message = 'The reactor tripped. Restart the tutorial to try again.';
    ctx.emit({ kind: 'message', text: 'Tutorial stopped: reactor trip' });
    return;
  }

  if (!step.check) return;
  if (step.check(scratch, s)) {
    run.held += elapsed;
    if (run.held >= (step.hold ?? 0)) {
      ctx.emit({ kind: 'message', text: `Tutorial step done: ${step.title}` });
      enterStep(run, run.step + 1, def.steps.length);
    }
  } else run.held = 0;
}

/**
 * The operator's inputs with a replay's presses added: call before the
 * physics. Each `press` is held down for the first second of its step.
 */
export function tutorialInputs<S>(defs: GameDefs<S>, s: S, inputs: Readonly<InputValues>): Readonly<InputValues> {
  const run = defs.game(s).tutorial;
  if (!run || run.status !== 'running') return inputs;
  const def = defs.tutorials.find((t) => t.id === run.id);
  const press = def?.replay ? def.steps[run.step]?.press : undefined;
  if (!press?.length || run.stepTime >= 1) return inputs;
  const out = { ...inputs };
  for (const id of press) out[id] = true;
  return out;
}

/** Tutorial progress for the UI (the TUT.STATE tag). */
export function tutorialSummary<S>(defs: GameDefs<S>, s: S): string {
  const run = defs.game(s).tutorial;
  if (!run) return '';
  const def = defs.tutorials.find((t) => t.id === run.id);
  if (!def) return '';
  const st = def.steps[run.step]!;
  return JSON.stringify({
    id: def.id,
    title: def.title,
    status: run.status,
    message: run.message,
    replay: Boolean(def.replay),
    index: run.step,
    total: def.steps.length,
    steps: def.steps.map((x) => x.title),
    step: {
      title: st.title,
      text: st.text,
      why: st.why ?? '',
      manual: !st.check && !(def.replay && st.after !== undefined),
      hint: st.hint && run.stepTime >= (st.hintAfter ?? 300) ? st.hint : '',
      focus: st.focus ?? [],
      screen: st.screen ?? '',
      speed: st.speed ?? 0,
      held: Math.round(run.held),
      hold: st.hold ?? 0,
      clock: st.clock ?? '',
      /** Seconds until a replay step moves on by itself (−1 when it waits for Next or a check). */
      remaining: def.replay && st.after !== undefined ? Math.max(0, Math.ceil(st.after - run.stepTime)) : -1,
    },
    warnings: run.warnings,
  });
}
