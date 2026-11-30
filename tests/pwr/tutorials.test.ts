import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import type { SimEvent } from '../../src/engine/types';
import { ECP_COUNTER } from '../../src/plants/pwr/sim/initialConditions';
import { createUnit1Model, type Unit1State } from '../../src/plants/pwr/sim/unit1';
import { TUTORIALS } from '../../src/plants/pwr/sim/unit1/tutorials';

function tut(id: string) {
  const e = new SimEngine(createUnit1Model(), 'power-100');
  const events: SimEvent[] = [];
  e.command('tutorial.start', { id });
  const tag = (k: string) => e.readTags()[k] as number;
  const st = () => JSON.parse(String(e.readTags()['TUT.STATE']) || 'null') as { status: string; index: number; total: number; step: { title: string; manual: boolean } } | null;
  /** Run until `until` is true or `seconds` pass; returns whether it became true. */
  const run = (seconds: number, until?: () => boolean, every = 20) => {
    for (let i = 0; i < seconds * 20; i++) {
      events.push(...e.stepOnce());
      if (until && i % every === 0 && until()) return true;
    }
    return until ? until() : true;
  };
  const next = () => e.command('tutorial.next', undefined);
  const step = () => st()!.index;
  const hold = (input: string, seconds: number) => {
    e.setInput(input, true);
    run(seconds);
    e.setInput(input, false);
  };
  return { e, run, tag, st, next, step, hold, events, state: () => e.state as Unit1State };
}

describe('operator aids', () => {
  it('ECP at hot standby matches the design ECP; critical boron makes the core critical', () => {
    const t = tut('tut-startup');
    expect(Math.abs(t.tag('RX.ECP.COUNTER') - ECP_COUNTER)).toBeLessThan(3);
    expect(t.tag('RX.ECP.BANK_D')).toBeCloseTo(ECP_COUNTER - 384, -1);
    const cb = t.tag('RX.CRIT_BORON');
    expect(cb).toBeLessThan(t.tag('RCS.BORON.PPM')); // rods in: needs less boron to be critical
    // Cold shutdown boron leaves the core subcritical even with every rod out: no ECP.
    const c = tut('tut-heatup');
    expect(Number.isNaN(c.tag('RX.ECP.COUNTER'))).toBe(true);
  });

  it('1/M points accumulate while the rods are still and predict criticality near the ECP', () => {
    const t = tut('tut-startup');
    t.run(70);
    t.hold('ROD.OUT', 370); // ~300 steps at 48 steps/min
    t.run(90);
    t.hold('ROD.OUT', 160); // ~430
    t.run(90);
    t.hold('ROD.OUT', 50); // ~470
    t.run(90);
    const pts = JSON.parse(String(t.e.readTags()['NI.INVM.STATE'])) as [number, number][];
    expect(pts.length).toBeGreaterThanOrEqual(3);
    expect(pts[pts.length - 1]![1]).toBeLessThan(pts[0]![1]);
    expect(Math.abs(t.tag('NI.INVM.PREDICT') - ECP_COUNTER)).toBeLessThan(40);
  });
});

