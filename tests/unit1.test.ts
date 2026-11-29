import { describe, expect, it } from 'vitest';
import { SimEngine } from '../src/engine/engine';
import { INITIAL_CONDITIONS, type InitialCondition, type SimEvent } from '../src/engine/types';
import { computeReactivity, initCore } from '../src/sim/core/core';
import { makeRods } from '../src/sim/core/rods';
import { ECP_COUNTER, IC_SPECS } from '../src/sim/initialConditions';
import { OVERLAP_COUNTER_MAX, TAVG_HZP } from '../src/sim/params';
import { createUnit1Model } from '../src/sim/unit1';

const STEPS_PER_S = 20;

function plant(ic: InitialCondition) {
  const e = new SimEngine(createUnit1Model(), ic);
  const events: SimEvent[] = [];
  const run = (seconds: number, until?: () => boolean) => {
    for (let i = 0; i < seconds * STEPS_PER_S; i++) {
      events.push(...e.stepOnce());
      if (until?.()) return true;
    }
    return false;
  };
  const tag = (id: string) => e.readTags()[id] as number;
  return { e, run, tag, events };
}

describe('initial conditions', () => {
  it.each(INITIAL_CONDITIONS)('%s is steady for 10 minutes', (ic) => {
    const p = plant(ic);
    const before = p.e.readTags();
    p.run(600);
    const after = p.e.readTags();
    for (const id of ['CORE.TAVG', 'CORE.FUEL.TAVG', 'RCS.BORON.PPM']) {
      expect(after[id] as number).toBeCloseTo(before[id] as number, 1);
    }
    const n0 = before['NI.PR.PCT'] as number;
    const n1 = after['NI.PR.PCT'] as number;
    // HZP sits on a knife edge (exactly critical); everything else is tightly steady.
    expect(Math.abs(n1 / n0 - 1)).toBeLessThan(ic === 'hot-zero-power' ? 0.05 : 0.001);
    expect(after['RPS.TRIPPED']).toBe(false);
  });

  it('power ICs produce their rated thermal power', () => {
    expect(plant('power-100').tag('CORE.POWER.THERMAL.MW')).toBeCloseTo(3000, 3);
    expect(plant('power-50').tag('CORE.POWER.THERMAL.MW')).toBeCloseTo(1500, 3);
    expect(plant('power-100').tag('CORE.FUEL.TAVG')).toBeCloseTo(650, 0);
  });

  it('shutdown states have adequate shutdown margin', () => {
    expect(plant('hot-standby').tag('RX.RHO.TOTAL')).toBeLessThan(-1300);
    expect(plant('cold-shutdown').tag('RX.RHO.TOTAL')).toBeLessThan(-5000);
    // Cold shutdown boron keeps the core subcritical even with every rod withdrawn.
    const cold = initCore(IC_SPECS['cold-shutdown'].core);
    const aro = computeReactivity(
      { ...cold.core, rods: makeRods(true, OVERLAP_COUNTER_MAX) },
      { boronPpm: cold.boronPpm, modTemp: 60, flowFrac: 1 },
    );
    expect(aro.total).toBeCloseTo(-1000, 3);
    // More boron is needed cold than hot.
    expect(cold.boronPpm).toBeGreaterThan(initCore(IC_SPECS['hot-standby'].core).boronPpm + 200);
  });

  it('hot standby boron puts the critical rod position at the ECP', () => {
    const hs = initCore(IC_SPECS['hot-standby'].core);
    const atEcp = computeReactivity(
      { ...hs.core, rods: makeRods(true, ECP_COUNTER) },
      { boronPpm: hs.boronPpm, modTemp: TAVG_HZP, flowFrac: 1 },
    );
    expect(Math.abs(atEcp.total)).toBeLessThan(1);
  });

  it('has a realistic power defect from HZP to HFP', () => {
    const r = (ic: InitialCondition) => {
      const p = plant(ic);
      return p.tag('RX.RHO.DOPPLER') + p.tag('RX.RHO.MOD');
    };
    const defect = r('power-100') - r('hot-zero-power');
    expect(defect).toBeLessThan(-1000);
    expect(defect).toBeGreaterThan(-2500);
  });
});

