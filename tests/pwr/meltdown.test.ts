import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { createUnit1Model } from '../../src/plants/pwr/sim/unit1/index';
import type { Unit1State } from '../../src/plants/pwr/sim/unit1/state';
import { CLAD_RUNAWAY_T, FUEL_MELT_T } from '../../src/plants/pwr/sim/unit1/step';
import { PWR } from '../../src/plants/pwr/ui/def';
import { RBMK } from '../../src/plants/rbmk/ui/def';

describe('core melt (Unit 1)', () => {
  const run = (e: SimEngine<Unit1State>, s: number) => {
    for (let i = 0; i < s * 20; i++) e.stepOnce();
  };

  it('is not reported in normal operation', () => {
    const e = new SimEngine(createUnit1Model(), 'power-100');
    run(e, 30);
    const t = e.readTags();
    expect(t['CORE.MELTED']).toBe(false);
    expect(PWR.catastrophe!(t)).toBeNull();
  });

  it('latches when the fuel reaches its melting point, says why, and survives a save', () => {
    const e = new SimEngine(createUnit1Model(), 'power-100');
    const fuel = (e.state as Unit1State).core.fuel;
    fuel.fuel = FUEL_MELT_T + 400;
    fuel.clad = CLAD_RUNAWAY_T - 100;
    e.stepOnce();
    const t = e.readTags();
    expect(t['CORE.MELTED']).toBe(true);
    expect(String(t['CORE.MELT.CAUSE'])).toMatch(/fuel centreline reached \d+ °C|cladding reached \d+ °C/);
    expect(PWR.catastrophe!(t)).toMatchObject({ title: 'The core has melted' });
    // Latched: it stays reported after the temperature falls.
    run(e, 10);
    expect(e.readTags()['CORE.MELTED']).toBe(true);
    const snap = JSON.parse(JSON.stringify(e.snapshot()));
    const f = new SimEngine(createUnit1Model(), 'power-100');
    f.restore(snap);
    expect(f.readTags()['CORE.MELTED']).toBe(true);
    // A restart clears it.
    f.reset('power-100');
    expect(f.readTags()['CORE.MELTED']).toBe(false);
  });
});

describe('the end-of-run screen rules', () => {
  it('Unit 2: a destroyed reactor, with its cause', () => {
    expect(RBMK.catastrophe!({ 'CORE.DESTROYED': false })).toBeNull();
    expect(RBMK.catastrophe!({ 'CORE.DESTROYED': true, 'CORE.DAMAGE': '276 fuel channels ruptured' })).toEqual({ title: 'The reactor has exploded', cause: '276 fuel channels ruptured' });
  });
});
