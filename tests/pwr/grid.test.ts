import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import type { SimEvent } from '../../src/engine/types';
import { createUnit1Model, type Unit1State } from '../../src/plants/pwr/sim/unit1';
import { BLOCK_SECONDS, dispatchAt, GRID_PROFILES, SCORE } from '../../src/plants/pwr/sim/unit1/grid';

function session(opts: { profile?: string; start?: string; randomFaults?: boolean; seed?: number } = {}) {
  const e = new SimEngine(createUnit1Model(), 'power-100');
  const events: SimEvent[] = [];
  e.command('grid.start', { profile: 'day', start: 'power-100', randomFaults: false, seed: 7, ...opts });
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) events.push(...e.stepOnce());
  };
  const tag = (id: string) => e.readTags()[id] as number;
  const st = () => JSON.parse(String(e.readTags()['GRID.STATE'])) as {
    status: string;
    money: { revenue: number; imbalance: number; trips: number; si: number; violations: number; boron: number };
    profit: number;
    multiplier: number;
    score: number;
    trips: number;
    log: { text: string }[];
  };
  const grid = () => (e.state as Unit1State).grid!;
  const messages = () => events.flatMap((ev) => (ev.kind === 'message' ? [ev.text] : []));
  return { e, run, tag, st, grid, events, messages };
}

describe('dispatch profiles', () => {
  const run = { profile: 'day', seed: 1, start: 'power-100' as const };
  it('are deterministic per seed, piecewise constant per 15-minute block and within limits', () => {
    expect(dispatchAt(run, 4000)).toEqual(dispatchAt(run, 4000));
    expect(dispatchAt(run, 3600)).toEqual(dispatchAt(run, 3600 + BLOCK_SECONDS - 1));
    let differs = false;
    for (let t = 0; t < 86400; t += BLOCK_SECONDS) {
      const d = dispatchAt(run, t);
      expect(d.target).toBeGreaterThanOrEqual(0);
      expect(d.target).toBeLessThanOrEqual(980);
      expect(d.price).toBeGreaterThan(0);
      if (dispatchAt({ ...run, seed: 2 }, t).target !== d.target) differs = true;
    }
    expect(differs).toBe(true);
  });

  it('a typical day dips overnight and peaks in the evening, with the highest prices at the peak', () => {
    const night = dispatchAt(run, 4 * 3600);
    const evening = dispatchAt(run, 19 * 3600);
    expect(night.target).toBeLessThan(720);
    expect(evening.target).toBeGreaterThan(940);
    expect(evening.price).toBeGreaterThan(2 * night.price);
  });

  it('starting from hot zero power gives the plant time to get on line', () => {
    const hzp = { ...run, start: 'hot-zero-power' as const };
    expect(dispatchAt(hzp, 0).target).toBeLessThan(100);
    expect(dispatchAt(hzp, 4 * 3600).target).toBe(dispatchAt(run, 4 * 3600).target);
  });

  it('every profile is a full day or week', () => {
    for (const p of GRID_PROFILES) expect(p.duration % 86400).toBe(0);
  });
});

describe('grid sessions', () => {
  it('start restarts the plant at the chosen state; scenarios and grid exclude each other', () => {
    const s = session({ start: 'hot-zero-power' });
    expect(s.e.initialCondition).toBe('hot-zero-power');
    expect(s.st().status).toBe('running');
    s.e.command('scenario.start', { id: 'rcp-trip' });
    expect(s.e.readTags()['GRID.STATE']).toBe('');
    s.e.command('grid.start', { profile: 'day' });
    expect((s.e.state as Unit1State).scenario).toBeNull();
    s.e.command('grid.stop', undefined);
    expect(s.e.readTags()['GRID.STATE']).toBe('');
  });

  it('earns revenue at the current price and charges imbalance outside the tolerance', () => {
    const s = session();
    s.run(600);
    const st = s.st();
    const mwe = s.tag('GEN.MWE');
    // About 10 minutes at roughly full output.
    expect(st.money.revenue).toBeGreaterThan((mwe * dispatchAt(s.grid(), 0).price * 600) / 3600 * 0.9);
    // Output (~996 MWe) is above the first target, so imbalance is charged.
    if (Math.abs(mwe - s.tag('GRID.TARGET')) > SCORE.tolerance) expect(st.money.imbalance).toBeGreaterThan(0);
    expect(st.profit).toBeCloseTo(st.money.revenue - st.money.imbalance - st.money.boron, 3);
  });

  it('auto-dispatch makes the turbine follow the target, and lowers the multiplier', () => {
    const s = session();
    s.e.setInput('GRID.AUTO_DISPATCH', true);
    // Sample mid-block: at a block boundary the target has just stepped and the turbine is still ramping.
    s.run(2 * 3600 + 10 * 60);
    expect(Math.abs(s.tag('GRID.DEVIATION'))).toBeLessThan(SCORE.tolerance);
    expect(s.st().multiplier).toBeCloseTo(1 + SCORE.autoDispatch, 3);
  });

  it('a reactor trip is charged once; manual rods raise the multiplier', () => {
    const s = session();
    s.e.setInput('ROD.MODE', 0);
    s.e.setInput('RPS.MANUAL_TRIP', true);
    s.run(1);
    s.e.setInput('RPS.MANUAL_TRIP', false);
    s.run(120);
    const st = s.st();
    expect(st.trips).toBe(1);
    expect(st.money.trips).toBe(SCORE.tripCost);
    expect(st.multiplier).toBeCloseTo(1 + SCORE.rodsManual, 2);
    expect(st.log.some((l) => l.text.startsWith('Reactor trip'))).toBe(true);
    expect(st.score).toBe(st.profit); // losses are not multiplied
  });

  it('random faults are drawn deterministically from the seed and repaired by maintenance', () => {
    const pick = (seed: number) => {
      const s = session({ randomFaults: true, seed });
      s.grid().nextFaultAt = 5;
      s.run(10);
      return { s, active: s.grid().activeFaults.map((f) => f.id), log: s.grid().log.length };
    };
    const a = pick(99);
    const b = pick(99);
    expect(a.active).toEqual(b.active);
    const { s } = a;
    if (a.active.length) {
      const f = s.grid().activeFaults[0]!;
      expect((s.e.state as Unit1State).faults[f.id]).toBe(true);
      f.until = s.grid().elapsed + 2;
      s.run(5);
      expect((s.e.state as Unit1State).faults[f.id]).toBe(false);
      expect(s.messages().some((m) => m.startsWith('Maintenance:'))).toBe(true);
    }
    expect(s.grid().nextFaultAt).toBeGreaterThan(s.grid().elapsed);
  });

  it('a session completes at its duration with a final score and slows to 1×', () => {
    const s = session();
    s.grid().elapsed = 24 * 3600 - 2;
    s.run(5);
    expect(s.st().status).toBe('complete');
    expect(s.events.some((ev) => ev.kind === 'slowdown' && ev.reason === 'Grid session complete')).toBe(true);
    expect(s.messages().some((m) => m.startsWith('GRID SESSION COMPLETE'))).toBe(true);
  });

  it('session progress survives save and restore', () => {
    const s = session();
    s.run(300);
    const snap = JSON.parse(JSON.stringify(s.e.snapshot()));
    const before = s.st();
    s.e.command('grid.stop', undefined);
    s.e.restore(snap);
    expect(s.st().money.revenue).toBeCloseTo(before.money.revenue, 6);
  });
});
