import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { createUnit2Model } from '../../src/plants/rbmk/sim/index';
import type { Unit2State } from '../../src/plants/rbmk/sim/state';

describe('choosing the core', () => {
  it('restarts with the chosen core, and later restarts keep it', () => {
    const e = new SimEngine(createUnit2Model(), 'power-100');
    expect(e.readTags({})['CORE.DESIGN']).toBe('Upgraded core');
    const r = e.command('core.design', { design: '1986', ic: 'power-50' });
    expect(r.restarted).toBe(true);
    expect(e.initialCondition).toBe('power-50');
    expect((e.state as Unit2State).core.design).toBe('1986');
    expect(e.readTags({})['CORE.DESIGN']).toBe('1986 core');
    for (let k = 0; k < 600; k++) e.stepOnce();
    expect(Number(e.readTags({})['NI.POWER.PCT'])).toBeGreaterThan(40);
    expect(e.readTags({})['AZ5.ACTIVE']).toBe(false);
    e.reset('hot-standby');
    expect((e.state as Unit2State).core.design).toBe('1986');
    e.command('core.design', { design: 'upgrade', ic: 'power-100' });
    expect((e.state as Unit2State).core.design).toBe('upgrade');
    expect(() => e.command('core.design', { design: 'graphite-free' })).toThrow(/Unknown core design/);
  });
});

describe('AZ-5 at low power in each core (chapter 10 and the replay)', () => {
  const afterAz5 = (design: string) => {
    const e = new SimEngine(createUnit2Model(), 'power-100');
    e.command('core.design', { design, ic: 'low-power' });
    const p = () => Number(e.readTags()['NI.POWER.PCT']);
    const run = (s: number, held: Record<string, boolean> = {}) => {
      for (let i = 0; i < s * 20; i++) {
        for (const [k, v] of Object.entries(held)) e.setInput(k, v);
        e.stepOnce();
      }
    };
    run(20);
    const p0 = p();
    run(0.5, { 'AZ5.MANUAL': true });
    const trace: number[] = [];
    for (let k = 0; k < 10; k++) {
      run(0.5);
      trace.push(p());
    }
    return { p0, trace };
  };

  it('the upgraded core: power falls from the first second', () => {
    const { p0, trace } = afterAz5('upgrade');
    expect(Math.max(...trace)).toBeLessThan(p0);
    expect(trace[trace.length - 1]).toBeLessThan(p0 / 5);
  });

  it('the 1986 core with its full margin: a brief rise, then down', () => {
    const { p0, trace } = afterAz5('1986');
    expect(Math.max(...trace)).toBeGreaterThan(p0 * 1.05);
    expect(Math.max(...trace)).toBeLessThan(p0 * 1.5);
    expect(trace[trace.length - 1]).toBeLessThan(p0 / 2);
  });
});
