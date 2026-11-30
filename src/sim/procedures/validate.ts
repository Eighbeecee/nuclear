/**
 * Checks a procedure library against a plant: every tag a condition reads
 * exists, every step id is unique, every branch leads somewhere, transitions
 * name real procedures, and no step is unreachable. Returns the problems.
 */
import { condTags } from './evaluate';
import type { Procedure } from './types';

export function validateLibrary(lib: readonly Procedure[], tagIds: ReadonlySet<string>, refIds: ReadonlySet<string>, screens: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const p of lib) {
    if (ids.has(p.id)) problems.push(`${p.id}: duplicate procedure id`);
    ids.add(p.id);
  }
  for (const p of lib) {
    const where = (s: string) => `${p.id} ${s}`;
    const stepIds = new Set<string>();
    for (const s of p.steps) {
      if (stepIds.has(s.id)) problems.push(where(`step ${s.id}: duplicate id`));
      stepIds.add(s.id);
    }
    const tags = [...(p.continuous ?? []).flatMap((c) => condTags(c.cond)), ...p.steps.flatMap((s) => (s.cond ? condTags(s.cond) : []))];
    for (const t of tags) if (!tagIds.has(t)) problems.push(where(`reads unknown tag ${t}`));
    for (const s of p.steps) {
      for (const target of [s.next, s.yes, s.no]) if (target && !stepIds.has(target)) problems.push(where(`step ${s.id} leads to missing step ${target}`));
      if (s.kind === 'transition') {
        if (!s.to) problems.push(where(`step ${s.id}: transition without a target`));
        else {
          const q = lib.find((x) => x.id === s.to!.procedure);
          if (!q) problems.push(where(`step ${s.id}: transition to unknown procedure ${s.to.procedure}`));
          else if (s.to.step && !q.steps.some((x) => x.id === s.to!.step)) problems.push(where(`step ${s.id}: ${q.id} has no step ${s.to.step}`));
        }
      }
      if (s.kind === 'decision' && !s.cond) problems.push(where(`step ${s.id}: a decision needs a condition to show its live answer`));
      if (s.kind === 'check' && !s.cond) problems.push(where(`step ${s.id}: a check needs a condition`));
      if (s.kind === 'check' && !s.rno) problems.push(where(`step ${s.id}: a check needs a response not obtained`));
      for (const r of s.refs ?? []) if (!refIds.has(r)) problems.push(where(`step ${s.id}: unknown reference ${r}`));
      if (s.screen && !screens.has(s.screen)) problems.push(where(`step ${s.id}: unknown screen ${s.screen}`));
    }
    // Reachability from the first step.
    const seen = new Set<string>();
    const stack = [p.steps[0]?.id];
    while (stack.length) {
      const id = stack.pop();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const i = p.steps.findIndex((s) => s.id === id);
      const s = p.steps[i];
      if (!s || s.kind === 'end' || s.kind === 'transition') continue;
      const following = s.next ?? p.steps[i + 1]?.id;
      if (s.kind === 'decision') stack.push(s.yes ?? following, s.no ?? following);
      else if (s.kind === 'check') stack.push(following, s.no ?? following);
      else stack.push(following);
    }
    for (const s of p.steps) if (!seen.has(s.id)) problems.push(where(`step ${s.id} cannot be reached`));
    if (!p.steps.some((s) => s.kind === 'end' || s.kind === 'transition')) problems.push(where('never ends (no end or transition step)'));
  }
  return problems;
}
