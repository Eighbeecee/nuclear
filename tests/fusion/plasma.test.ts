import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { createFusionModel } from '../../src/plants/fusion/sim/index';
import { greenwald, lhThreshold, q95, sigmaV, tauE98 } from '../../src/plants/fusion/sim/physics';
import type { FusionState } from '../../src/plants/fusion/sim/plasma';
import { IP_RATED, VOLUME } from '../../src/plants/fusion/sim/params';

function plant(ic: Parameters<SimEngine<FusionState>['reset']>[0] = 'power-100') {
  const e = new SimEngine(createFusionModel(), ic);
  const messages: string[] = [];
  const tag = (id: string) => e.readTags()[id];
  const num = (id: string) => Number(tag(id));
  /** Run `seconds`, holding `held` momentary inputs down the whole time. */
  const run = (seconds: number, held: Record<string, boolean> = {}) => {
    for (let i = 0; i < seconds * 20; i++) {
      for (const [id, v] of Object.entries(held)) e.setInput(id, v);
      const r = e.advance(0.05);
      for (const ev of r.events) if (ev.kind === 'message') messages.push(ev.text);
    }
    for (const id of Object.keys(held)) e.setInput(id, false);
  };
  const set = (id: string, v: number | boolean) => e.setInput(id, v);
  return { e, tag, num, run, set, messages, s: () => e.state as FusionState };
}

describe('plasma physics', () => {
  it('D–T reactivity follows the Bosch–Hale table', () => {
    // Bosch & Hale (1992), table VIII: 10 keV 1.136e-16 cm³/s, 20 keV 4.330e-16.
    expect(sigmaV(10)).toBeCloseTo(1.136e-22, 24);
    expect(sigmaV(20)).toBeCloseTo(4.33e-22, 24);
    expect(sigmaV(0.1)).toBe(0);
  });

  it('the machine has the design geometry and limits', () => {
    expect(VOLUME).toBeGreaterThan(240);
    expect(VOLUME).toBeLessThan(265);
    expect(q95(IP_RATED)).toBeGreaterThan(3.5);
    expect(q95(IP_RATED)).toBeLessThan(3.9);
    expect(greenwald(IP_RATED)).toBeCloseTo(1.97, 2);
    // Confinement falls with power (IPB98: P^-0.69), the L–H threshold rises with density.
    expect(tauE98(IP_RATED, 1.6, 800, 2.5) / tauE98(IP_RATED, 1.6, 400, 2.5)).toBeCloseTo(2 ** -0.69, 3);
    expect(lhThreshold(1.6, 2.5)).toBeGreaterThan(lhThreshold(0.5, 2.5));
  });
});

describe('the design point', () => {
  it('full power: about 2000 MW at Q ≈ 30, in H-mode, inside every limit, and it holds', () => {
    const p = plant('power-100');
    p.run(600);
    expect(p.tag('PLASMA.MODE')).toBe('H-mode');
    expect(p.num('FUS.P')).toBeGreaterThan(1900);
    expect(p.num('FUS.P')).toBeLessThan(2100);
    expect(p.num('FUS.Q')).toBeGreaterThan(25);
    expect(p.num('PLASMA.T')).toBeGreaterThan(13);
    expect(p.num('PLASMA.NGFRAC')).toBeLessThan(0.88);
    expect(p.num('PLASMA.BETAN')).toBeLessThan(4.2);
    expect(p.num('DISRUPT.INDEX')).toBeLessThan(0.1);
    expect(p.num('DISRUPT.COUNT')).toBe(0);
    // Most of the current is carried by the plasma itself and the heating; the solenoid lasts over an hour.
    expect(p.num('CD.FNI')).toBeGreaterThan(80);
    expect(p.num('CS.MINUTES')).toBeGreaterThan(60);
  });

  it('half power: about 1000 MW', () => {
    const p = plant('power-50');
    p.run(120);
    expect(p.num('FUS.P')).toBeGreaterThan(950);
    expect(p.num('FUS.P')).toBeLessThan(1050);
  });

  it('burn control follows its setpoint down and back, and stops at its density guard', () => {
    const p = plant('power-100');
    p.set('BURN.SP', 1500);
    p.run(300);
    expect(p.num('FUS.P')).toBeGreaterThan(1450);
    expect(p.num('FUS.P')).toBeLessThan(1550);
    p.set('BURN.SP', 2000);
    p.run(300);
    expect(p.num('FUS.P')).toBeGreaterThan(1950);
    p.set('BURN.SP', 2500);
    p.run(400);
    expect(p.num('PLASMA.NGFRAC')).toBeLessThan(0.9);
    expect(p.num('DISRUPT.COUNT')).toBe(0);
  });
});

