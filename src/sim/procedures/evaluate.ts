/** Evaluate procedure conditions against tag values (used by the interface and the tests). */
import type { TagValues } from '../../engine/types';
import type { Cond } from './types';

/** True, false, or undefined if a tag is missing. */
export function evalCond(c: Cond, tags: TagValues): boolean | undefined {
  if ('all' in c) {
    const r = c.all.map((x) => evalCond(x, tags));
    return r.includes(false) ? false : r.includes(undefined) ? undefined : true;
  }
  if ('any' in c) {
    const r = c.any.map((x) => evalCond(x, tags));
    return r.includes(true) ? true : r.includes(undefined) ? undefined : false;
  }
  if ('not' in c) {
    const r = evalCond(c.not, tags);
    return r === undefined ? undefined : !r;
  }
  const v = tags[c.tag];
  if (v === undefined) return undefined;
  const a = typeof v === 'boolean' && typeof c.value === 'number' ? Number(v) : v;
  const b = c.value;
  switch (c.op) {
    case '==':
      return a === b;
    case '!=':
      return a !== b;
    case '<':
      return Number(a) < Number(b);
    case '<=':
      return Number(a) <= Number(b);
    case '>':
      return Number(a) > Number(b);
    case '>=':
      return Number(a) >= Number(b);
  }
}

/** Every tag a condition reads. */
export function condTags(c: Cond): string[] {
  if ('all' in c) return c.all.flatMap(condTags);
  if ('any' in c) return c.any.flatMap(condTags);
  if ('not' in c) return condTags(c.not);
  return [c.tag];
}
