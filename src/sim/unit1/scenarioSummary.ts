/** Scenario progress for the UI, serialised into the SCN.STATE tag. */
import { scenarioById } from './scenarios';
import type { Unit1State } from './state';

export function scenarioSummary(s: Unit1State): string {
  const run = s.scenario;
  if (!run) return '';
  const def = scenarioById(run.id);
  if (!def) return '';
  return JSON.stringify({
    id: run.id,
    title: def.title,
    status: run.status,
    message: run.status === 'running' ? '' : run.message,
    timeLimit: def.timeLimit ?? null,
    sequential: Boolean(def.sequential),
    objectives: def.objectives.map((o, i) => ({
      label: o.label,
      done: run.objectives[i]!.done,
      held: Math.round(run.objectives[i]!.held),
      hold: o.hold ?? 0,
    })),
    faults: run.status === 'running' ? [] : run.faultLog,
  });
}
