import type { Unit1State } from './state';
import { tutorialById } from './tutorials';

/** Tutorial progress for the UI (serialised into TUT.STATE). */
export function tutorialSummary(s: Unit1State): string {
  const run = s.tutorial;
  if (!run) return '';
  const def = tutorialById(run.id);
  if (!def) return '';
  const st = def.steps[run.step]!;
  return JSON.stringify({
    id: def.id,
    title: def.title,
    status: run.status,
    message: run.message,
    index: run.step,
    total: def.steps.length,
    steps: def.steps.map((x) => x.title),
    step: {
      title: st.title,
      text: st.text,
      why: st.why ?? '',
      manual: !st.check,
      hint: st.hint && run.stepTime >= (st.hintAfter ?? 300) ? st.hint : '',
      focus: st.focus ?? [],
      screen: st.screen ?? '',
      speed: st.speed ?? 0,
      held: Math.round(run.held),
      hold: st.hold ?? 0,
    },
    warnings: run.warnings,
  });
}
