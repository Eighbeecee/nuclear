import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { SimHost } from '../../src/engine/host';
import type { Frame, FromSim } from '../../src/engine/protocol';
import type { SimEvent } from '../../src/engine/types';
import { createUnit1Model } from '../../src/plants/pwr/sim/unit1/index';
import { createUnit2Model } from '../../src/plants/rbmk/sim/index';
import { failedReading, withInstructor } from '../../src/sim/instructor/instructor';
import type { InstrState, Malfunction } from '../../src/sim/instructor/types';
import { createDemoModel } from '../fixtures/demoModel';

function pwr() {
  const engine = new SimEngine(withInstructor(createUnit1Model()), 'power-100');
  const events: SimEvent[] = [];
  const cmd = (name: string, args?: unknown) => events.push(...engine.command(name, args).events);
  const run = (s: number) => {
    engine.timeScale = 1;
    for (let k = 0; k < Math.round(s / engine.model.dt); k++) events.push(...engine.stepOnce());
  };
  const instr = () => (engine.state as { instr?: InstrState }).instr!;
  return { engine, events, cmd, run, instr, tags: () => engine.readTags({}) };
}

describe('instrument failures', () => {
  it('fails an indication high while the plant carries on with the true value', () => {
    const p = pwr();
    const before = Number(p.tags()['PZR.PRESS']);
    p.cmd('instr.add', { kind: 'instrument', tag: 'PZR.PRESS', mode: 'high', severity: 100, ramp: 10 });
    p.run(5);
    const half = Number(p.tags()['PZR.PRESS']);
    expect(half).toBeGreaterThan(before + 0.5);
    expect(half).toBeLessThan(17.5 - 0.5);
    p.run(10);
    const t = p.tags();
    expect(t['PZR.PRESS']).toBeCloseTo(17.5, 3);
    const st = JSON.parse(String(t['INSTR.STATE'])) as { truths: Record<string, number> };
    expect(st.truths['PZR.PRESS']).toBeCloseTo(before, 0);
    // The plant did not react: no trip on a lying gauge.
    expect(t['RPS.TRIPPED'] ?? false).toBe(false);
    // Every message is the instructor's.
    expect(p.events.filter((e) => e.kind === 'message' && /Instructor/.test(e.text)).every((e) => e.kind === 'message' && e.private)).toBe(true);

    p.cmd('instr.remove', { id: 'm1' });
    expect(Number(p.tags()['PZR.PRESS'])).toBeCloseTo(st.truths['PZR.PRESS']!, 1);
  });

  it('computes each failure mode', () => {
    const def = { id: 'X', label: 'X', group: 'G', min: 0, max: 200 };
    const m = (mode: Malfunction['mode'], severity: number, extra: Partial<Malfunction> = {}): Malfunction => ({
      id: 'm1', kind: 'instrument', tag: 'X', mode, severity, trigger: { type: 'manual' }, status: 'active', armedAt: 0, activeAt: 0, value0: 100, ...extra,
    });
    expect(failedReading(m('high', 50), 100, 10, def)).toBeCloseTo(150);
    expect(failedReading(m('low', 100), 100, 10, def)).toBeCloseTo(0);
    expect(failedReading(m('asis', 0), 140, 10, def)).toBe(100);
    expect(failedReading(m('drift', 2), 100, 120, def)).toBeCloseTo(108); // 2 % of 200 per minute, two minutes
    expect(failedReading(m('drift', -2), 100, 60, def)).toBeCloseTo(96);
    expect(failedReading(m('high', 100, { ramp: 100 }), 100, 50, def)).toBeCloseTo(150);
    const noisy = [0, 1, 2, 3, 4, 5].map((s) => failedReading(m('noise', 5), 100, s, def));
    expect(noisy.every((v) => Math.abs(v - 100) <= 10)).toBe(true);
    expect(new Set(noisy.map((v) => v.toFixed(4))).size).toBeGreaterThan(3);
    // Repeatable: the model stays deterministic.
    expect(failedReading(m('noise', 5), 100, 3, def)).toBe(noisy[3]);
  });

  it('refuses a second failure on the same indication and unknown tags', () => {
    const p = pwr();
    p.cmd('instr.add', { kind: 'instrument', tag: 'PZR.PRESS', mode: 'asis' });
    expect(() => p.cmd('instr.add', { kind: 'instrument', tag: 'PZR.PRESS', mode: 'low' })).toThrow(/already/);
    expect(() => p.cmd('instr.add', { kind: 'instrument', tag: 'NOPE', mode: 'low' })).toThrow(/Unknown indication/);
    expect(() => p.cmd('instr.add', { kind: 'instrument', tag: 'PZR.PRESS', mode: 'sideways' })).toThrow(/mode/);
  });
});

