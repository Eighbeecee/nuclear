import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { createUnit2Model, type Unit2State } from '../../src/plants/rbmk/sim';
import { TUTORIALS } from '../../src/plants/rbmk/sim/tutorials';

function tut(id: string) {
  const e = new SimEngine(createUnit2Model(), 'power-100');
  e.command('tutorial.start', { id });
  const tag = (k: string) => Number(e.readTags()[k]);
  const st = () => JSON.parse(String(e.readTags()['TUT.STATE']) || 'null') as { status: string; index: number; total: number; message: string; step: { title: string } } | null;
  /** Run until `until` is true or `seconds` pass; returns whether it became true. */
  const run = (seconds: number, until?: () => boolean, every = 20) => {
    for (let i = 0; i < seconds * 20; i++) {
      e.stepOnce();
      if (until && i % every === 0 && until()) return true;
    }
    return until ? until() : true;
  };
  const next = () => e.command('tutorial.next', undefined);
  const step = () => st()!.index;
  const hold = (input: string, seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) {
      e.setInput(input, true);
      e.stepOnce();
    }
    e.setInput(input, false);
  };
  return { e, run, tag, st, next, step, hold, s: () => e.state as Unit2State };
}

describe('tutorials', () => {
  it('every tutorial starts at its initial condition with step 1 showing', () => {
    for (const d of TUTORIALS) {
      const t = tut(d.id);
      expect(t.e.initialCondition).toBe(d.ic);
      expect(t.st()).toMatchObject({ index: 0, total: d.steps.length, status: 'running' });
      t.run(5);
      expect(t.st()?.status).toBe('running');
    }
  });

  it('1 (heat-up) can be completed by following its steps', () => {
    const t = tut('tut-heatup');
    t.next();
    t.next();
    for (const k of [2, 3, 6, 7]) t.e.setInput(`MCP.${k}.RUN`, true);
    expect(t.run(60, () => t.step() >= 3)).toBe(true);
    t.e.setInput('MFP.RUN', true);
    t.e.setInput('FW.1.MODE', 1);
    t.e.setInput('FW.2.MODE', 1);
    t.e.setInput('BLOWDOWN', 20);
    expect(t.run(5, () => t.step() >= 4)).toBe(true);
    t.e.setInput('PRESS.SP', 5.5);
    expect(t.run(5, () => t.step() >= 5)).toBe(true);
    t.e.setInput('COOLDOWN.RUN', false);
    expect(t.run(5, () => t.step() >= 6)).toBe(true);
    expect(t.run(6 * 3600, () => t.step() >= 8, 400)).toBe(true);
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.e.readTags()['ALARM.LIST']).toBe('—');
  }, 300_000);

  it('2 (approach to criticality) can be completed by a careful operator', () => {
    const t = tut('tut-startup');
    t.next();
    t.e.setInput('ROD.GROUP', 9);
    expect(t.run(2, () => t.step() >= 2)).toBe(true);
    // All manual rods together while far from critical; near it (power up fourfold), one group at a time in short pulls.
    const p0 = t.tag('NI.POWER.PCT');
    for (let k = 0; k < 1500 && t.step() === 2; k++) {
      const per = t.tag('NI.PERIOD.S');
      const near = t.tag('NI.POWER.PCT') > 4 * p0;
      if (near) {
        // Up to four rods from different zones, refreshed as they come fully out.
        const pos = t.s().core.rods.pos;
        if (!t.s().ctl.selected.some((i) => pos[i]! > 0)) {
          t.e.command('rods.clear', undefined);
          const zones = new Set<number>();
          for (const r of RODS) if (r.kind === 'RR' && pos[r.i]! > 0 && !zones.has(r.zone) && zones.size < 4) {
            zones.add(r.zone);
            t.e.command('rods.toggle', { i: r.i });
          }
        }
        t.e.setInput('ROD.GROUP', 0);
      }
      if (per < 0 || per > (near ? 200 : 120)) t.hold('ROD.OUT', near ? 0.25 : 0.5);
      t.run(near ? 20 : 15, () => t.step() > 2);
    }
    expect(t.step()).toBe(3);
    // Level off between 1 and 5 %.
    for (let k = 0; k < 400 && t.step() === 3; k++) {
      const p = t.tag('NI.POWER.PCT');
      const per = t.tag('NI.PERIOD.S');
      if (per > 0 && (p > 3 || per < 120)) t.hold('ROD.IN', 0.5);
      else if (p < 1.5 && (per < 0 || per > 200)) t.hold('ROD.OUT', 0.5);
      t.run(10, () => t.step() > 3);
    }
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.s().az5.active).toBe(false);
  }, 300_000);

  it('3 (raising power, turbine on line) can be completed by following its steps', () => {
    const t = tut('tut-power');
    t.hold('TG.1.LATCH', 0.5);
    expect(t.run(1200, () => t.step() >= 1, 200)).toBe(true);
    t.hold('TG.1.SYNC', 0.5);
    expect(t.run(10, () => t.step() >= 2)).toBe(true);
    t.e.setInput('PRESS.MODE', 0);
    expect(t.run(30, () => t.step() >= 3)).toBe(true);
    // Manual rods to about 20 %.
    t.e.setInput('ROD.GROUP', 9);
    for (let k = 0; k < 300 && t.step() === 3; k++) {
      const p = t.tag('NI.POWER.PCT');
      const per = t.tag('NI.PERIOD.S');
      if (p < 20 && (per < 0 || per > 150)) t.hold('ROD.OUT', 0.25);
      else if (p > 26 || (per > 0 && per < 60)) t.hold('ROD.IN', 0.25);
      t.run(15, () => t.step() > 3);
    }
    expect(t.step()).toBe(4);
    t.e.setInput('REG.SP', Math.round(t.tag('NI.POWER.MW')));
    t.e.setInput('REG.MODE', 2);
    expect(t.run(5, () => t.step() >= 5)).toBe(true);
    t.e.setInput('REG.SP', 1600);
    expect(t.run(3600, () => t.step() >= 6, 200)).toBe(true);
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.s().az5.active).toBe(false);
  }, 300_000);

  it('4 (shutdown) can be completed by following its steps', () => {
    const t = tut('tut-shutdown');
    t.e.setInput('REG.SP', 1000);
    expect(t.run(3600, () => t.step() >= 1, 200)).toBe(true);
    t.e.setInput('PRESS.MODE', 1);
    expect(t.run(5, () => t.step() >= 2)).toBe(true);
    t.e.setInput('REG.MODE', 0);
    t.e.setInput('ROD.GROUP', 9);
    for (let k = 0; k < 200 && t.step() === 2; k++) {
      t.hold('ROD.IN', 1);
      t.run(10, () => t.step() > 2);
    }
    expect(t.step()).toBe(3);
    t.hold('TG.1.TRIP', 0.5);
    t.hold('TG.2.TRIP', 0.5);
    expect(t.run(10, () => t.step() >= 4)).toBe(true);
    t.hold('AZ5.MANUAL', 0.5);
    expect(t.run(600, () => t.step() >= 5)).toBe(true);
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.st()?.status).toBe('running');
  }, 300_000);

  it('5 (ORM and xenon) can be completed by following its steps', () => {
    const t = tut('tut-orm');
    t.next();
    t.hold('ORM.REQUEST', 0.5);
    expect(t.run(5, () => t.step() >= 2)).toBe(true);
    t.e.setInput('REG.SP', 1600);
    expect(t.run(3600, () => t.step() >= 3, 200)).toBe(true);
    t.e.setInput('ORM.LIVE', true);
    expect(t.run(6 * 3600, () => t.step() >= 4, 400)).toBe(true);
    t.next();
    expect(t.st()?.step.title).toBe('Tutorial complete');
    expect(t.s().az5.active).toBe(false);
  }, 300_000);

  it('a trip ends a tutorial with an explanation, except in the shutdown tutorial', () => {
    const t = tut('tut-power');
    t.hold('AZ5.MANUAL', 0.5);
    t.run(3);
    expect(t.st()?.status).toBe('failed');
    const u = tut('tut-shutdown');
    u.hold('AZ5.MANUAL', 0.5);
    u.run(3);
    expect(u.st()?.status).toBe('running');
  });
});

