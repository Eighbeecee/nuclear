import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { SimHub } from '../../src/engine/hub';
import type { FromSim } from '../../src/engine/protocol';
import type { SimEvent } from '../../src/engine/types';
import { PWR_INSTRUCTOR } from '../../src/plants/pwr/instructor';
import { PROCEDURES as PWR_PROCS } from '../../src/plants/pwr/procedures';
import { createUnit1Model } from '../../src/plants/pwr/sim/unit1/index';
import { RBMK_INSTRUCTOR } from '../../src/plants/rbmk/instructor';
import { PROCEDURES as RBMK_PROCS } from '../../src/plants/rbmk/procedures';
import { createUnit2Model } from '../../src/plants/rbmk/sim/index';
import { condTags } from '../../src/sim/procedures/evaluate';
import { buildDebrief, debriefText } from '../../src/sim/instructor/debrief';
import { timePoints } from '../../src/sim/instructor/grade';
import { withInstructor } from '../../src/sim/instructor/instructor';
import type { InstrState, InstructorPlant } from '../../src/sim/instructor/types';
import { createDemoModel } from '../fixtures/demoModel';

function rig(model: ReturnType<typeof createUnit1Model> | ReturnType<typeof createUnit2Model>, plant: InstructorPlant) {
  const engine = new SimEngine(withInstructor(model as never, plant), 'power-100') as SimEngine<unknown>;
  const events: SimEvent[] = [];
  const cmd = (name: string, args?: unknown) => events.push(...engine.command(name, args).events);
  const runTo = (t: number) => {
    while (engine.simTime < t - 1e-9) events.push(...engine.stepOnce());
  };
  const press = (id: string) => {
    engine.setInput(id, true);
    events.push(...engine.stepOnce());
    engine.setInput(id, false);
  };
  const st = () => (engine.state as { instr: InstrState }).instr;
  const summary = () => JSON.parse(String(engine.readTags({})['INSTR.STATE'])) as Record<string, unknown>;
  const said = (re: RegExp) => events.some((e) => e.kind === 'message' && re.test(e.text));
  return { engine, events, cmd, runTo, press, st, summary, said };
}

describe('lesson plans are sound', () => {
  for (const [name, plant, model, procs] of [
    ['Unit 1', PWR_INSTRUCTOR, createUnit1Model(), PWR_PROCS],
    ['Unit 2', RBMK_INSTRUCTOR, createUnit2Model(), RBMK_PROCS],
  ] as const) {
    it(`${name}: lessons, field actions and practice name real faults, tags, controls and procedures`, () => {
      const faults = new Set((model.extras!() as { faults: { id: string }[] }).faults.map((f) => f.id));
      const tags = new Set(model.tags.map((t) => t.id));
      const inputs = new Set(model.inputs.map((i) => i.id));
      const procIds = new Set(procs.map((p) => p.id));
      for (const l of plant.lessons!) {
        const refs = new Set(l.malfunctions.map((m) => m.ref).filter(Boolean));
        for (const m of l.malfunctions) {
          if (m.kind === 'fault') expect(faults, `${l.id}: ${m.fault}`).toContain(m.fault);
          else expect(tags, `${l.id}: ${m.tag}`).toContain(m.tag);
        }
        for (const t of l.criticalTasks) {
          if ('after' in t.start) expect(refs, `${l.id}/${t.id}`).toContain(t.start.after);
          else for (const id of condTags(t.start)) expect(tags).toContain(id);
          for (const c of [t.done, t.fail]) if (c) for (const id of condTags(c)) expect(tags, `${l.id}/${t.id}`).toContain(id);
        }
        for (const p of l.diagnosis?.procedures ?? []) expect(procIds).toContain(p);
        if (l.diagnosis?.after) expect(refs).toContain(l.diagnosis.after);
      }
      for (const r of plant.remote!) {
        if ('clearFault' in r.action) expect(faults, r.id).toContain(r.action.clearFault);
        else expect(inputs, r.id).toContain(r.action.input);
      }
      for (const t of plant.practiceTags!) expect(tags).toContain(t);
      for (const [f, ps] of Object.entries(plant.faultProcedures!)) {
        expect(faults).toContain(f);
        for (const p of ps) expect(procIds).toContain(p);
      }
    });
  }
});