describe('malfunctions', () => {
  it('waits for a time, then injects the plant fault quietly, and clears it on removal', () => {
    const p = pwr();
    p.cmd('instr.add', { kind: 'fault', fault: 'RCP1_TRIP', trigger: { type: 'time', at: 3 }, note: 'Watch for the loop 1 flow' });
    expect(p.instr().mal[0]!.status).toBe('armed');
    p.run(2);
    expect(p.tags()['FAULT.RCP1_TRIP']).toBe(false);
    p.run(2);
    expect(p.instr().mal[0]!.status).toBe('active');
    expect(p.tags()['FAULT.RCP1_TRIP']).toBe(true);
    const faultMsg = p.events.find((e) => e.kind === 'message' && /Fault injected/.test(e.text));
    expect(faultMsg).toMatchObject({ private: true });
    p.cmd('instr.remove', { id: 'm1' });
    expect(p.tags()['FAULT.RCP1_TRIP']).toBe(false);
    expect(p.instr().mal[0]!.status).toBe('removed');
  });

  it('fires on a condition, after its delay', () => {
    const p = pwr();
    const power = Number(p.tags()['CORE.POWER.THERMAL.PCT']);
    p.cmd('instr.add', { kind: 'fault', fault: 'PORV_STUCK', trigger: { type: 'cond', cond: { tag: 'CORE.POWER.THERMAL.PCT', op: '>', value: power - 20 } }, delay: 5 });
    p.run(1.5);
    expect(p.instr().mal[0]!.status).toBe('pending');
    p.run(3);
    expect(p.tags()['FAULT.PORV_STUCK']).toBe(false);
    p.run(2);
    expect(p.tags()['FAULT.PORV_STUCK']).toBe(true);
  });

  it('waits for the instructor on a manual trigger, and can be cancelled', () => {
    const p = pwr();
    p.cmd('instr.add', { kind: 'fault', fault: 'SBLOCA', trigger: { type: 'manual' } });
    p.cmd('instr.add', { kind: 'fault', fault: 'ROD_DROP', trigger: { type: 'manual' } });
    p.run(5);
    expect(p.tags()['FAULT.SBLOCA']).toBe(false);
    p.cmd('instr.fire', { id: 'm1' });
    expect(p.tags()['FAULT.SBLOCA']).toBe(true);
    expect(() => p.cmd('instr.fire', { id: 'm1' })).toThrow(/not waiting/);
    p.cmd('instr.remove', { id: 'm2' });
    expect(p.instr().log.at(-1)!.text).toMatch(/cancelled/);
    p.cmd('instr.clearAll');
    expect(p.tags()['FAULT.SBLOCA']).toBe(false);
    p.cmd('instr.note', { text: 'Crew entered E-0 promptly' });
    expect(p.instr().log.at(-1)!.text).toBe('Crew entered E-0 promptly');
  });

  it('never repeats a one-shot fault on removal', () => {
    const p = pwr();
    p.cmd('instr.add', { kind: 'fault', fault: 'TURBINE_TRIP' });
    p.run(1);
    const trips = () => p.events.filter((e) => e.kind === 'message' && /TURBINE TRIP/.test(e.text)).length;
    const n = trips();
    expect(n).toBe(1);
    p.cmd('instr.remove', { id: 'm1' });
    p.run(1);
    expect(trips()).toBe(n);
  });

  it('works the same on Unit 2', () => {
    const engine = new SimEngine(withInstructor(createUnit2Model()), 'power-100');
    const faults = (engine.model.extras!() as { faults: { id: string }[] }).faults;
    engine.command('instr.add', { kind: 'fault', fault: faults[0]!.id });
    expect(engine.readTags({})[`FAULT.${faults[0]!.id}`]).toBe(true);
    engine.command('instr.add', { kind: 'instrument', tag: 'DRUM.1.LEVEL', mode: 'low', severity: 100 });
    engine.stepOnce();
    expect(engine.readTags({})['DRUM.1.LEVEL']).toBeCloseTo(0, 3);
  });

  it('is saved with the plant and survives a save and load', () => {
    const p = pwr();
    p.cmd('instr.add', { kind: 'instrument', tag: 'PZR.PRESS', mode: 'low', severity: 100 });
    const snap = p.engine.snapshot();
    p.cmd('instr.clearAll');
    p.engine.restore(snap);
    expect(p.tags()['PZR.PRESS']).toBeCloseTo(0, 3);
  });
});

describe('snapshots and backtrack', () => {
  function host() {
    const msgs: FromSim[] = [];
    const h = new SimHost(withInstructor(createDemoModel()), 'hot-standby', (m) => msgs.push(m), { snapshotEvery: 10, snapshotKeep: 3 });
    const frames = () => msgs.flatMap((m) => (m.type === 'frame' ? [m.frame] : []));
    const errors = () => msgs.flatMap((m) => (m.type === 'error' ? [m.message] : []));
    return { h, frames, errors, last: (): Frame => frames().at(-1)! };
  }

  it('takes one at the start and then every interval, keeping the latest few', () => {
    const t = host();
    t.h.sendFrame();
    expect(t.last().snapshots).toEqual([0]);
    t.h.engine.timeScale = 20;
    for (let k = 0; k <= 20; k++) t.h.tick(250 * k); // 5 simulated seconds a tick: about 100 s
    const snaps = t.last().snapshots!;
    expect(snaps.length).toBe(3);
    expect(snaps.every((s) => Math.abs(s % 10) < 1e-6)).toBe(true);
    expect(snaps.at(-1)!).toBeGreaterThanOrEqual(90);
  });

  it('goes back to a snapshot, keeping freeze, and drops the later ones', () => {
    const t = host();
    t.h.engine.timeScale = 20;
    for (let k = 0; k <= 5; k++) t.h.tick(250 * k); // 25 simulated seconds
    t.h.handle({ type: 'setPaused', paused: true });
    expect(t.last().snapshots).toEqual([0, 10, 20]);
    t.h.handle({ type: 'backtrack', simTime: 10 });
    const f = t.last();
    expect(f.simTime).toBeCloseTo(10, 6);
    expect(f.paused).toBe(true);
    expect(f.snapshots).toEqual([0, 10]);
    expect(f.events.some((e) => e.kind === 'message' && e.private && /Backtracked/.test(e.text))).toBe(true);
    // The abandoned future's snapshot is gone.
    t.h.handle({ type: 'backtrack', simTime: 20 });
    expect(t.errors().at(-1)).toMatch(/no longer kept/);
  });

  it('takes one on request', () => {
    const t = host();
    t.h.handle({ type: 'step' });
    t.h.handle({ type: 'snapshot' });
    expect(t.last().snapshots!.length).toBe(2);
  });
});