import { RODS } from '../../src/plants/rbmk/sim/lattice';

describe('the 1986 replay', () => {
  it('plays the last minute of Unit 4 by itself, narrating each moment, and ends with the core destroyed', () => {
    const t = tut('replay-1986');
    expect(t.s().core.design).toBe('1986');
    expect(t.tag('ROD.ORM')).toBeLessThan(10);
    const titles: string[] = [];
    const seen = () => {
      const st = t.st()!;
      if (titles[titles.length - 1] !== st.step.title) titles.push(st.step.title);
      return false;
    };
    // Nobody touches anything: the replay presses the turbine trip and AZ-5 itself.
    t.run(80, seen, 4);
    expect(t.tag('TG.2.SPEED')).toBeLessThan(2900);
    expect(t.s().az5.active || t.s().damage.destroyed).toBe(true);
    expect(t.s().damage.destroyed).toBe(true);
    expect(t.st()).toMatchObject({ status: 'running', step: { title: 'The reactor is destroyed' } });
    // Every moment was shown on the way, in order.
    expect(titles).toEqual(['Where the night has led', 'A margin of seven rods', 'Eight pumps, water near boiling', 'The test begins', 'Less flow, more steam', 'A slow creep', 'AZ-5', 'The positive scram', 'Runaway', 'The reactor is destroyed']);
    // The last two are read at the reader's pace, and finish the replay.
    t.next();
    t.next();
    expect(t.st()?.status).toBe('complete');
  });

  it('cannot be wound back or hurried past a moment that acts on the plant', () => {
    const t = tut('replay-1986');
    t.next();
    t.e.command('tutorial.back', undefined);
    expect(t.step()).toBe(0);
    t.run(4);
    expect(t.step()).toBe(1);
  });
});