describe('a lesson run', () => {
  it('Unit 1 small LOCA: a good crew meets the critical tasks and scores well', () => {
    const r = rig(createUnit1Model(), PWR_INSTRUCTOR);
    r.cmd('instr.lesson.start', { id: 'pwr-sbloca' });
    expect(r.engine.simTime).toBe(0);
    expect(r.said(/^Lesson: Small-break LOCA/)).toBe(true);
    // The briefing is public; the instructor's line is private.
    expect(r.events.find((e) => e.kind === 'message' && /^Lesson:/.test(e.text))).not.toHaveProperty('private');
    r.runTo(125);
    expect(r.st().mal[0]!.status).toBe('active');
    expect(r.st().lesson!.tasks.find((t) => t.id === 'trip')!.status).toBe('running');
    r.runTo(170);
    r.press('RPS.MANUAL_TRIP');
    r.cmd('proc.enter', { id: 'E-0' });
    r.runTo(180);
    r.press('ESF.SI.MANUAL');
    r.runTo(200);
    const tasks = r.st().lesson!.tasks;
    expect(tasks.find((t) => t.id === 'trip')).toMatchObject({ status: 'met' });
    expect(tasks.find((t) => t.id === 'si')).toMatchObject({ status: 'met' });
    r.cmd('instr.lesson.end');
    const g = r.st().lesson!.grade!;
    expect(g.lines.find((l) => l.label === 'Diagnosis')!.points).toBe(20);
    expect(g.score).toBeGreaterThanOrEqual(80);
    // The timeline has the instructor's start, the tasks and the plant's messages.
    const kinds = new Set(r.st().timeline!.map((e) => e.kind));
    expect(kinds).toContain('instructor');
    expect(kinds).toContain('task');
  });

  it('Unit 1: a crew that does nothing misses the trip task, and a manual task waits for the instructor', () => {
    const r = rig(createUnit1Model(), PWR_INSTRUCTOR);
    r.cmd('instr.lesson.start', { id: 'pwr-rcp-gauge' });
    r.runTo(245);
    const gauge = () => r.st().lesson!.tasks.find((t) => t.id === 'gauge')!;
    expect(gauge().status).toBe('running');
    // The frozen gauge: after the trip, the indication stays put.
    const tags = r.engine.readTags({});
    expect(JSON.parse(String(tags['INSTR.STATE'])).truths['PZR.PRESS']).not.toBeCloseTo(Number(tags['PZR.PRESS']), 2);
    r.cmd('instr.lesson.task', { id: 'gauge', met: true });
    expect(gauge().status).toBe('met');
    r.cmd('instr.lesson.end');
    const g = r.st().lesson!.grade!;
    expect(g.lines.find((l) => l.label.includes('frozen'))!.points).toBe(20);
    expect(g.lines.find((l) => l.label === 'Diagnosis')!.points).toBe(0);
    expect(() => r.cmd('instr.lesson.end')).toThrow(/No lesson/);
  });

  it('Unit 2 loss of feed: AZ-5 before the automatic trip meets the first task', () => {
    const r = rig(createUnit2Model(), RBMK_INSTRUCTOR);
    r.cmd('instr.lesson.start', { id: 'rbmk-feed' });
    r.runTo(135);
    r.press('AZ5.MANUAL');
    r.runTo(140);
    expect(r.st().lesson!.tasks.find((t) => t.id === 'az5')!.status).toBe('met');
    // An early AZ-5 can keep the level from ever falling below 15 %: that task is then never needed.
    expect(r.st().lesson!.tasks.find((t) => t.id === 'level')!.status).not.toBe('missed');
  });
});

