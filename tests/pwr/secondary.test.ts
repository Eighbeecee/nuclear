import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import type { InitialCondition, SimEvent } from '../../src/engine/types';
import { ARV_SETPOINT, SG_LEVEL_SETPOINT, TURBINE_RATED_RPM } from '../../src/plants/pwr/sim/params';
import { initSg, nrLevel, stepSg } from '../../src/plants/pwr/sim/secondary/steamGenerator';
import { solveHeader } from '../../src/plants/pwr/sim/secondary/steamHeader';
import { createUnit1Model } from '../../src/plants/pwr/sim/unit1';
import { hL, satP } from '../../src/sim/water/water';

function plant(ic: InitialCondition) {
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
  const tag = (id: string) => e.readTags()[id] as number;
  const str = (id: string) => e.readTags()[id];
  const press = (id: string) => {
    e.setInput(id, true);
    run(0.1);
    e.setInput(id, false);
  };
  return { e, run, tag, str, press, messages };
}

describe('steam header', () => {
  const rho = 1 / satP(6.77).vg;
  it('balances SG supply against turbine and dump loads', () => {
    const h = solveHeader({ sgPressure: [6.77, 6.77], sgSteamDensity: [rho, rho], msiv: [1, 1], gv: 0.9, dump: 0 });
    expect(h.sgFlow[0]! + h.sgFlow[1]!).toBeCloseTo(h.turbineFlow + h.dumpFlow, 6);
    expect(h.pressure).toBeLessThan(6.77);
    expect(h.pressure).toBeGreaterThan(6.4);
  });
  it('a closed MSIV isolates its SG; no load means no flow', () => {
    const h = solveHeader({ sgPressure: [6.77, 6.9], sgSteamDensity: [rho, rho], msiv: [1, 0], gv: 0.5, dump: 0 });
    expect(h.sgFlow[1]).toBe(0);
    expect(h.sgFlow[0]).toBeGreaterThan(0);
    const none = solveHeader({ sgPressure: [6.77, 6.77], sgSteamDensity: [rho, rho], msiv: [1, 1], gv: 0, dump: 0 });
    expect(none.sgFlow).toEqual([0, 0]);
  });
});

describe('steam generator', () => {
  it('swells on a load increase and shrinks on a load decrease, opposite to its inventory', () => {
    const run = (heatFrom: number, heatTo: number, steamTo: number) => {
      const sg = initSg(6.9, heatFrom);
      const m0 = sg.m;
      const l0 = nrLevel(sg);
      const hf = hL(227);
      const feed = (heatFrom * 1000) / (satP(6.9).hg - hf);
      // 8 s: voids respond within seconds, inventory change takes longer to dominate.
      for (let i = 0; i < 20 * 8; i++) stepSg(sg, { heatMW: heatTo, feed, hFeed: hf, afw: 0, hAfw: 0, steamToHeader: steamTo }, 0.05);
      return { dLevel: nrLevel(sg) - l0, dMass: sg.m - m0 };
    };
    const up = run(750, 1100, 600);
    expect(up.dLevel).toBeGreaterThan(0); // swell
    expect(up.dMass).toBeLessThan(0);
    const down = run(1100, 300, 200);
    expect(down.dLevel).toBeLessThan(0); // shrink
    expect(down.dMass).toBeGreaterThan(0);
  });
});

