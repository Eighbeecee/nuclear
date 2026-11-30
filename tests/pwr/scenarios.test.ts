import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import type { SimEvent } from '../../src/engine/types';
import { createUnit1Model, type Unit1State } from '../../src/plants/pwr/sim/unit1';
import { FAULTS } from '../../src/plants/pwr/sim/unit1/faults';
import { SCENARIOS } from '../../src/plants/pwr/sim/unit1/scenarios';
import { psat } from '../../src/sim/water/water';

function sim(ic: Parameters<ReturnType<typeof createUnit1Model>['init']>[0] = 'power-100') {
  const e = new SimEngine(createUnit1Model(), ic);
  const events: SimEvent[] = [];
  const messages = () => events.flatMap((ev) => (ev.kind === 'message' ? [ev.text] : []));
  const run = (seconds: number, until?: () => boolean) => {
    for (let i = 0; i < seconds * 20; i++) {
      events.push(...e.stepOnce());
      if (until?.()) return true;
    }
    return false;
  };
  const cmd = (name: string, args?: unknown) => events.push(...e.command(name, args).events);
  const tag = (id: string) => e.readTags()[id];
  const scn = () => JSON.parse(String(tag('SCN.STATE')) || 'null') as { status: string; message: string; objectives: { done: boolean }[] } | null;
  const state = () => e.state as Unit1State;
  return { e, run, cmd, tag, scn, state, messages };
}

describe('fault commands', () => {
  it('inject and clear faults; unknown faults are rejected', () => {
    const p = sim();
    p.cmd('fault.set', { id: 'HEATERS_FAIL', active: true });
    expect(p.tag('FAULT.HEATERS_FAIL')).toBe(true);
    expect(p.messages()).toContain('Fault injected: Pressurizer heaters fail');
    p.cmd('fault.clearAll');
    expect(p.tag('FAULT.HEATERS_FAIL')).toBe(false);
    expect(() => p.cmd('fault.set', { id: 'NOPE', active: true })).toThrow(/Unknown fault/);
    expect(() => p.cmd('bogus')).toThrow(/Unknown command/);
  });

  it('a spurious turbine trip acts once and does not stay set', () => {
    const p = sim();
    p.cmd('fault.set', { id: 'TURBINE_TRIP', active: true });
    p.run(1);
    expect(p.tag('TURB.STATE')).not.toBe('On line');
    expect(p.tag('FAULT.TURBINE_TRIP')).toBe(false);
  });

  it('every fault can run for two minutes at full power without numerical trouble', () => {
    for (const f of FAULTS) {
      const p = sim();
      p.cmd('fault.set', { id: f.id, active: true });
      p.run(120);
      for (const id of ['RCS.TAVG.TRUE', 'PZR.PRESS', 'PZR.LEVEL', 'SG.1.NR', 'NI.PR.PCT']) {
        expect(Number.isFinite(p.tag(id) as number), `${f.id}: ${id}`).toBe(true);
      }
    }
  });
});

describe('fault physics', () => {
  it('small-break LOCA: leak flow, sump alarm, SI, and mass balance including the leak', () => {
    const p = sim();
    const m0 = (p.tag('RCS.MASS') as number) * 1000;
    let net = 0;
    p.cmd('fault.set', { id: 'SBLOCA', active: true });
    for (let i = 0; i < 900 * 20; i++) {
      p.e.stepOnce();
      const t = p.e.readTags();
      const n = (k: string) => t[k] as number;
      net += (n('CVCS.CHG.FLOW') + n('ESF.SI.FLOW') - n('CVCS.LD.FLOW') - n('PZR.RELIEF.FLOW') - n('RCS.LEAK.LOCA')) * 0.05;
    }
    expect(p.tag('RCS.LEAK.LOCA') as number).toBeGreaterThan(20);
    expect(p.tag('ESF.SI.ACTIVE')).toBe(true);
    expect(p.tag('ALM.SUMP')).not.toBe(0);
    expect(Math.abs((p.tag('RCS.MASS') as number) * 1000 - m0 - net)).toBeLessThan(2);
  });

  it('SG tube rupture moves coolant into SG 1 and lights the radiation alarm', () => {
    const p = sim();
    const sg0 = p.tag('SG.1.MASS') as number;
    p.cmd('fault.set', { id: 'SGTR', active: true });
    p.run(120);
    expect(p.tag('SG.1.TUBE_LEAK') as number).toBeGreaterThan(15);
    expect(p.tag('ALM.SG1_RAD')).not.toBe(0);
    expect(p.state().leaks.sgtrTotal).toBeGreaterThan(2000);
    expect(p.tag('SG.1.MASS') as number).toBeGreaterThan(sg0 - 5); // feed control fights it, but it is gaining coolant
  });

  it('a stuck-open PORV cannot pull pressure below loop saturation (flashing floor)', () => {
    const p = sim('hot-standby');
    p.cmd('fault.set', { id: 'PORV_STUCK', active: true });
    p.run(1200);
    const s = p.state();
    const tHot = Math.max(s.rcs.t[1]!, s.rcs.t[2]!);
    expect(s.pzr.p).toBeGreaterThan(psat(tHot) - 0.1);
    expect(p.messages()).toContain('Core exit at saturation: subcooling margin lost');
  });

  it('closing the PORV block valves isolates a stuck PORV', () => {
    const p = sim('power-50');
    p.cmd('fault.set', { id: 'PORV_STUCK', active: true });
    p.run(5);
    p.e.setInput('PZR.BLOCK', false);
    p.run(300);
    expect(p.tag('PZR.RELIEF.FLOW')).toBe(0);
    expect(p.tag('RPS.TRIPPED')).toBe(false);
  });

  it('the Tavg channel fault drives auto rods in; the true Tavg falls below Tref', () => {
    const p = sim();
    p.cmd('fault.set', { id: 'TAVG_HIGH', active: true });
    p.run(600);
    expect((p.tag('RCS.TAVG') as number) - (p.tag('RCS.TAVG.TRUE') as number)).toBeCloseTo(6, 3);
    expect((p.tag('RCS.TREF') as number) - (p.tag('RCS.TAVG.TRUE') as number)).toBeGreaterThan(4);
  });

  it('loss of offsite power: pumps and feed lost, natural circulation carries the heat', () => {
    const p = sim();
    p.cmd('fault.set', { id: 'LOOP', active: true });
    p.run(900);
    expect(p.tag('RCP.1.RUNNING')).toBe(false);
    expect(p.tag('CONDENSER.AVAILABLE')).toBe(false);
    expect(p.tag('RCS.FLOW.PCT') as number).toBeGreaterThan(1);
    expect(p.tag('RCS.L1.DT') as number).toBeLessThan(30);
    expect(p.tag('CORE.SUBCOOLING') as number).toBeGreaterThan(15);
  });
});