describe('operation', () => {
  it('approach to criticality: source counts multiply, then the reactor goes supercritical past the ECP', () => {
    const p = plant('hot-standby');
    const cps0 = p.tag('NI.SR.CPS');
    p.e.setInput('ROD.SPEED', 72);
    p.e.setInput('ROD.OUT', true);
    p.run(1200, () => p.tag('ROD.OVERLAP.COUNTER') >= ECP_COUNTER - 60);
    p.e.setInput('ROD.OUT', false);
    p.run(600);
    const cps1 = p.tag('NI.SR.CPS');
    expect(cps1 / cps0).toBeGreaterThan(5); // 1/M has fallen below 0.2
    expect(Math.abs(p.tag('NI.SUR.DPM'))).toBeLessThan(0.02); // still subcritical: settles
    p.e.setInput('ROD.OUT', true);
    p.run(120, () => p.tag('ROD.OVERLAP.COUNTER') >= ECP_COUNTER + 10); // about +90 pcm
    p.e.setInput('ROD.OUT', false);
    p.run(120);
    expect(p.tag('RX.RHO.TOTAL')).toBeGreaterThan(0);
    // A typical controlled startup rate.
    expect(p.tag('NI.SUR.DPM')).toBeGreaterThan(0.2);
    expect(p.tag('NI.SUR.DPM')).toBeLessThan(1.5);
  });

  it('a boron dilution at power raises power until Doppler and moderator feedback balance it', () => {
    const p = plant('power-50');
    p.e.setInput('TEST.BORON.RATE', 5);
    p.e.setInput('TEST.BORON.TARGET', p.tag('RCS.BORON.PPM') - 10); // +100 pcm
    p.run(600);
    expect(p.tag('NI.PR.PCT')).toBeGreaterThan(53);
    expect(p.tag('NI.PR.PCT')).toBeLessThan(65);
    expect(Math.abs(p.tag('RX.RHO.TOTAL'))).toBeLessThan(2); // new critical balance
    expect(p.tag('RPS.TRIPPED')).toBe(false);
  });

  it('a large reactivity addition trips on high flux, drops rods and requests slowdown', () => {
    const p = plant('power-100');
    p.e.setInput('TEST.BORON.RATE', 50);
    p.e.setInput('TEST.BORON.TARGET', p.tag('RCS.BORON.PPM') - 100);
    const tripped = p.run(300, () => p.e.readTags()['RPS.TRIPPED'] === true);
    expect(tripped).toBe(true);
    expect(p.e.readTags()['RPS.TRIP_CAUSE']).toBe('High neutron flux');
    expect(p.events.some((ev) => ev.kind === 'slowdown')).toBe(true);
    p.run(3);
    expect(p.tag('ROD.CD.POS')).toBe(0);
    p.run(60);
    expect(p.tag('NI.PR.PCT')).toBeLessThan(5);
    // Thermal power is now mostly decay heat.
    expect(p.tag('CORE.DECAY_HEAT.MW')).toBeGreaterThan(0.5 * p.tag('CORE.POWER.THERMAL.MW'));
  });

  it('manual trip latches until reset; reset is refused while the trip signal persists', () => {
    const p = plant('power-50');
    p.e.setInput('RPS.MANUAL_TRIP', true);
    p.run(1);
    expect(p.e.readTags()['RPS.TRIPPED']).toBe(true);
    p.e.setInput('RPS.RESET', true);
    p.run(0.1);
    p.e.setInput('RPS.RESET', false);
    expect(p.e.readTags()['RPS.TRIPPED']).toBe(true); // manual trip still held
    p.e.setInput('RPS.MANUAL_TRIP', false);
    p.run(30);
    p.e.setInput('RPS.RESET', true);
    p.run(0.1);
    expect(p.e.readTags()['RPS.TRIPPED']).toBe(false);
    // Rods stay at the bottom after reset; withdrawal is possible again.
    expect(p.tag('ROD.SA.POS')).toBe(0);
    p.e.setInput('ROD.SELECT', 1);
    p.e.setInput('ROD.OUT', true);
    p.run(10);
    expect(p.tag('ROD.SA.POS')).toBeGreaterThan(5);
  });

  it('post-trip xenon builds up over the first hours', () => {
    const p = plant('power-100');
    const xe0 = p.tag('RX.RHO.XENON');
    p.e.setInput('RPS.MANUAL_TRIP', true);
    p.run(3600);
    expect(p.tag('RX.RHO.XENON')).toBeLessThan(xe0 - 200);
  });
});