describe('tutorials', () => {
  it('every tutorial starts at its initial condition with step 1 showing', () => {
    for (const d of TUTORIALS) {
      const t = tut(d.id);
      expect(t.e.initialCondition).toBe(d.ic);
      expect(t.st()?.index).toBe(0);
      expect(t.st()?.total).toBe(d.steps.length);
      t.run(5);
      expect(t.st()?.status).toBe('running');
    }
  });

  it('Next, Back and closing work; the last Next completes the tutorial', () => {
    const t = tut('tut-shutdown');
    t.next();
    expect(t.step()).toBe(1);
    t.e.command('tutorial.back', undefined);
    expect(t.step()).toBe(0);
    for (let i = 0; i < 20; i++) t.next();
    expect(t.st()?.status).toBe('complete');
    t.e.command('tutorial.stop', undefined);
    expect(t.st()).toBeNull();
  });

  it('tutorial 1 (heat-up) can be completed by following its steps', () => {
    const t = tut('tut-heatup');
    t.next();
    t.next();
    t.e.setInput('CVCS.BORON.TARGET', 1460);
    t.run(5);
    t.e.setInput('PZR.PRESS.SP', 5);
    t.run(5);
    t.e.setInput('RHR.RUN', false);
    expect(t.run(6 * 3600, () => t.step() >= 6, 200)).toBe(true); // past 150 °C
    t.e.setInput('PZR.PRESS.SP', 10);
    expect(t.run(6 * 3600, () => t.step() >= 7, 200)).toBe(true);
    t.e.setInput('PZR.PRESS.SP', 15.51);
    expect(t.run(8 * 3600, () => t.step() >= 10, 200)).toBe(true);
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.tag('CORE.SUBCOOLING')).toBeGreaterThan(20);
  }, 300_000);

  it('tutorial 2 (approach to criticality) can be completed by a careful operator', () => {
    const t = tut('tut-startup');
    t.next();
    t.next();
    t.hold('ROD.OUT', 370);
    expect(t.run(200, () => t.step() >= 3)).toBe(true);
    t.next(); // read the plot
    t.hold('ROD.OUT', 160);
    expect(t.run(200, () => t.step() >= 5)).toBe(true);
    // Small pulls until critical.
    for (let k = 0; k < 40 && t.step() === 5; k++) {
      t.hold('ROD.OUT', 4);
      t.run(60, () => t.step() > 5);
    }
    expect(t.step()).toBe(6);
    // Level off near 1e-8 A: insert when rising above it, withdraw a step if falling.
    for (let k = 0; k < 400 && t.step() === 6; k++) {
      const ir = t.tag('NI.IR.AMPS');
      const sur = t.tag('NI.SUR.DPM');
      if (ir > 1e-8 && sur > 0.03) t.hold('ROD.IN', 1.25);
      else if (sur < -0.05) t.hold('ROD.OUT', 1.25);
      t.run(15, () => t.step() > 6);
    }
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.state().core.tripped).toBe(false);
  }, 300_000);

  it('tutorial 4 (shutdown) can be completed by following its steps', () => {
    const t = tut('tut-shutdown');
    t.next();
    t.e.setInput('TURB.LOAD.SP', 600);
    expect(t.run(1800, () => t.step() >= 2, 200)).toBe(true);
    t.next();
    t.e.setInput('TURB.LOAD.SP', 150);
    expect(t.run(2400, () => t.step() >= 4, 200)).toBe(true);
    t.e.setInput('ROD.MODE', 0);
    t.run(2);
    t.hold('TURB.TRIP', 0.5);
    expect(t.run(30, () => t.step() >= 6)).toBe(true);
    t.e.setInput('ROD.IN', true);
    expect(t.run(1800, () => t.step() >= 8, 200)).toBe(true);
    t.e.setInput('ROD.IN', false);
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.state().core.tripped).toBe(false); // shut down with rods, not a trip
  }, 300_000);

  it('tutorial 3 (raising power) can be completed by following its steps', () => {
    const t = tut('tut-power');
    t.next();
    // Raise power in steps to ~3 %.
    for (let k = 0; k < 60 && t.step() === 1; k++) {
      if (t.tag('NI.SUR.DPM') < 0.5 && t.tag('NI.PR.PCT') < 2.5) t.hold('ROD.OUT', 2);
      t.run(30, () => t.step() > 1);
    }
    expect(t.step()).toBe(2);
    t.e.setInput('MFW.RUN', true);
    expect(t.run(10, () => t.step() >= 3)).toBe(true);
    for (let k = 0; k < 80 && t.step() === 3; k++) {
      if (t.tag('NI.SUR.DPM') < 0.5 && t.tag('NI.PR.PCT') < 9.5) t.hold('ROD.OUT', 2);
      t.run(30, () => t.step() > 3);
    }
    expect(t.step()).toBe(4);
    t.hold('TURB.LATCH', 0.5);
    expect(t.run(600, () => t.step() >= 5)).toBe(true);
    t.hold('TURB.SYNC', 0.5);
    expect(t.run(10, () => t.step() >= 6)).toBe(true);
    // Load to 300 MWe; keep Tavg near Tref with manual rods.
    t.e.setInput('TURB.LOAD.SP', 300);
    for (let k = 0; k < 120 && t.step() === 6; k++) {
      if (t.tag('ROD.TAVG_ERROR') < -1) t.hold('ROD.OUT', 2);
      else if (t.tag('ROD.TAVG_ERROR') > 1) t.hold('ROD.IN', 2);
      t.run(20, () => t.step() > 6);
    }
    expect(t.step()).toBe(7);
    t.e.setInput('ROD.MODE', 1);
    expect(t.run(10, () => t.step() >= 8)).toBe(true);
    // Load to full power, diluting when the rods run short of room.
    t.e.setInput('TURB.LOAD.SP', 980);
    for (let k = 0; k < 240 && t.step() === 8; k++) {
      if (t.tag('ROD.OVERLAP.COUNTER') > 590 && t.tag('ROD.TAVG_ERROR') < -0.5) {
        t.e.setInput('CVCS.BORON.TARGET', t.tag('RCS.BORON.PPM') - 10);
      }
      t.run(60, () => t.step() > 8, 200);
    }
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.state().core.tripped).toBe(false);
  }, 300_000);

  it('a trip ends a tutorial with an explanation', () => {
    const t = tut('tut-power');
    t.hold('RPS.MANUAL_TRIP', 0.5);
    t.run(3);
    expect(t.st()?.status).toBe('failed');
  });
});
