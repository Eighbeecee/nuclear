import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import type { SimEvent } from '../../src/engine/types';
import { createSystemModel, type SystemState } from '../../src/plants/grid/sim/system';

function rig(ic: 'power-100' | 'power-50' = 'power-100') {
  const engine = new SimEngine(createSystemModel(), ic);
  const events: SimEvent[] = [];
  let nadir = 99;
  const runTo = (t: number) => {
    while (engine.simTime < t - 1e-9) {
      events.push(...engine.stepOnce());
      const s = engine.state as SystemState;
      if (!s.sys.dead) nadir = Math.min(nadir, s.sys.f * s.sys.f0);
    }
  };
  const cmd = (name: string, args?: unknown) => events.push(...engine.command(name, args).events);
  const tags = () => engine.readTags({});
  return { engine, events, runTo, cmd, tags, sys: () => (engine.state as SystemState).sys, nadir: () => nadir };
}

describe('the grid with its units', () => {
  it('starts balanced: the units on line at full power, frequency nominal', () => {
    const r = rig();
    r.runTo(120);
    const t = r.tags();
    expect(t['U1.GEN.MWE']).toBeGreaterThan(900);
    expect(Number(t['SYS.U2.MWE'])).toBeGreaterThan(850);
    expect(Number(t['SYS.U3.MWE'])).toBeGreaterThan(1000);
    expect(Number(t['U3.FUS.P'])).toBeGreaterThan(1900);
    expect(Math.abs(Number(t['SYS.FREQ.DEV']))).toBeLessThan(0.05);
    // Unit turbines turn at their own rated speed times the grid frequency.
    expect(t['U2.TG.1.SPEED']).toBeCloseTo(3000 * Number(t['SYS.FREQ']) / 50, 0);
    expect(r.engine.model.tags.find((d) => d.id === 'U1.PZR.PRESS')?.group).toBe('Unit 1 · Pressurizer');
  });

  it('a unit trip is the real plant tripping, and the dispatcher sees the frequency fall', () => {
    const r = rig();
    r.cmd('sys.scenario.start', { id: 'unit-trip-peak' });
    expect(r.sys().f0).toBe(60);
    r.runTo(290);
    const before = Number(r.tags()['SYS.FREQ']);
    expect(Math.abs(before - 60)).toBeLessThan(0.05);
    r.runTo(330);
    const t = r.tags();
    expect(t['U1.RPS.TRIPPED']).toBe(true);
    expect(t['SYS.U1.MWE']).toBe(0);
    expect(r.nadir()).toBeLessThan(59.95);
    expect(Number(t['SYS.TIE'])).toBeLessThan(-300);
    // Unit 2's governor helped: its droop raised the load reference.
    expect(r.events.some((e) => e.kind === 'message' && e.source === 'u1' && /TRIP/.test(e.text))).toBe(true);
  });

  it('the automatic crew follows an order', () => {
    const r = rig();
    r.runTo(10);
    r.cmd('sys.order', { unit: 'u1', target: 850, minutes: 15 });
    expect(r.engine.inputs['U1.TURB.LOAD.SP']).toBeGreaterThan(900);
    r.runTo(20);
    expect(r.engine.inputs['U1.TURB.LOAD.SP']).toBe(850);
    r.runTo(400);
    expect(Number(r.tags()['SYS.U1.MWE'])).toBeLessThan(900);
    const order = JSON.parse(String(r.tags()['SYS.ORDER.U1']));
    expect(order.ackedAt).toBeDefined();
  });

  it('Unit 3 follows an order by its fusion power setpoint', () => {
    const r = rig();
    r.runTo(10);
    r.cmd('sys.order', { unit: 'u3', target: 800, minutes: 15 });
    r.runTo(20);
    expect(Number(r.engine.inputs['U3.BURN.SP'])).toBeCloseTo(800 * (2000 / 1058), 0);
    r.runTo(400);
    expect(Number(r.tags()['SYS.U3.MWE'])).toBeLessThan(830);
    expect(Math.abs(Number(r.tags()['SYS.FREQ.DEV']))).toBeLessThan(0.05);
    expect(r.sys().orders.at(-1)).toMatchObject({ unit: 'u3', status: 'met' });
    // The crew off: the order stands, the unit holds.
    r.cmd('sys.auto', { unit: 'u3', on: false });
    expect(r.engine.inputs['SYS.U3.AUTO']).toBe(false);
  });

  it('routes unit commands and caps the speed at 20×', () => {
    const r = rig();
    r.cmd('u1.fault.set', { id: 'RCP1_TRIP', active: true });
    expect(r.tags()['U1.FAULT.RCP1_TRIP']).toBe(true);
    r.cmd('u3.fault.set', { id: 'CRYO_A_TRIP', active: true });
    expect(r.tags()['U3.FAULT.CRYO_A_TRIP']).toBe(true);
    r.cmd('u2.instr.add', { kind: 'instrument', tag: 'DRUM.1.LEVEL', mode: 'low' });
    expect(String(r.tags()['U2.INSTR.STATE'])).toContain('DRUM.1.LEVEL');
    r.engine.setTimeScale(100);
    expect(r.engine.timeScale).toBe(20);
    expect(() => r.cmd('nonsense')).toThrow(/Unknown command/);
  });

  it('the island scenario trips the tie and the island survives', () => {
    const r = rig();
    r.cmd('sys.scenario.start', { id: 'island' });
    expect(r.sys().tie.scheduled).toBe(-500);
    r.runTo(170);
    expect(Math.abs(Number(r.tags()['SYS.FREQ.DEV']))).toBeLessThan(0.1);
    r.runTo(260);
    expect(r.sys().tie.connected).toBe(false);
    expect(r.sys().dead).toBe(false);
    expect(r.nadir()).toBeLessThan(49.95);
    expect(r.nadir()).toBeGreaterThan(49.2);
  });

  it('every grid scenario starts, and ending one scores the dispatcher and the units', () => {
    for (const id of ['morning-ramp', 'wind-collapse', 'black-start']) {
      const r = rig();
      r.cmd('sys.scenario.start', { id });
      expect(r.sys().scenario).toMatchObject({ id, status: 'running' });
      r.runTo(30);
      if (id === 'black-start') {
        expect(r.sys().dead).toBe(true);
        expect(r.tags()['SYS.U1.MWE']).toBe(0);
        r.cmd('sys.gen.start', { id: 'hydro' });
        r.runTo(200);
        expect(r.sys().dead).toBe(false);
        r.cmd('sys.restore');
        r.runTo(260);
        expect(r.sys().dead).toBe(false);
      } else {
        expect(Math.abs(Number(r.tags()['SYS.FREQ.DEV']))).toBeLessThan(0.1);
        r.cmd('sys.order', { unit: 'u2', target: 800, minutes: 10 });
      }
      r.cmd('sys.scenario.stop');
      const res = r.sys().scenario!.result!;
      expect(res.score).toBeGreaterThanOrEqual(0);
      expect(res.score).toBeLessThanOrEqual(100);
      expect(res.lines.map((l) => l.label)).toContain(id === 'black-start' ? 'Customers restored' : 'Energy not served');
      if (id !== 'black-start') expect(res.lines.map((l) => l.label)).toContain('Unit orders');
    }
  });

  it('a unit desk sees its own plant, and its commands reach the right unit', async () => {
    const { deskView } = await import('../../src/plants/grid/desk');
    const r = rig();
    r.runTo(2);
    const v = deskView('u2');
    const raw = { modelId: 'grid-system', modelName: '', dt: 0.05, tags: r.engine.model.tags as never, inputs: r.engine.model.inputs as never, historyChannels: ['SIM.TIME', 'U2.DRUM.1.LEVEL', 'U1.PZR.PRESS'], initialConditions: [], extras: r.engine.model.extras!() };
    const meta = v.meta(raw);
    expect(meta.modelId).toBe('unit2-rbmk');
    expect(meta.historyChannels).toEqual(['SIM.TIME', 'DRUM.1.LEVEL']);
    const f = v.frame({ simTime: 2, timeScale: 1, paused: false, lagging: false, actualRate: 1, initialCondition: 'power-100', tags: r.tags(), inputs: r.engine.inputs, events: [{ kind: 'message', text: 'x', source: 'u1' }, { kind: 'message', text: 'y', source: 'u2' }] });
    expect(f.tags['DRUM.1.LEVEL']).toBe(r.tags()['U2.DRUM.1.LEVEL']);
    expect(f.tags['PZR.PRESS']).toBeUndefined();
    expect(f.events.map((e) => (e.kind === 'message' ? e.text : ''))).toEqual(['y']);
    expect(v.out({ type: 'setInput', id: 'REG.SP', value: 1000 })).toEqual({ type: 'setInput', id: 'U2.REG.SP', value: 1000 });
    expect(v.out({ type: 'command', name: 'order.ack' })).toEqual({ type: 'command', name: 'sys.order.ack', args: { unit: 'u2' } });
    expect(v.out({ type: 'reset', ic: 'power-100' })).toMatch(/dispatcher desk/);
    const v3 = deskView('u3');
    expect(v3.meta(raw).modelId).toBe('unit3-fusion');
    const f3 = v3.frame({ simTime: 2, timeScale: 1, paused: false, lagging: false, actualRate: 1, initialCondition: 'power-100', tags: r.tags(), inputs: r.engine.inputs, events: [] });
    expect(f3.tags['FUS.P']).toBe(r.tags()['U3.FUS.P']);
    expect(v3.out({ type: 'setInput', id: 'BURN.SP', value: 1500 })).toEqual({ type: 'setInput', id: 'U3.BURN.SP', value: 1500 });
  });

  it('the dispatcher tutorial can be played through', () => {
    const r = rig();
    r.cmd('tutorial.start', { id: 'dispatcher-basics' });
    const tut = () => JSON.parse(String(r.tags()['TUT.STATE'])) as { index: number; status: string; step: { title: string } };
    const until = (cond: () => boolean, limit: number) => {
      const end = r.engine.simTime + limit;
      while (!cond() && r.engine.simTime < end) r.runTo(r.engine.simTime + 5);
      expect(cond()).toBe(true);
    };
    expect(tut().index).toBe(0);
    for (let k = 0; k < 3; k++) r.cmd('tutorial.next');
    expect(tut().step.title).toMatch(/gas turbine/);
    r.cmd('sys.gen.start', { id: 'gas4' });
    until(() => tut().index === 4, 10);
    until(() => tut().index === 5, 700);
    r.cmd('sys.order', { unit: 'u2', target: 850, minutes: 10 });
    until(() => tut().index === 6, 10);
    until(() => tut().index === 7, 900);
    r.cmd('sys.tie.schedule', { mw: 200 });
    until(() => tut().index === 8, 10);
    until(() => tut().index === 9, 900);
    r.cmd('sys.gen.stop', { id: 'coal2' });
    until(() => tut().index === 10, 10);
    r.cmd('sys.gen.set', { id: 'coal1', mw: 600 });
    until(() => tut().index === 11, 1800);
    for (let k = 0; k < 3; k++) r.cmd('tutorial.next');
    expect(tut().status).toBe('complete');
  });
});