describe('secondary plant operation', () => {
  it('3-element feed control restores SG level after a load change', () => {
    const p = plant('power-50');
    p.e.setInput('TURB.LOAD.SP', p.tag('GEN.MWE') + 100);
    p.run(1500);
    expect(Math.abs(p.tag('SG.1.NR') - SG_LEVEL_SETPOINT)).toBeLessThan(1);
    expect(Math.abs(p.tag('SG.2.NR') - SG_LEVEL_SETPOINT)).toBeLessThan(1);
    expect(p.tag('SG.1.FEED')).toBeCloseTo(p.tag('SG.1.STEAM'), 0);
  });

  it('turbine trip above 50 % trips the reactor; below it the steam dumps carry the load', () => {
    const hi = plant('power-100');
    hi.press('TURB.TRIP');
    hi.run(1);
    expect(hi.str('RPS.TRIP_CAUSE')).toBe('Turbine trip');

    const lo = plant('power-50');
    const counter0 = lo.tag('ROD.OVERLAP.COUNTER');
    lo.press('TURB.TRIP');
    lo.run(20);
    expect(lo.str('RPS.TRIPPED')).toBe(false);
    expect(lo.tag('DUMP.FLOW')).toBeGreaterThan(300); // dumps take the steam at first
    lo.run(900);
    // Auto rods drive Tavg back toward no-load, cutting power; the reactor stays up.
    expect(lo.str('RPS.TRIPPED')).toBe(false);
    expect(lo.tag('ROD.OVERLAP.COUNTER')).toBeLessThan(counter0 - 50);
    expect(lo.tag('NI.PR.PCT')).toBeLessThan(30);
    expect(lo.tag('RCS.TAVG')).toBeLessThan(296);
  });

  it('turbine can be re-latched, held at speed, synchronised and loaded', () => {
    const p = plant('power-50');
    p.press('TURB.TRIP');
    p.run(30);
    expect(p.tag('TURB.SPEED')).toBeLessThan(TURBINE_RATED_RPM - 10);
    p.press('TURB.LATCH');
    expect(p.messages()).toContain('Turbine latched');
    // Early sync attempt is refused while off speed.
    p.press('TURB.SYNC');
    expect(p.messages().some((m) => m.startsWith('Synchronising refused'))).toBe(true);
    p.run(240);
    expect(Math.abs(p.tag('TURB.SPEED') - TURBINE_RATED_RPM)).toBeLessThan(5);
    p.press('TURB.SYNC');
    expect(p.e.readTags()['GEN.BREAKER']).toBe(true);
    p.e.setInput('TURB.LOAD.SP', 300);
    p.e.setInput('TURB.LOAD.RATE', 60);
    p.run(400);
    expect(p.tag('GEN.MWE')).toBeCloseTo(300, 0);
    expect(p.tag('DUMP.FLOW')).toBeLessThan(250); // turbine took steam back from the dumps
  });

  it('loss of both main feed pumps: AFW auto-starts and the reactor trips on SG low-low level', () => {
    const p = plant('power-100');
    p.e.setInput('MFW.RUN', false);
    expect(p.run(120, () => p.e.readTags()['RPS.TRIPPED'] === true)).toBe(true);
    expect(p.str('RPS.TRIP_CAUSE')).toBe('SG level low-low');
    expect(p.messages()).toContain('AFW pumps auto-started: loss of main feedwater');
    p.run(900);
    expect(p.tag('SG.1.AFW') + p.tag('SG.1.NR')).toBeGreaterThan(0); // feeding or recovered
    expect(p.tag('SG.1.TUBES')).toBeGreaterThan(50);
  });

  it('closing the MSIVs at hot standby: the SGs pressurise and the ARVs relieve in auto', () => {
    const p = plant('hot-standby');
    p.e.setInput('MSIV.OPEN', false);
    expect(p.run(3600, () => p.tag('SG.1.ARV') > 0)).toBe(true);
    expect(p.tag('SG.1.PRESS')).toBeGreaterThan(ARV_SETPOINT);
    p.run(600);
    expect(p.tag('SG.1.PRESS')).toBeLessThan(ARV_SETPOINT + 0.3);
    expect(p.tag('MSIV.1.POS')).toBe(0);
    expect(p.tag('MSIV.2.POS')).toBe(0);
  });

  it('conserves secondary mass: SG inventory change equals feed + AFW − steam', () => {
    const p = plant('power-100');
    p.e.setInput('ROD.MODE', 0);
    const m0 = p.tag('SG.1.MASS') * 1000;
    let net = 0;
    p.e.setInput('TURB.LOAD.SP', 700);
    p.e.setInput('TURB.LOAD.RATE', 100);
    for (let i = 0; i < 300 * 20; i++) {
      p.e.stepOnce();
      const t = p.e.readTags();
      net += ((t['SG.1.FEED'] as number) + (t['SG.1.AFW'] as number) - (t['SG.1.STEAM'] as number)) * 0.05;
    }
    expect(Math.abs(p.tag('SG.1.MASS') * 1000 - m0 - net)).toBeLessThan(1);
  });
});