describe('start-up and ramp-down', () => {
  it('breakdown needs electron-cyclotron power, then the plasma ramps to H-mode and burns', () => {
    const p = plant('hot-standby');
    expect(p.tag('PLASMA.ON')).toBe(false);
    p.run(1, { 'PLASMA.BREAKDOWN': true });
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(p.messages.join('\n')).toMatch(/Breakdown refused/);
    p.set('ECRH.P', 10);
    p.run(1, { 'PLASMA.BREAKDOWN': true });
    expect(p.tag('PLASMA.ON')).toBe(true);
    // Ramp the current, heat, raise the density: H-mode.
    p.set('IP.SP', IP_RATED);
    p.set('DENS.SP', 0.8);
    p.set('ECRH.P', 40);
    p.set('NBI.P', 20);
    p.run(90);
    expect(p.num('PLASMA.IP')).toBeGreaterThan(10.9);
    expect(p.tag('PLASMA.MODE')).toBe('H-mode');
    // Tritium in, density up, burn control: fusion power.
    p.set('FUEL.TFRAC', 50);
    p.set('SEED.RATE', 20);
    p.set('DENS.SP', 1.2);
    p.run(120);
    p.set('BURN.SP', 2000);
    p.set('DENS.MODE', 2);
    p.run(600);
    expect(p.num('FUS.P')).toBeGreaterThan(1800);
    expect(p.num('DISRUPT.COUNT')).toBe(0);
    // The ramp-up spent much of the solenoid's flux.
    expect(p.num('CS.FLUX')).toBeLessThan(150);
  });

  it('a ramp-down ends in a soft landing, with no disruption', () => {
    // The density limit falls with the current: the density comes down with it.
    const p = plant('low-power');
    p.set('IP.SP', 0);
    p.set('DENS.SP', 0.1);
    p.run(60);
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(p.messages.join('\n')).toMatch(/Soft landing/);
    expect(p.num('DISRUPT.COUNT')).toBe(0);
  });

  it('with the solenoid spent, the current falls to what the plasma drives itself', () => {
    const p = plant('low-power');
    p.s().flux = 0.5;
    const ip0 = p.num('PLASMA.IP');
    p.run(60);
    expect(p.messages.join('\n')).toMatch(/Solenoid flux exhausted/);
    expect(p.num('PLASMA.IP')).toBeLessThan(ip0 - 0.5);
  });
});

describe('disruptions', () => {
  it('losing vertical control is a vertical displacement event within seconds, mitigated when armed', () => {
    const p = plant('power-100');
    p.set('VS.AUTO', false);
    p.run(10);
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(String(p.tag('DISRUPT.LAST'))).toMatch(/mitigated: .*(vertical|predicted)/);
    expect(p.tag('MACHINE.DAMAGED')).toBe(false);
    expect(p.num('WALL.LIFE')).toBeGreaterThan(99);
  });

  it('density control keeps clear of the limit, whatever its setpoint', () => {
    const p = plant('power-100');
    p.set('DENS.MODE', 1);
    p.set('DENS.SP', 2.4);
    p.run(60);
    expect(p.tag('PLASMA.ON')).toBe(true);
    expect(p.num('PLASMA.NGFRAC')).toBeLessThan(0.87);
  });

  it('over the density limit by hand with mitigation armed: predicted and mitigated, little wall life used', () => {
    const p = plant('power-100');
    p.set('DENS.MODE', 0);
    p.set('FUEL.RATE', 4);
    p.run(60);
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(p.num('DISRUPT.COUNT')).toBe(1);
    expect(p.tag('MACHINE.DAMAGED')).toBe(false);
    expect(p.num('WALL.LIFE')).toBeGreaterThan(99);
  });

  it('the same disruption unmitigated at full current: runaway electrons burn through the wall, and the run ends', () => {
    const p = plant('power-100');
    p.set('SPI.ARMED', false);
    p.set('DENS.MODE', 0);
    p.set('FUEL.RATE', 4);
    p.run(60);
    expect(p.tag('MACHINE.DAMAGED')).toBe(true);
    expect(String(p.tag('MACHINE.DAMAGE'))).toMatch(/runaway-electron beam/);
    // The run has ended: no new plasma can be made.
    p.set('ECRH.P', 20);
    p.run(2, { 'PLASMA.BREAKDOWN': true });
    expect(p.tag('PLASMA.ON')).toBe(false);
  });

  it('firing the pellets by hand ends the plasma, mitigated', () => {
    const p = plant('power-100');
    p.run(1, { 'SPI.FIRE': true });
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(String(p.tag('DISRUPT.LAST'))).toMatch(/mitigated: plasma terminated/);
  });

  it('too much seeding radiates the plasma away: a radiative collapse', () => {
    const p = plant('power-50');
    p.set('SPI.ARMED', false);
    p.set('DENS.MODE', 1);
    p.set('ECRH.P', 0);
    p.set('NBI.P', 0);
    p.set('SEED.RATE', 100);
    p.set('DENS.SP', 1.6);
    p.run(120);
    expect(p.tag('PLASMA.ON')).toBe(false);
    expect(String(p.tag('DISRUPT.LAST'))).toMatch(/radiative collapse|density limit/);
  });
});

describe('save and load', () => {
  it('a saved plant restores exactly and carries on as the original', () => {
    const p = plant('power-100');
    p.run(5);
    const snap = JSON.parse(JSON.stringify(p.e.snapshot()));
    const q = plant('hot-standby');
    q.e.restore(snap);
    p.run(10);
    q.run(10);
    for (const id of ['FUS.P', 'PLASMA.T', 'PLASMA.Z', 'CS.FLUX']) expect(q.num(id), id).toBeCloseTo(p.num(id), 9);
  });
});
