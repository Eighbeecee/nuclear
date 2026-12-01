import { describe, expect, it } from 'vitest';
import { currentOrder, gridCommand, newGrid, stepGrid } from '../../src/sim/grid/grid';
import type { GridState, UnitLink } from '../../src/sim/grid/types';

const unit = (id: 'u1' | 'u2', mwe: number, online = true): UnitLink => ({ id, label: id, mwe, online, rated: 1000, inertia: 4 * 1100, cost: 12 });

function rig(o: Parameters<typeof newGrid>[0] = {}) {
  const units = [unit('u1', 990), unit('u2', 960)];
  const sys = newGrid({ units, ...o });
  const msgs: string[] = [];
  let nadir = 1;
  const run = (s: number) => {
    for (let k = 0; k < Math.round(s / 0.05); k++) {
      stepGrid(sys, units, 0.05, (m) => msgs.push(m));
      if (!sys.dead) nadir = Math.min(nadir, sys.f);
    }
  };
  const cmd = (name: string, args?: unknown) => gridCommand(sys, name, args, units, (m) => msgs.push(m));
  return { sys, units, msgs, run, cmd, nadir: () => nadir, dev: () => (sys.f - 1) * sys.f0 };
}

const dev = (sys: GridState) => (sys.f - 1) * sys.f0;

describe('grid model', () => {
  it('starts balanced at nominal frequency and stays there', () => {
    const r = rig({ startHour: 12 });
    r.run(600);
    expect(Math.abs(r.dev())).toBeLessThan(0.05);
    expect(Math.abs(r.sys.ace)).toBeLessThan(60);
    expect(r.sys.reserve).toBeGreaterThan(600);
    expect(r.sys.score.inBand / r.sys.score.seconds).toBe(1);
  });

  it('a unit trip: frequency dips, the neighbour and governors hold it, AGC restores the tie schedule', () => {
    const r = rig({ startHour: 12 });
    r.run(30);
    r.units[0]!.online = false;
    r.units[0]!.mwe = 0;
    r.run(20);
    expect(r.nadir()).toBeLessThan(1 - 0.03 / 50);
    expect(r.nadir()).toBeGreaterThan(1 - 0.5 / 50);
    expect(r.sys.tie.flow).toBeLessThan(-300); // importing to cover the loss
    // AGC alone has only the headroom of what is running: the dispatcher starts gas and raises coal.
    r.run(300);
    expect(r.sys.ace).toBeLessThan(-300);
    for (const id of ['gas2', 'gas3', 'gas4']) r.cmd('sys.gen.start', { id });
    for (const id of ['coal1', 'coal2']) r.cmd('sys.gen.set', { id, mw: 600 });
    r.run(1800);
    expect(Math.abs(r.sys.ace)).toBeLessThan(200);
    expect(Math.abs(r.sys.tie.flow - r.sys.tie.scheduled)).toBeLessThan(150);
    expect(Math.abs(r.dev())).toBeLessThan(0.05);
  });

  it('as an island the same trip falls further and sheds load in stages', () => {
    const r = rig({ startHour: 18, tie: false });
    r.run(30);
    r.units[0]!.online = false;
    r.units[0]!.mwe = 0;
    r.run(60);
    expect(r.nadir()).toBeLessThan(1 - 0.8 / 50);
    expect(r.sys.load.ufls).toBeGreaterThan(0);
    expect(r.sys.dead).toBe(false);
    expect(r.msgs.some((m) => /load shedding stage 1/.test(m))).toBe(true);
    r.run(900);
    expect(Math.abs(r.dev())).toBeLessThan(0.2);
    expect(r.sys.score.ens).toBeGreaterThan(0);
  });

  it('collapses when far too little is left, and black-starts from hydro', () => {
    const r = rig({ startHour: 18, tie: false });
    r.cmd('sys.ufls', { armed: false });
    r.units[0]!.online = r.units[1]!.online = false;
    r.units[0]!.mwe = r.units[1]!.mwe = 0;
    r.run(30);
    expect(r.sys.dead).toBe(true);
    expect(r.msgs.some((m) => /COLLAPSE/.test(m))).toBe(true);
    expect(() => r.cmd('sys.gen.start', { id: 'gas1' })).toThrow(/live grid/);
    r.cmd('sys.gen.start', { id: 'hydro' });
    r.run(200);
    expect(r.sys.dead).toBe(false);
    expect(r.sys.f).toBeCloseTo(1, 2);
    // Wind and solar stay off until reconnected.
    expect(r.sys.gens.find((g) => g.id === 'wind')!.p).toBe(0);
    for (let k = 0; k < 4; k++) {
      r.cmd('sys.restore');
      r.run(60);
      expect(r.sys.dead).toBe(false);
    }
    // Small blocks: about 6 % of the hydro's 800 MW each.
    expect(r.sys.load.connected).toBeGreaterThan(0.03);
    expect(r.sys.loadMW).toBeGreaterThan(150);
    expect(Math.abs(r.dev())).toBeLessThan(0.3);
    // With the grid live, gas can start.
    r.cmd('sys.gen.start', { id: 'gas1' });
  });

  it('trips the tie when it is overloaded', () => {
    const r = rig({ startHour: 12 });
    r.sys.tie.limit = 200;
    r.units[0]!.online = false;
    r.units[0]!.mwe = 0;
    r.run(20);
    expect(r.sys.tie.connected).toBe(false);
    expect(r.msgs.some((m) => /Tie-line tripped/.test(m))).toBe(true);
    if (Math.abs(r.dev()) > 0.1) expect(() => r.cmd('sys.tie.close')).toThrow(/within 0.1 Hz/);
  });

  it('orders: acknowledged, met within tolerance, late when missed', () => {
    const r = rig({ startHour: 12 });
    r.sys.autoCrew.u1 = false;
    r.cmd('sys.order', { unit: 'u1', target: 800, minutes: 1 });
    const o = currentOrder(r.sys, 'u1')!;
    expect(o.ackedAt).toBeUndefined();
    r.cmd('sys.order.ack', { unit: 'u1' });
    expect(o.ackedAt).toBe(r.sys.t);
    r.run(30);
    r.units[0]!.mwe = 805;
    r.run(1);
    expect(o.status).toBe('met');
    r.cmd('sys.order', { unit: 'u2', target: 500, minutes: 1 });
    r.run(70);
    expect(currentOrder(r.sys, 'u2')!.status).toBe('late');
    // Auto crews acknowledge at once.
    r.cmd('sys.order', { unit: 'u2', target: 960, minutes: 5 });
    expect(currentOrder(r.sys, 'u2')!.ackedAt).toBeDefined();
  });

  it('follows the load through a morning ramp with gas started and hydro on AGC', () => {
    const r = rig({ startHour: 6 });
    for (const id of ['gas1', 'gas2']) r.cmd('sys.gen.start', { id });
    for (let k = 0; k < 12; k++) {
      r.run(300);
      expect(Math.abs(r.dev())).toBeLessThan(0.2);
    }
    expect(r.sys.gens.find((g) => g.id === 'gas1')!.online).toBe(true);
    expect(r.sys.score.cost).toBeGreaterThan(r.sys.score.refCost * 0.8);
  });

  it('is deterministic for a seed', () => {
    const a = rig({ seed: 9 });
    const b = rig({ seed: 9 });
    a.run(120);
    b.run(120);
    expect(dev(a.sys)).toBe(dev(b.sys));
  });
});
