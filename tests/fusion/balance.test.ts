import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import type { InitialCondition } from '../../src/engine/types';
import { createFusionModel } from '../../src/plants/fusion/sim/index';
import { breedingRatio } from '../../src/plants/fusion/sim/balance';
import type { FusionState } from '../../src/plants/fusion/sim/plasma';
import { BLANKET_T_ALARM, BLANKET_T_TRIP, T_STORE_MIN } from '../../src/plants/fusion/sim/params';

function plant(ic: InitialCondition = 'power-100') {
  const e = new SimEngine(createFusionModel(), ic);
  const messages: string[] = [];
  const num = (id: string) => Number(e.readTags()[id]);
  const tag = (id: string) => e.readTags()[id];
  const run = (seconds: number, held: Record<string, boolean> = {}) => {
    for (let i = 0; i < seconds * 20; i++) {
      for (const [id, v] of Object.entries(held)) e.setInput(id, v);
      for (const ev of e.stepOnce()) if (ev.kind === 'message') messages.push(ev.text);
    }
    for (const id of Object.keys(held)) e.setInput(id, false);
  };
  return { e, num, tag, run, messages, set: (id: string, v: number | boolean) => e.setInput(id, v), s: () => e.state as FusionState };
}

describe('the plant at power', () => {
  it('full power: about 1060 MWe gross, 800 MWe net, the house load near 260 MWe', () => {
    const p = plant('power-100');
    p.run(300);
    expect(p.num('GEN.MWE')).toBeGreaterThan(1000);
    expect(p.num('PLANT.NET')).toBeGreaterThan(700);
    expect(p.num('PLANT.HOUSE')).toBeGreaterThan(230);
    expect(p.num('PLANT.HOUSE')).toBeLessThan(290);
    expect(p.num('PLANT.QENG')).toBeGreaterThan(3.5);
    // Helium at its design temperatures, the dump valve shut.
    expect(p.num('HE.T.OUT')).toBeGreaterThan(590);
    expect(p.num('HE.T.OUT')).toBeLessThan(610);
    expect(p.num('HE.T.IN')).toBeGreaterThan(380);
    expect(p.num('HE.T.IN')).toBeLessThan(420);
    expect(p.num('DUMP.POS.ACT')).toBeLessThan(5);
    // The blanket's heat is the neutrons multiplied, plus the alpha and heating power.
    expect(p.num('BLK.Q')).toBeGreaterThan(2250);
  });

  it('half power still exports, but the house load takes a larger share', () => {
    const p = plant('power-50');
    p.run(300);
    expect(p.num('PLANT.NET')).toBeGreaterThan(200);
    expect(p.num('PLANT.QENG')).toBeLessThan(2.5);
  });

  it('with no burn the plant imports its house load', () => {
    const p = plant('low-power');
    p.run(10);
    expect(p.num('GEN.MWE')).toBe(0);
    expect(p.num('PLANT.NET')).toBeLessThan(-100);
  });
});

describe('the turbine-generator', () => {
  it('a turbine trip: the dump valve takes the heat and the burn carries on', () => {
    const p = plant('power-100');
    p.run(1, { 'TG.TRIP': true });
    p.run(120);
    expect(p.tag('TG.TRIPPED')).toBe(true);
    expect(p.num('GEN.MWE')).toBe(0);
    expect(p.num('DUMP.POS.ACT')).toBeGreaterThan(80);
    expect(p.num('HE.T.OUT')).toBeLessThan(640);
    expect(p.tag('PLASMA.ON')).toBe(true);
  });

  it('from a trip: run up, synchronise in the window, then load to the heat available', () => {
    const p = plant('power-100');
    p.run(1, { 'TG.TRIP': true });
    p.set('TG.RUN', false);
    p.set('GEN.SYNC', false);
    // It coasts down with a two-minute time constant.
    p.run(600);
    expect(p.num('TG.RPM')).toBeLessThan(50);
    p.set('TG.RUN', true);
    p.run(30);
    expect(p.tag('TG.BREAKER')).toBe(false);
    p.set('GEN.SYNC', true);
    p.run(40);
    expect(p.tag('TG.BREAKER')).toBe(true);
    p.run(1200);
    expect(p.num('GEN.MWE')).toBeGreaterThan(1000);
    expect(p.num('DUMP.POS.ACT')).toBeLessThan(5);
  });

  it('the load limit holds the output down and the dump valve rejects the rest', () => {
    const p = plant('power-100');
    p.set('TG.LOAD', 600);
    p.run(600);
    expect(p.num('GEN.MWE')).toBeCloseTo(600, 0);
    expect(p.num('DUMP.Q')).toBeGreaterThan(900);
  });
});

describe('the blanket', () => {
  it('one circulator at full power: the structure runs hot, past its alarm, but holds', () => {
    const p = plant('power-100');
    p.set('CIRC.2.RUN', false);
    p.run(180);
    expect(p.num('BLK.T')).toBeGreaterThan(BLANKET_T_ALARM);
    expect(p.num('BLK.T')).toBeLessThan(BLANKET_T_TRIP);
    expect(p.tag('PLASMA.ON')).toBe(true);
  });

  it('no circulators: the structure overheats in seconds and protection ends the plasma', () => {
    const p = plant('power-100');
    p.set('CIRC.1.RUN', false);
    p.set('CIRC.2.RUN', false);
    p.run(30);
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(String(p.tag('DISRUPT.LAST'))).toMatch(/mitigated: protection: blanket overheating/);
  });
});

describe('the fuel cycle', () => {
  it('burns about 0.31 kg of tritium a day at full power, and breeds more than it burns', () => {
    const p = plant('power-100');
    p.run(60);
    // 2000 MW ÷ 17.6 MeV per reaction × one triton each.
    expect(p.num('FUEL.T.BURN') * 24).toBeGreaterThan(290);
    expect(p.num('FUEL.T.BURN') * 24).toBeLessThan(320);
    expect(p.num('FUEL.TBR')).toBeGreaterThan(1.05);
    expect(p.num('FUEL.T.GAIN')).toBeGreaterThan(15);
  });

  it('the breeding ratio follows the lithium-6 enrichment', () => {
    expect(breedingRatio(30)).toBeLessThan(1);
    expect(breedingRatio(90)).toBeGreaterThan(1.15);
    const p = plant('power-100');
    p.set('LI6.ENRICH', 30);
    p.run(10);
    expect(p.num('FUEL.T.GAIN')).toBeLessThan(0);
  });

  it('with the tritium plant stopped, the store drains into processing', () => {
    const p = plant('power-100');
    const store = p.num('FUEL.T.STORE');
    p.set('TPLANT.RUN', false);
    p.run(1800);
    expect(p.num('FUEL.T.STORE')).toBeLessThan(store - 30);
    expect(p.num('FUEL.T.PROCESS')).toBeGreaterThan(100);
  });

  it('an empty store: deuterium only, and the burn dies away', () => {
    const p = plant('power-100');
    p.s().b.fuel.store = T_STORE_MIN / 2;
    p.set('TPLANT.RUN', false);
    p.run(120);
    expect(p.tag('FUEL.T.SHORT')).toBe(true);
    expect(p.num('PLASMA.FT')).toBeLessThan(5);
    expect(p.num('FUS.P')).toBeLessThan(400);
  });
});
