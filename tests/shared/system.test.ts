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

describe('the grid with both units', () => {
  it('starts balanced: both units on line at full power, frequency nominal', () => {
    const r = rig();
    r.runTo(120);
    const t = r.tags();
    expect(t['U1.GEN.MWE']).toBeGreaterThan(900);
    expect(Number(t['SYS.U2.MWE'])).toBeGreaterThan(850);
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

  it('routes unit commands and caps the speed at 20×', () => {
    const r = rig();
    r.cmd('u1.fault.set', { id: 'RCP1_TRIP', active: true });
    expect(r.tags()['U1.FAULT.RCP1_TRIP']).toBe(true);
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
});
