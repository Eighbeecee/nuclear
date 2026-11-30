import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { evalCond } from '../../src/sim/procedures/evaluate';
import { nextStep } from '../../src/sim/procedures/runtime';
import { validateLibrary } from '../../src/sim/procedures/validate';
import { PROCEDURES } from '../../src/plants/rbmk/procedures';
import { SCREENS } from '../../src/plants/rbmk/ui/screens';
import { createUnit2Model } from '../../src/plants/rbmk/sim';

const model = createUnit2Model();

describe('the procedure library', () => {
  it('reads only real tags, points at real controls and screens, and every step can be reached', () => {
    const tags = new Set(model.tags.map((t) => t.id));
    const refs = new Set([...tags, ...model.inputs.map((i) => i.id)]);
    expect(validateLibrary(PROCEDURES, tags, refs, new Set(SCREENS.map((s) => s.id)))).toEqual([]);
  });

  it('is in the model metadata and can be worked through with commands', () => {
    const e = new SimEngine(model, 'power-100');
    e.command('fault.set', { id: 'LOOP', active: true });
    for (let i = 0; i < 20 * 30; i++) e.stepOnce();
    expect(e.readTags()['AZ5.ACTIVE']).toBe(true);
    const first = PROCEDURES.find((p) => p.kind === 'emergency')!;
    e.command('proc.enter', { id: first.id });
    const st = () => JSON.parse(String(e.readTags()['PROC.STATE'])) as { active: { id: string; current: string } | null };
    expect(st().active).toMatchObject({ id: first.id, current: first.steps[0]!.id });
    // The first step's live check agrees with the plant: the reactor is shut down.
    expect(evalCond(first.steps[0]!.cond!, e.readTags())).toBe(true);
    e.command('proc.mark', { result: 'yes' });
    const expected = nextStep(first, first.steps[0]!, 'yes')!;
    expect(st().active?.current).toBe(expected);
    // Saves keep the place.
    const snap = e.snapshot();
    const e2 = new SimEngine(model, 'power-100');
    e2.restore(snap);
    expect(JSON.parse(String(e2.readTags()['PROC.STATE'])).active.current).toBe(expected);
  });
});

describe('the 1986 test programme', () => {
  it('flags the conditions the night shift did not have: power and margin', () => {
    const e = new SimEngine(model, 'power-100');
    e.command('scenario.start', { id: 'april-1986' });
    for (let i = 0; i < 20 * 5; i++) e.stepOnce();
    const p = PROCEDURES.find((x) => x.id === 'TEST-1986')!;
    const t = e.readTags();
    const step = (id: string) => evalCond(p.steps.find((s) => s.id === id)!.cond!, t);
    expect(step('1')).toBe(false); // about 200 MW, not 700–1000
    expect(step('2')).toBe(false); // about 7 rods of margin
    expect(step('5')).toBe(false); // so the programme says: do not run the test
  });
});