describe('scenarios', () => {
  it('every scenario starts at its initial condition and runs for two minutes', () => {
    for (const d of SCENARIOS) {
      const p = sim('cold-shutdown');
      p.cmd('scenario.start', { id: d.id });
      expect(p.e.initialCondition).toBe(d.ic);
      expect(p.e.simTime).toBe(0);
      p.run(120);
      const st = p.scn();
      expect(st, d.id).not.toBeNull();
      expect(['running', 'passed', 'failed']).toContain(st!.status);
    }
  });

  it('xenon restart starts subcritical with post-trip xenon and full-power boron', () => {
    const p = sim();
    p.cmd('scenario.start', { id: 'xenon-restart' });
    expect(p.tag('RCS.BORON.PPM') as number).toBeCloseTo(1116, 0);
    expect(p.tag('RX.XENON.REL') as number).toBeGreaterThan(105);
    expect(p.tag('RX.RHO.TOTAL') as number).toBeLessThan(-1000);
  });

  it('RCP trip: the automatic response, with the procedure entered, reaches a stable shutdown and passes', () => {
    const p = sim();
    p.cmd('scenario.start', { id: 'rcp-trip' });
    // The operator recognises the pump trip and enters its procedure.
    p.run(70);
    p.cmd('proc.enter', { id: 'AOP-RCP' });
    expect(p.run(2400, () => p.scn()?.status !== 'running')).toBe(true);
    expect(p.scn()?.status).toBe('passed');
    expect(p.messages()).toContain('SCENARIO COMPLETE: Reactor coolant pump trip');
  });

  it('stuck PORV: isolating it quickly keeps the unit at power and passes', () => {
    const p = sim();
    p.cmd('scenario.start', { id: 'stuck-porv' });
    p.run(64);
    p.e.setInput('PZR.BLOCK', false);
    expect(p.run(1500, () => p.scn()?.status !== 'running')).toBe(true);
    expect(p.scn()?.status).toBe('passed');
  });

  it('Tavg channel failure: taking rods to manual promptly passes', () => {
    const p = sim();
    p.cmd('scenario.start', { id: 'tavg-fail' });
    p.run(122);
    p.e.setInput('ROD.MODE', 0);
    expect(p.run(900, () => p.scn()?.status !== 'running')).toBe(true);
    expect(p.scn()?.status).toBe('passed');
  });

  it('approach to criticality fails if the rods are simply pulled out', () => {
    const p = sim();
    p.cmd('scenario.start', { id: 'startup' });
    p.e.setInput('ROD.OUT', true);
    expect(p.run(3600, () => p.scn()?.status !== 'running')).toBe(true);
    expect(p.scn()?.status).toBe('failed');
  });

  it('a scenario can be abandoned; faults it injected stay until cleared', () => {
    const p = sim();
    p.cmd('scenario.start', { id: 'rcp-trip' });
    p.run(70);
    p.cmd('scenario.stop');
    expect(p.scn()).toBeNull();
    expect(p.tag('FAULT.RCP1_TRIP')).toBe(true);
  });

  it('scenario progress survives save and restore', () => {
    const p = sim();
    p.cmd('scenario.start', { id: 'loss-of-feed' });
    p.run(90);
    const snap = JSON.parse(JSON.stringify(p.e.snapshot()));
    p.cmd('scenario.stop');
    p.e.restore(snap);
    expect(p.scn()?.status).toBe('running');
    expect(p.state().scenario?.firedEvents).toEqual([0]);
  });
});
