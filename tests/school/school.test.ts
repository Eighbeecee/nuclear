import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import { createUnit1Model } from '../../src/plants/pwr/sim/unit1/index';
import { TUTORIALS as PWR_TUTORIALS } from '../../src/plants/pwr/sim/unit1/tutorials';
import { SCREENS as PWR_SCREENS } from '../../src/plants/pwr/ui/screens';
import { createUnit2Model } from '../../src/plants/rbmk/sim/index';
import { TUTORIALS as RBMK_TUTORIALS } from '../../src/plants/rbmk/sim/tutorials';
import { SCREENS as RBMK_SCREENS } from '../../src/plants/rbmk/ui/screens';
import { DEFAULT_KINETICS } from '../../src/plants/pwr/sim/core/kinetics';
import { condTags, evalCond } from '../../src/sim/procedures/evaluate';
import { CHAIN_SOURCE, createSchoolModel, SCHOOL_TAGS, stablePeriod, type SchoolState } from '../../src/school/benches';
import { CHAPTERS } from '../../src/school/chapters';

const PLANTS = {
  pwr: { tags: new Set(createUnit1Model().tags.map((t) => t.id)), screens: new Set(PWR_SCREENS.map((s) => s.id)), tutorials: new Set(PWR_TUTORIALS.map((t) => t.id)) },
  rbmk: { tags: new Set(createUnit2Model().tags.map((t) => t.id)), screens: new Set(RBMK_SCREENS.map((s) => s.id)), tutorials: new Set(RBMK_TUTORIALS.map((t) => t.id)) },
};

describe('the course is sound', () => {
  it('chapters are numbered 1–11 with unique ids', () => {
    expect(CHAPTERS.map((c) => c.number)).toEqual(Array.from({ length: 11 }, (_, i) => i + 1));
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
  });

  for (const ch of CHAPTERS.filter((c) => !c.coming)) {
    it(`chapter ${ch.number} (${ch.title}) names only real tags, screens and tutorials, and every answer is valid`, () => {
      expect(ch.cards.length).toBeGreaterThanOrEqual(3);
      expect(ch.checks.length).toBeGreaterThanOrEqual(2);
      expect(ch.compare.length).toBeGreaterThanOrEqual(2);
      expect(ch.bridges.length).toBeGreaterThanOrEqual(1);
      expect(['chain', 'moderation', 'kinetics']).toContain(ch.bench);
      const benchTags = new Set(SCHOOL_TAGS.map((t) => t.id));
      const ids = new Set<string>();
      for (const q of ch.checks) {
        expect(ids.has(q.id), q.id).toBe(false);
        ids.add(q.id);
        if (q.kind === 'choice') expect(q.answer).toBeLessThan(q.options.length);
        if (q.kind === 'number') expect(q.tolerance).toBeGreaterThan(0);
        if (q.kind === 'bench') for (const t of condTags(q.check)) expect(benchTags, `${q.id}: ${t}`).toContain(t);
        expect(q.explain.length).toBeGreaterThan(10);
      }
      for (const b of ch.bridges) {
        if (b.plant === 'grid') continue;
        const p = PLANTS[b.plant];
        if (b.screen) expect(p.screens, b.id).toContain(b.screen);
        if (b.tutorial) expect(p.tutorials, b.id).toContain(b.tutorial);
        for (const t of b.focus ?? []) expect(p.tags, `${b.id}: ${t}`).toContain(t);
      }
    });
  }
});

function bench() {
  const e = new SimEngine(createSchoolModel(), 'cold-shutdown');
  const run = (s: number) => {
    for (let k = 0; k < Math.round(s / 0.05); k++) e.stepOnce();
  };
  const tags = () => e.readTags({});
  return { e, run, tags, st: () => e.state as SchoolState };
}

describe('the benches', () => {
  it('chain: k = 1 holds, k > 1 grows as k^g, and a source settles a subcritical core at S/(1 − k)', () => {
    const b = bench();
    b.run(10.01);
    expect(b.tags()['CHAIN.N']).toBe(1000);
    b.e.setInput('CHAIN.K.SET', 1.1);
    b.run(5);
    expect(Number(b.tags()['CHAIN.N'])).toBeCloseTo(1000 * 1.1 ** 5, 3);
    expect(b.tags()['CHAIN.RHO']).toBeCloseTo(9090.9, 0);
    // The chapter 1 bench check.
    b.e.setInput('CHAIN.K.SET', 0.95);
    b.e.setInput('CHAIN.SOURCE', true);
    b.e.setInput('CHAIN.RESET', true);
    b.run(0.05);
    b.e.setInput('CHAIN.RESET', false);
    b.run(200);
    expect(Number(b.tags()['CHAIN.N'])).toBeCloseTo(CHAIN_SOURCE / 0.05, 0);
    const q = CHAPTERS[0]!.checks.find((c) => c.kind === 'bench')!;
    expect(q.kind === 'bench' && evalCond(q.check, b.tags())).toBe(true);
  });

  it('moderation: the void effects quoted in chapter 2', () => {
    const b = bench();
    b.e.setInput('MOD.VOID.SET', 50);
    b.run(0.1);
    const t = b.tags();
    expect(Number(t['MOD.RHO.PWR'])).toBeLessThan(-1000);
    expect(Number(t['MOD.RHO.RBMK86'])).toBeCloseTo(1350, 0);
    expect(Number(t['MOD.RHO.RBMKUP'])).toBeCloseTo(250, 0);
    expect(Number(t['MOD.BETA.RBMK86'])).toBeCloseTo(2.8, 1);
  });

  it('kinetics: the power grows on the stable period from the inhour relation', () => {
    const b = bench();
    b.e.setInput('KIN.RHO.SET', 100);
    b.run(120); // let the prompt jump and transients die away
    const n0 = b.st().kin.k.n;
    b.run(60);
    const measured = 60 / Math.log(b.st().kin.k.n / n0);
    const T = stablePeriod(0.001, DEFAULT_KINETICS);
    expect(T).toBeCloseTo(54.9, 0);
    expect(measured).toBeCloseTo(T, -0.5);
    expect(Number(b.tags()['KIN.PERIOD'])).toBeCloseTo(T, 3);
    expect(Number(b.tags()['KIN.SUR'])).toBeCloseTo(26.06 / T, 3);
  });

  it('kinetics: the chapter 3 bench check is met at about 90 pcm, and Unit 2 fuel is more dollars', () => {
    const b = bench();
    b.e.setInput('KIN.RHO.SET', 90);
    b.run(1);
    const q = CHAPTERS[2]!.checks.find((c) => c.kind === 'bench')!;
    expect(q.kind === 'bench' && evalCond(q.check, b.tags())).toBe(true);
    b.e.setInput('KIN.FUEL', 1);
    b.run(1);
    expect(Number(b.tags()['KIN.DOLLARS'])).toBeCloseTo(90 / 480, 3);
    expect(Number(b.tags()['KIN.PERIOD'])).toBeLessThan(50);
  });

  it('kinetics: without delayed neutrons, 100 pcm runs away within a second', () => {
    const b = bench();
    b.e.setInput('KIN.DELAYED', false);
    b.e.setInput('KIN.RHO.SET', 100);
    b.run(1);
    expect(b.tags()['KIN.RUNAWAY']).toBe(true);
    expect(Number(b.tags()['KIN.PERIOD'])).toBeCloseTo(0.02, 5);
    // Delayed neutrons back on: a fresh start, under control.
    b.e.setInput('KIN.DELAYED', true);
    b.run(1);
    expect(b.tags()['KIN.RUNAWAY']).toBe(false);
  });
});
