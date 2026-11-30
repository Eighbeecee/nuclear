import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { evalCond } from '../../src/sim/procedures/evaluate';
import { nextStep } from '../../src/sim/procedures/runtime';
import { validateLibrary } from '../../src/sim/procedures/validate';
import { PROCEDURES } from '../../src/plants/pwr/procedures';
import { SCREENS } from '../../src/plants/pwr/ui/screens';
import { createUnit1Model } from '../../src/plants/pwr/sim/unit1';

const model = createUnit1Model();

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
    expect(e.readTags()['RPS.TRIPPED']).toBe(true);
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

describe('critical safety functions', () => {
  it('are not monitored at power, and green after a clean trip', () => {
    const e = new SimEngine(model, 'power-100');
    expect(e.readTags()['CSF.SUBCRIT']).toBe(-1);
    e.command('fault.set', { id: 'TURBINE_TRIP', active: true });
    for (let i = 0; i < 20 * 120; i++) e.stepOnce();
    const t = e.readTags();
    expect(t['CSF.SUBCRIT']).toBe(0);
    expect(t['CSF.CORE_COOLING']).toBe(0);
    expect(t['CSF.INTEGRITY']).toBe(0);
  });

  it('heat sink goes red when both steam generators dry out without feed', () => {
    const e = new SimEngine(model, 'power-100');
    e.command('fault.set', { id: 'MFW_LOSS', active: true });
    e.command('fault.set', { id: 'AFW_FAIL', active: true });
    let worst = 0;
    for (let i = 0; i < 20 * 900 && worst < 3; i++) {
      e.stepOnce();
      if (i % 20 === 0) worst = Math.max(worst, Number(e.readTags()['CSF.HEAT_SINK']));
    }
    expect(worst).toBe(3);
  });
});
