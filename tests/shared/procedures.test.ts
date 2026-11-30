import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../src/engine/types';
import { evalCond } from '../../src/sim/procedures/evaluate';
import { newProcState, procedureCommand, procSummary } from '../../src/sim/procedures/runtime';
import type { Procedure } from '../../src/sim/procedures/types';
import { validateLibrary } from '../../src/sim/procedures/validate';

const LIB: Procedure[] = [
  {
    id: 'A',
    title: 'A',
    kind: 'abnormal',
    summary: '',
    steps: [
      { id: '1', kind: 'action', text: 'do' },
      { id: '2', kind: 'check', text: 'check', cond: { tag: 'X', op: '>', value: 1 }, rno: 'fix', no: '2a' },
      { id: '3', kind: 'decision', text: 'q', cond: { tag: 'Y', op: '==', value: true }, yes: '4', no: '5' },
      { id: '2a', kind: 'action', text: 'rno path', next: '3' },
      { id: '4', kind: 'transition', text: 'go', to: { procedure: 'B', step: '2' } },
      { id: '5', kind: 'end', text: 'done' },
    ],
  },
  { id: 'B', title: 'B', kind: 'normal', summary: '', steps: [{ id: '1', kind: 'note', text: 'n' }, { id: '2', kind: 'end', text: 'end' }] },
];

function run(cmds: [string, unknown?][]) {
  const s = newProcState();
  const ev: SimEvent[] = [];
  cmds.forEach(([name, args], i) => procedureCommand(s, LIB, name, args, i, (e) => ev.push(e)));
  return { s, ev };
}

describe('procedure placekeeping', () => {
  it('follows the steps by the results marked', () => {
    const { s } = run([['proc.enter', { id: 'A' }], ['proc.mark'], ['proc.mark', { result: 'no' }]]);
    expect(s.active?.current).toBe('2a');
    const r = run([['proc.enter', { id: 'A' }], ['proc.mark'], ['proc.mark', { result: 'yes' }], ['proc.mark', { result: 'no' }]]);
    expect(r.s.active?.current).toBe('5');
    procedureCommand(r.s, LIB, 'proc.mark', {}, 9, () => undefined);
    expect(r.s.active).toBeNull();
    expect(r.s.record.at(-1)?.what).toBe('complete');
  });

  it('transitions to another procedure at the named step', () => {
    const { s, ev } = run([['proc.enter', { id: 'A', step: '3' }], ['proc.mark', { result: 'yes' }], ['proc.mark']]);
    expect(s.active).toMatchObject({ id: 'B', current: '2' });
    expect(ev.map((e) => (e.kind === 'message' ? e.text : '')).at(-1)).toMatch(/Procedure B entered/);
  });

  it('undoes, jumps and leaves; rejects unknown procedures and steps', () => {
    const { s } = run([['proc.enter', { id: 'A' }], ['proc.mark'], ['proc.back']]);
    expect(s.active?.current).toBe('1');
    expect(s.active?.path).toEqual([]);
    procedureCommand(s, LIB, 'proc.goto', { step: '5' }, 5, () => undefined);
    expect(s.active?.current).toBe('5');
    expect(() => procedureCommand(s, LIB, 'proc.goto', { step: '99' }, 6, () => undefined)).toThrow(/no step/);
    procedureCommand(s, LIB, 'proc.exit', {}, 7, () => undefined);
    expect(s.active).toBeNull();
    expect(() => procedureCommand(s, LIB, 'proc.enter', { id: 'Z' }, 8, () => undefined)).toThrow(/Unknown procedure/);
    expect(() => procedureCommand(newProcState(), LIB, 'proc.mark', {}, 0, () => undefined)).toThrow(/No procedure/);
    expect(procedureCommand(s, LIB, 'rods.clear', {}, 0, () => undefined)).toBe(false);
    expect(JSON.parse(procSummary(s)).record.length).toBeGreaterThan(3);
  });
});

describe('conditions', () => {
  it('evaluate against tags, with unknown for missing tags', () => {
    const t = { X: 2, Y: true, S: 'Auto' };
    expect(evalCond({ tag: 'X', op: '>', value: 1 }, t)).toBe(true);
    expect(evalCond({ tag: 'Y', op: '==', value: true }, t)).toBe(true);
    expect(evalCond({ tag: 'S', op: '==', value: 'Manual' }, t)).toBe(false);
    expect(evalCond({ all: [{ tag: 'X', op: '>', value: 1 }, { tag: 'Q', op: '>', value: 1 }] }, t)).toBeUndefined();
    expect(evalCond({ any: [{ tag: 'X', op: '>', value: 1 }, { tag: 'Q', op: '>', value: 1 }] }, t)).toBe(true);
    expect(evalCond({ not: { tag: 'X', op: '<', value: 1 } }, t)).toBe(true);
  });
});

describe('library validation', () => {
  it('passes a sound library and catches the usual mistakes', () => {
    expect(validateLibrary(LIB, new Set(['X', 'Y']), new Set(), new Set())).toEqual([]);
    const bad: Procedure[] = [
      {
        id: 'C',
        title: 'C',
        kind: 'normal',
        summary: '',
        steps: [
          { id: '1', kind: 'check', text: 'c', cond: { tag: 'NOPE', op: '>', value: 0 } },
          { id: '2', kind: 'action', text: 'a', next: '9' },
          { id: '3', kind: 'note', text: 'orphan' },
          { id: '4', kind: 'transition', text: 't', to: { procedure: 'Z' } },
        ],
      },
    ];
    const p = validateLibrary(bad, new Set(), new Set(), new Set()).join('\n');
    expect(p).toMatch(/unknown tag NOPE/);
    expect(p).toMatch(/missing step 9/);
    expect(p).toMatch(/needs a response not obtained/);
    expect(p).toMatch(/unknown procedure Z/);
    expect(p).toMatch(/step 3 cannot be reached/);
  });
});

describe('marks against the plant', () => {
  it('records the live condition at each mark, and flags a mark the plant contradicted', () => {
    const s = newProcState();
    let x = 0;
    const tags = () => ({ X: x, Y: true });
    procedureCommand(s, LIB, 'proc.enter', { id: 'A' }, 0, () => undefined, tags);
    procedureCommand(s, LIB, 'proc.mark', {}, 1, () => undefined, tags);
    // Step 2 checks X > 1, but X is 0: marking it "as expected" is against the plant.
    procedureCommand(s, LIB, 'proc.mark', { result: 'yes' }, 2, () => undefined, tags);
    expect(s.active?.path.at(-1)).toMatchObject({ step: '2', live: false, disagreed: true });
    x = 5;
    procedureCommand(s, LIB, 'proc.mark', { result: 'yes' }, 3, () => undefined, tags);
    expect(s.active?.path.at(-1)).toMatchObject({ step: '3', live: true, disagreed: false });
    expect(s.record.filter((r) => r.disagreed).map((r) => r.step)).toEqual(['2']);
  });

  it('tells scenarios whether a procedure was entered', async () => {
    const { procedureEntered } = await import('../../src/sim/procedures/runtime');
    const s = newProcState();
    procedureCommand(s, LIB, 'proc.enter', { id: 'B' }, 0, () => undefined);
    procedureCommand(s, LIB, 'proc.exit', {}, 1, () => undefined);
    const tags = { 'PROC.STATE': procSummary(s) };
    expect(procedureEntered(tags, ['B'])).toBe(true);
    expect(procedureEntered(tags, ['A'])).toBe(false);
  });
});