describe('the field operators', () => {
  it('take a request, carry out a local action after its delay, and report to the crew', () => {
    const r = rig(createUnit1Model(), PWR_INSTRUCTOR);
    r.cmd('instr.add', { kind: 'fault', fault: 'RCP1_TRIP' });
    r.cmd('field.request', { text: 'Check the RCP 1 breaker', who: 'Anna' });
    expect(r.said(/^To the field from Anna: Check the RCP 1 breaker/)).toBe(true);
    const req = r.st().requests![0]!;
    r.cmd('instr.remote', { fn: 'rcp1-breaker', delay: 5, request: req.id });
    expect(r.said(/^Field operator: on the way/)).toBe(true);
    expect(r.st().requests![0]!.answered).toBe(true);
    r.runTo(3);
    expect(r.engine.readTags({})['FAULT.RCP1_TRIP']).toBe(true);
    r.runTo(6);
    expect(r.engine.readTags({})['FAULT.RCP1_TRIP']).toBe(false);
    expect(r.st().mal[0]!.status).toBe('removed');
    expect(r.said(/^Field operator: RCP 1 breaker reset/)).toBe(true);
    // An action on a control.
    r.cmd('instr.remote', { fn: 'block', delay: 0 });
    expect(r.engine.inputs['PZR.BLOCK']).toBe(false);
    r.cmd('instr.field.say', { text: 'Smell of burning near the RCP 1 switchgear' });
    expect(r.said(/^Field operator: Smell of burning/)).toBe(true);
    expect(r.st().timeline!.filter((e) => e.kind === 'field').length).toBe(5);
  });
});

describe('solo hidden-fault practice', () => {
  it('hides the fault until it is diagnosed, then grades the diagnosis', () => {
    const r = rig(createUnit1Model(), PWR_INSTRUCTOR);
    r.cmd('instr.practice.start', { seed: 7, from: 10, to: 20, instruments: false });
    expect(r.said(/^Practice: something will go wrong/)).toBe(true);
    const s0 = r.summary();
    expect(s0.mal).toEqual([]);
    expect(JSON.stringify(s0)).not.toContain(r.st().practice!.answer!);
    expect(r.events.filter((e) => e.kind === 'message' && e.private)).toEqual([]);
    r.runTo(25);
    expect(r.st().practice!.status).toBe('running');
    // Still hidden, and the plant's "Fault injected" message is swallowed.
    expect(JSON.stringify(r.summary())).not.toContain(`"fault":"${r.st().practice!.answer}"`);
    expect(r.said(/Fault injected/)).toBe(false);
    r.runTo(60);
    r.cmd('instr.practice.diagnose', { guess: r.st().practice!.answer });
    const p = r.st().practice!;
    expect(p.status).toBe('ended');
    expect(p.correct).toBe(true);
    expect(p.grade!.lines[0]!.points).toBe(40);
    expect(p.grade!.lines[1]!.points).toBe(20); // diagnosed well within two minutes
    expect(r.summary().practice).toMatchObject({ status: 'ended', correct: true });
    expect(r.said(/^Practice over: it was .*\(right\)/)).toBe(true);
  });

  it('a wrong guess, or one before the fault happened, scores no diagnosis points', () => {
    const r = rig(createUnit2Model(), RBMK_INSTRUCTOR);
    r.cmd('instr.practice.start', { seed: 3, from: 100, to: 200 });
    r.runTo(5);
    r.cmd('instr.practice.diagnose', { guess: r.st().practice!.answer });
    expect(r.st().practice!.correct).toBe(false);
    expect(r.st().mal[0]!.status).toBe('removed');
    expect(r.st().practice!.grade!.score).toBe(0);
    expect(() => r.cmd('instr.practice.end')).toThrow(/No practice/);
    r.cmd('instr.practice.start', { seed: 4, from: 1, to: 2 });
    r.runTo(10);
    r.cmd('instr.practice.end');
    expect(r.st().practice!.guess).toBeUndefined();
    expect(r.st().practice!.grade!.lines[0]!.detail).toMatch(/No diagnosis/);
  });

  it('chooses from the faults and practice indications, repeatably for a seed', () => {
    const pick = (seed: number) => {
      const r = rig(createUnit1Model(), PWR_INSTRUCTOR);
      r.cmd('instr.practice.start', { seed });
      return r.st().practice!.answer!;
    };
    const answers = new Set(Array.from({ length: 24 }, (_, k) => pick(k + 1)));
    expect(pick(5)).toBe(pick(5));
    expect(answers.size).toBeGreaterThan(6);
    expect([...answers].every((a) => a.startsWith('tag:') || !['TURBINE_TRIP'].includes(a))).toBe(true);
  });
});

