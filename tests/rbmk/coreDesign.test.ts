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
