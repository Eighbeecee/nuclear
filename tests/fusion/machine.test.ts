import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import type { InitialCondition } from '../../src/engine/types';
import { createFusionModel } from '../../src/plants/fusion/sim/index';
import type { FusionState } from '../../src/plants/fusion/sim/plasma';
import { B0, COIL_T_CS, DIV_T_DAMAGE, DIV_T_TRIP } from '../../src/plants/fusion/sim/params';

function plant(ic: InitialCondition = 'power-100') {
  const e = new SimEngine(createFusionModel(), ic);
  const messages: string[] = [];
  const tag = (id: string) => e.readTags()[id];
  const num = (id: string) => Number(tag(id));
  const run = (seconds: number, held: Record<string, boolean> = {}) => {
    for (let i = 0; i < seconds * 20; i++) {
      for (const [id, v] of Object.entries(held)) e.setInput(id, v);
      for (const ev of e.stepOnce()) if (ev.kind === 'message') messages.push(ev.text);
    }
    for (const id of Object.keys(held)) e.setInput(id, false);
  };
  return { e, tag, num, run, messages, set: (id: string, v: number | boolean) => e.setInput(id, v), s: () => e.state as FusionState };
}

describe('magnets', () => {
  it('cold: the field must be energised (five minutes) before a plasma can form', () => {
    const p = plant('cold-shutdown');
    expect(p.num('MAG.B')).toBe(0);
    p.set('ECRH.P', 10);
    p.run(1, { 'PLASMA.BREAKDOWN': true });
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(p.messages.join('\n')).toMatch(/toroidal field/);
    p.set('TF.ON', true);
    p.run(150);
    expect(p.tag('MAG.STATE')).toBe('Ramping');
    p.run(160);
    expect(p.num('MAG.B')).toBeCloseTo(B0, 2);
    p.run(1, { 'PLASMA.BREAKDOWN': true });
    expect(p.tag('PLASMA.ON')).toBe(true);
  });

  it('at full power both refrigerator trains hold the coils near 20 K with a wide margin', () => {
    const p = plant('power-100');
    p.run(300);
    expect(p.num('MAG.T.MAX')).toBeLessThan(22);
    expect(p.num('MAG.MARGIN')).toBeGreaterThan(10);
    // Neutrons heat the coils: the load at 20 K rises with fusion power.
    expect(p.num('CRYO.LOAD')).toBeGreaterThan(20);
  });

  it('with one train lost at full power the coils warm; at half power they hold', () => {
    const full = plant('power-100');
    full.set('CRYO.B.RUN', false);
    full.run(600);
    expect(full.num('MAG.MARGIN')).toBeLessThan(6);
    const half = plant('power-50');
    half.set('CRYO.B.RUN', false);
    half.run(1800);
    expect(half.num('MAG.MARGIN')).toBeGreaterThan(5);
    expect(half.tag('MAG.QUENCH')).toBe(false);
  });

  it('a quench with protection armed: the field is discharged and the plasma ended, mitigated, with no damage', () => {
    const p = plant('power-100');
    p.set('CRYO.A.RUN', false);
    p.set('CRYO.B.RUN', false);
    p.run(900);
    expect(p.messages.join('\n')).toMatch(/QUENCH in TF coil/);
    expect(p.messages.join('\n')).toMatch(/fast discharge started/);
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(String(p.tag('DISRUPT.LAST'))).toMatch(/mitigated: protection: the field coils are discharging/);
    expect(p.tag('MACHINE.DAMAGED')).toBe(false);
  });

  it('a quench with protection disarmed burns the coil: the run ends', () => {
    const p = plant('power-100');
    p.set('QP.ARMED', false);
    p.s().m.mag.coilT[4] = COIL_T_CS + 1;
    p.run(10);
    expect(p.tag('MACHINE.DAMAGED')).toBe(true);
    expect(String(p.tag('MACHINE.DAMAGE'))).toMatch(/TF coil 5 quenched with its protection disarmed/);
  });

  it('a fast discharge by hand ends the plasma through the mitigation system', () => {
    const p = plant('power-100');
    p.run(2, { 'TF.DUMP': true });
    p.run(5);
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(p.tag('MACHINE.DAMAGED')).toBe(false);
    p.run(120);
    expect(p.num('MAG.B')).toBe(0);
  });
});

describe('heating units', () => {
  it('the setpoint is shared by the units switched on, each at most its rating', () => {
    const p = plant('power-100');
    expect(p.num('HEAT.ECRH.ACT')).toBeCloseTo(40, 3);
    p.set('GYRO.1.ON', false);
    p.set('GYRO.2.ON', false);
    p.run(1);
    expect(p.num('HEAT.ECRH.ACT')).toBeCloseTo(30, 3);
    expect(p.num('GYRO.3.P')).toBeCloseTo(5, 3);
    expect(p.tag('GYRO.1.STATE')).toBe('OFF');
  });

  it('a tripped unit stays off until reset, then restarts after 30 s', () => {
    const p = plant('power-100');
    p.s().m.heat.gyro[2]!.state = 'trip';
    p.run(5);
    expect(p.tag('GYRO.3.STATE')).toBe('TRIP');
    expect(p.num('HEAT.TRIPPED')).toBe(1);
    p.run(1, { 'HEAT.RESET': true });
    expect(p.tag('GYRO.3.STATE')).toBe('RESTART');
    p.run(30);
    expect(p.tag('GYRO.3.STATE')).toBe('ON');
  });

  it('units at full rating trip now and then; burn control rides through', () => {
    const p = plant('power-100');
    p.run(2 * 3600);
    expect(p.messages.some((m) => /TRIPPED/.test(m))).toBe(true);
    expect(p.tag('PLASMA.ON')).toBe(true);
  });
});

describe('divertor', () => {
  it('at full power with seeding and the RMP coils: attached but cool enough, no ELMs', () => {
    const p = plant('power-100');
    p.run(60);
    expect(p.num('DIV.Q')).toBeGreaterThan(5);
    expect(p.num('DIV.Q')).toBeLessThan(10);
    expect(p.num('DIV.TPEAK')).toBeLessThan(1000);
    expect(p.num('ELM.FREQ')).toBe(0);
  });

  it('without seeding the targets overheat in seconds, and protection ends the plasma', () => {
    const p = plant('power-100');
    p.set('SEED.RATE', 0);
    p.run(30);
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(String(p.tag('PROT.LAST'))).toMatch(/divertor overheating/);
    expect(p.tag('MACHINE.DAMAGED')).toBe(false);
  });

  it('without the RMP coils, ELMs return: the surface spikes past the damage temperature and the divertor wears', () => {
    const p = plant('power-100');
    p.set('ELM.RMP', false);
    p.run(60);
    expect(p.tag('PLASMA.ON')).toBe(true);
    expect(p.num('ELM.FREQ')).toBeGreaterThan(5);
    expect(p.num('DIV.TPEAK')).toBeGreaterThan(DIV_T_DAMAGE);
    expect(p.num('DIV.TPEAK')).toBeLessThan(DIV_T_TRIP);
    expect(p.num('DIV.LIFE')).toBeLessThan(100);
  });
});

describe('old saves', () => {
  it('a save from before stage 2 (no machine) gets one at field', () => {
    const p = plant('power-100');
    const snap = JSON.parse(JSON.stringify(p.e.snapshot()));
    delete snap.state.m;
    const q = plant('hot-standby');
    q.e.restore(snap);
    q.run(5);
    expect(q.num('MAG.B')).toBe(B0);
    expect(q.tag('PLASMA.ON')).toBe(true);
  });
});