describe('the debrief timeline', () => {
  it('merges the timeline and the procedure record on one time axis, and writes a text file', () => {
    const entries = buildDebrief(
      [
        { t: 10, kind: 'instructor', text: 'in effect: SBLOCA' },
        { t: 30, kind: 'crew', who: 'Anna', text: 'Reactor trip' },
        { t: 31, kind: 'plant', text: 'REACTOR TRIP: manual' },
      ],
      [
        { t: 40, procedure: 'E-0', what: 'enter' },
        { t: 55, procedure: 'E-0', step: '1', what: 'mark', result: 'done', live: false, disagreed: true },
      ],
    );
    expect(entries.map((e) => e.kind)).toEqual(['instructor', 'crew', 'plant', 'procedure', 'procedure']);
    expect(entries[4]!.text).toMatch(/E-0 step 1 marked \(done\) — the plant showed otherwise/);
    expect(buildDebrief(entries.filter((e) => e.kind !== 'procedure') as never, [], { instructor: false }).map((e) => e.kind)).toEqual(['crew', 'plant']);
    const text = debriefText(entries, { title: 'Debrief: test', plant: 'Unit 1', grade: { score: 75, lines: [{ label: 'Diagnosis', detail: 'E-0 in 0:30', points: 15, max: 20 }] } });
    expect(text).toContain('Score: 75 %');
    expect(text).toContain('0:00:30  Crew actions    Anna: Reactor trip');
    expect(text.trim().split('\n').length).toBe(11);
  });

  it('records named and unnamed actions and plant messages, but not private ones', () => {
    const hub = new SimHub(withInstructor(createDemoModel()) as never, 'hot-standby') as SimHub<unknown>;
    const msgs: FromSim[] = [];
    const anna = { postMessage: (m: FromSim) => msgs.push(m) };
    const solo = { postMessage: () => undefined };
    hub.connect(anna);
    hub.connect(solo);
    hub.handle(anna, { type: 'identify', name: 'Anna' });
    hub.handle(anna, { type: 'command', name: 'instr.note', args: { text: 'start' } });
    hub.handle(anna, { type: 'setInput', id: 'DEMO.PUMP.RUN', value: true });
    hub.handle(solo, { type: 'setInput', id: 'DEMO.PUMP.RUN', value: false });
    hub.handle(anna, { type: 'command', name: 'field.request', args: { text: 'Walk down the pump' } });
    const tl = (hub.host.engine.state as { instr: InstrState }).instr.timeline!;
    expect(tl).toContainEqual(expect.objectContaining({ kind: 'crew', who: 'Anna', text: 'Pump run: on' }));
    expect(tl).toContainEqual(expect.objectContaining({ kind: 'crew', text: 'Pump run: off' }));
    expect(tl.find((e) => e.text === 'Pump run: off')!.who).toBeUndefined();
    expect(tl).toContainEqual(expect.objectContaining({ kind: 'plant', text: 'To the field from Anna: Walk down the pump' }));
    expect(tl.filter((e) => /^Instructor:/.test(e.text))).toEqual([]);
    expect(tl.filter((e) => e.kind === 'instructor').map((e) => e.text)).toEqual(['start']);
  });

  it('scores time linearly between good and bad', () => {
    expect(timePoints(60, 120, 900, 20)).toBe(20);
    expect(timePoints(510, 120, 900, 20)).toBe(10);
    expect(timePoints(1000, 120, 900, 20)).toBe(0);
  });
});
