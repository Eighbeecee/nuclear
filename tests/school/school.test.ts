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
import { BANK_WORTH, CHANNELS, channelState, rodDiff, rodWorth, SCHOOL2_TAGS } from '../../src/school/benches2';
import { decayFraction, droopSettle, SCHOOL3_TAGS, XE_SPEED } from '../../src/school/benches3';
import { CHAPTERS } from '../../src/school/chapters';
import { answerRight, finalScore } from '../../src/school/final';
import { GRID_TUTORIALS } from '../../src/plants/grid/sim/tutorial';
import { createFusionModel } from '../../src/plants/fusion/sim/index';
import { TUTORIALS as FUSION_TUTORIALS } from '../../src/plants/fusion/sim/tutorials';
import { SCREENS as FUSION_SCREENS } from '../../src/plants/fusion/ui/screens';
import { SCHOOL4_TAGS } from '../../src/school/benches4';

const PLANTS = {
  pwr: { tags: new Set(createUnit1Model().tags.map((t) => t.id)), screens: new Set(PWR_SCREENS.map((s) => s.id)), tutorials: new Set(PWR_TUTORIALS.map((t) => t.id)) },
  rbmk: { tags: new Set(createUnit2Model().tags.map((t) => t.id)), screens: new Set(RBMK_SCREENS.map((s) => s.id)), tutorials: new Set(RBMK_TUTORIALS.map((t) => t.id)) },
  fusion: { tags: new Set(createFusionModel().tags.map((t) => t.id)), screens: new Set(FUSION_SCREENS.map((s) => s.id)), tutorials: new Set(FUSION_TUTORIALS.map((t) => t.id)) },
};

describe('the course is sound', () => {
  it('chapters are numbered 1–12 with unique ids', () => {
    expect(CHAPTERS.map((c) => c.number)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
  });

  for (const ch of CHAPTERS.filter((c) => !c.coming)) {
    it(`chapter ${ch.number} (${ch.title}) names only real tags, screens and tutorials, and every answer is valid`, () => {
      expect(ch.cards.length).toBeGreaterThanOrEqual(3);
      expect(ch.checks.length).toBeGreaterThanOrEqual(2);
      expect(ch.compare.length).toBeGreaterThanOrEqual(2);
      expect(ch.bridges.length).toBeGreaterThanOrEqual(1);
      // Chapters 1–9 and 12 each have a bench; 10 and 11 work on the plants themselves.
      if (ch.number <= 9 || ch.number === 12) expect(['chain', 'moderation', 'kinetics', 'rods', 'feedback', 'channel', 'droop', 'xenon', 'decay', 'burn']).toContain(ch.bench);
      else expect(ch.bench).toBeUndefined();
      const benchTags = new Set([...SCHOOL_TAGS, ...SCHOOL2_TAGS, ...SCHOOL3_TAGS, ...SCHOOL4_TAGS].map((t) => t.id));
      const ids = new Set<string>();
      for (const q of ch.checks) {
        expect(ids.has(q.id), q.id).toBe(false);
        ids.add(q.id);
        if (q.kind === 'choice') expect(q.answer).toBeLessThan(q.options.length);
        if (q.kind === 'number') expect(q.tolerance).toBeGreaterThan(0);
        if (q.kind === 'bench') for (const t of condTags(q.check)) expect(benchTags, `${q.id}: ${t}`).toContain(t);
        expect(q.explain.length).toBeGreaterThan(10);
      }
      for (const b of [...ch.bridges, ...(ch.final?.tasks ?? [])]) {
        if (b.plant === 'grid') {
          if (b.tutorial) expect(GRID_TUTORIALS.map((t) => t.id), b.id).toContain(b.tutorial);
          continue;
        }
        const p = PLANTS[b.plant];
        if (b.screen) expect(p.screens, b.id).toContain(b.screen);
        if (b.tutorial) expect(p.tutorials, b.id).toContain(b.tutorial);
        for (const t of b.focus ?? []) expect(p.tags, `${b.id}: ${t}`).toContain(t);
      }
    });
  }
});

describe('chapters 10 and 11', () => {
  it('every chapter is written, and only the last carries the final check', () => {
    expect(CHAPTERS.every((c) => !c.coming)).toBe(true);
    expect(CHAPTERS.filter((c) => c.final).map((c) => c.id)).toEqual(['operator']);
  });

  it('chapter 10 bridges to the 1986 replay on Unit 2', () => {
    const ch = CHAPTERS.find((c) => c.id === 'safety')!;
    expect(ch.bridges.find((b) => b.tutorial === 'replay-1986')?.plant).toBe('rbmk');
    expect(RBMK_TUTORIALS.find((t) => t.id === 'replay-1986')?.replay).toBe(true);
  });

  it('chapter 11 is a first shift through every tutorial on both units and the grid', () => {
    const ch = CHAPTERS.find((c) => c.id === 'operator')!;
    const tuts = ch.bridges.map((b) => `${b.plant}:${b.tutorial}`);
    for (const t of PWR_TUTORIALS) expect(tuts).toContain(`pwr:${t.id}`);
    for (const t of RBMK_TUTORIALS.filter((x) => !x.replay)) expect(tuts).toContain(`rbmk:${t.id}`);
    expect(tuts).toContain('grid:dispatcher-basics');
  });
});

describe('the final check', () => {
  const f = CHAPTERS.find((c) => c.final)!.final!;
  const right = Object.fromEntries(f.questions.map((q) => [q.id, q.answer]));
  const none = () => false;
  const all = () => true;

  it('is sound: unique ids, valid answers, questions from across the course, four plant tasks', () => {
    const ids = [...f.questions.map((q) => q.id), ...f.tasks.map((t) => t.id)];
    expect(new Set(ids).size).toBe(ids.length);
    const checkIds = new Set(CHAPTERS.flatMap((c) => c.checks.map((q) => q.id)));
    for (const q of f.questions) {
      expect(checkIds.has(q.id), q.id).toBe(false);
      if (q.kind === 'choice') expect(q.answer).toBeLessThan(q.options.length);
      else expect(q.tolerance).toBeGreaterThan(0);
      expect(answerRight(f, q.id, q.answer)).toBe(true);
      expect(q.explain.length).toBeGreaterThan(10);
    }
    expect(f.questions.length).toBeGreaterThanOrEqual(10);
    expect(f.tasks.length).toBe(4);
    expect(f.tasks.every((t) => t.tutorial)).toBe(true);
  });

  it('scores a point a question and two a plant task, and passes at 80 %', () => {
    const max = f.questions.length + f.tasks.length * 2;
    expect(finalScore(f, right, all)).toMatchObject({ points: max, max, finished: true, passed: true });
    expect(finalScore(f, {}, none)).toMatchObject({ points: 0, finished: false, passed: false });
    // Every question right but no plant task: 12 of 20 is short of 16.
    expect(finalScore(f, right, none)).toMatchObject({ points: f.questions.length, needed: Math.ceil(max * 0.8), passed: false });
    // Not finished until every question is answered, however many points.
    const most = Object.fromEntries(Object.entries(right).slice(1));
    expect(finalScore(f, most, all)).toMatchObject({ finished: false, passed: false });
    // Two wrong answers with every task done still pass (18 of 20); five wrong do not (15).
    const wrong = (n: number) => ({ ...right, ...Object.fromEntries(f.questions.slice(0, n).map((q) => [q.id, q.kind === 'choice' ? (q.answer + 1) % q.options.length : q.answer + 10 * q.tolerance + 1])) });
    expect(finalScore(f, wrong(2), all)).toMatchObject({ right: f.questions.length - 2, passed: true });
    expect(finalScore(f, wrong(5), all)).toMatchObject({ passed: false });
  });

  it('a number is right within its tolerance', () => {
    const q = f.questions.find((x) => x.kind === 'number')!;
    if (q.kind !== 'number') throw new Error('expected a number question');
    expect(answerRight(f, q.id, q.answer + q.tolerance * 0.9)).toBe(true);
    expect(answerRight(f, q.id, q.answer + q.tolerance * 1.5)).toBe(false);
  });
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

const benchCheck = (chapter: string, id: string) => {
  const q = CHAPTERS.find((c) => c.id === chapter)!.checks.find((c) => c.id === id)!;
  if (q.kind !== 'bench') throw new Error('not a bench check');
  return q.check;
};

describe('the stage 2 benches', () => {
  it('rods: the S-curve, critical boron, the shutdown margin, and the chapter 4 bench check', () => {
    expect(rodWorth(0)).toBe(0);
    expect(rodWorth(1)).toBeCloseTo(BANK_WORTH, 6);
    expect(rodWorth(0.5)).toBeCloseTo(BANK_WORTH / 2, 6);
    expect(rodDiff(0.5)).toBeGreaterThan(rodDiff(0.1) * 5);
    const b = bench();
    b.e.setInput('RODS.INSERT.SET', 50);
    b.e.setInput('RODS.BORON.SET', 350);
    b.run(0.1);
    const t = b.tags();
    expect(Number(t['RODS.NET'])).toBeCloseTo(0, 6);
    expect(evalCond(benchCheck('control', 'c4-crit'), t)).toBe(true);
    expect(Number(t['RODS.SDM'])).toBeCloseTo(7000 + 3500 - 4000, 6);
    b.e.setInput('RODS.BORON.SET', 300);
    b.run(0.1);
    expect(b.tags()['RODS.CRIT']).toBe(false);
  });

  it('feedback: at 20 % the 1986 core runs away and trips while the others settle; at full power it settles', () => {
    const b = bench();
    b.e.setInput('FB.POWER', 20);
    b.e.setInput('FB.STEP.SET', 20);
    b.run(0.1);
    b.e.setInput('FB.ADD', true);
    b.run(0.1);
    b.e.setInput('FB.ADD', false);
    b.run(150);
    const t = b.tags();
    expect(evalCond(benchCheck('feedback', 'c5-trip'), t)).toBe(true);
    expect(Number(t['FB.U1.P'])).toBeCloseTo(20 + 20 / 14.5, 0);
    expect(Number(t['FB.U2UP.P'])).toBeGreaterThan(21.5);
    expect(Number(t['FB.U2UP.P'])).toBeLessThan(24);
    expect(t['FB.U1.TRIP']).toBe(false);
    // Full power: the 1986 core's coefficient is negative there.
    b.e.setInput('FB.POWER', 100);
    b.run(0.1);
    b.e.setInput('FB.ADD', true);
    b.run(0.1);
    b.e.setInput('FB.ADD', false);
    b.run(300);
    const u = b.tags();
    expect(u['FB.U286.TRIP']).toBe(false);
    expect(Number(u['FB.U286.P'])).toBeGreaterThan(105);
    expect(Number(u['FB.U286.P'])).toBeLessThan(115);
  });

  it('channel: nominal temperatures and margins, and the chapter 6 dryout check', () => {
    const u1 = channelState(CHANNELS[0]!, 1, 1);
    expect(u1.tout).toBeCloseTo(324.3, 1);
    expect(u1.tsat).toBeCloseTo(345, 0);
    expect(u1.subcool).toBeCloseTo(20.5, 0);
    expect(u1.margin).toBeCloseTo(1.9, 6);
    expect(u1.crisis).toBe(false);
    const u2 = channelState(CHANNELS[1]!, 1, 1);
    expect(u2.quality).toBeCloseTo(0.145, 3);
    expect(u2.margin).toBeCloseTo(1.5, 6);
    // More flow, more margin; more power, less.
    expect(channelState(CHANNELS[0]!, 1, 1.2).margin).toBeGreaterThan(1.9);
    expect(channelState(CHANNELS[0]!, 1.2, 1).margin).toBeLessThan(1.9);
    const b = bench();
    b.e.setInput('CH.TYPE', 1);
    b.e.setInput('CH.POWER.SET', 100);
    b.e.setInput('CH.FLOW.SET', 60);
    b.run(0.1);
    expect(evalCond(benchCheck('heat', 'c6-dryout'), b.tags())).toBe(true);
    expect(Number(b.tags()['CH.CLAD'])).toBeGreaterThan(600);
  });
});

describe('the stage 3 benches', () => {
  it('droop: the settled deviation matches the formula, with and without governors, and the chapter 7 check', () => {
    expect(droopSettle(100, 0.05)).toBeCloseTo(-0.12, 2);
    expect(droopSettle(100, 0)).toBeLessThan(-2);
    const b = bench();
    b.e.setInput('CY.STEP.SET', 100);
    b.run(60);
    const t = b.tags();
    expect(Number(t['CY.FREQ'])).toBeCloseTo(50 + droopSettle(100, 0.05), 2);
    expect(evalCond(benchCheck('grid', 'c7-droop'), t)).toBe(true);
    // Each unit shares the step in proportion to its rating, and needs three times as much heat.
    const d1 = Number(t['CY.U1.MWE']) - 800;
    const d2 = Number(t['CY.U2.MWE']) - 780;
    expect(d1 / d2).toBeCloseTo(1000 / 971, 1);
    expect(Number(t['CY.U1.MWT']) / Number(t['CY.U1.MWE'])).toBeCloseTo(1 / 0.332, 3);
  });

  it('xenon: after a shutdown it peaks around 8–11 hours at about twice its operating worth, with an iodine pit', () => {
    const b = bench();
    b.e.setInput('XE.POWER.SET', 0);
    let peak = 0;
    let peakH = 0;
    let pitStart: number | undefined;
    let pitEnd: number | undefined;
    for (let k = 0; k < (72 * 3600) / XE_SPEED / 0.5; k++) {
      b.run(0.5);
      const t = b.tags();
      const h = Number(t['XE.HOURS']);
      const w = -Number(t['XE.WORTH']);
      if (w > peak) {
        peak = w;
        peakH = h;
      }
      if (!t['XE.CANSTART'] && pitStart === undefined) pitStart = h;
      if (t['XE.CANSTART'] && pitStart !== undefined && pitEnd === undefined) pitEnd = h;
      if (pitStart !== undefined && pitEnd === undefined && k % 20 === 0) expect(evalCond(benchCheck('poisons', 'c8-pit'), t)).toBe(true);
    }
    expect(peakH).toBeGreaterThan(7);
    expect(peakH).toBeLessThan(12);
    expect(peak / 2700).toBeGreaterThan(1.6);
    expect(peak / 2700).toBeLessThan(2.2);
    expect(pitStart).toBeDefined();
    expect(pitEnd! - pitStart!).toBeGreaterThan(4);
    // Samarium rises after the shutdown and stays.
    expect(-Number(b.tags()['XE.SM'])).toBeGreaterThan(780);
  });

  it('decay heat: the figures quoted in chapter 9, and the chapter 9 check', () => {
    expect(decayFraction(60) * 100).toBeCloseTo(2.5, 0);
    expect(decayFraction(3600) * 100).toBeCloseTo(1.0, 1);
    expect(decayFraction(86400) * 100).toBeCloseTo(0.45, 1);
    expect(decayFraction(7 * 86400) * 100).toBeCloseTo(0.24, 1);
    const b = bench();
    b.e.setInput('DH.SPEED', 3600);
    b.run(1);
    const t1 = b.tags();
    expect(Number(t1['DH.MW1'])).toBeCloseTo(30, -1);
    expect(Number(t1['DH.HEATUP'])).toBeCloseTo(23, -1);
    expect(Number(t1['DH.BOILOFF'])).toBeCloseTo(5.2, 0);
    b.run(24);
    expect(evalCond(benchCheck('decay', 'c9-day'), b.tags())).toBe(true);
  });

  it('burn: cold stays cold, poor confinement gives a finite Q, good confinement ignites (the chapter 12 check)', () => {
    const b = bench();
    b.run(20);
    expect(Number(b.tags()['FB.T'])).toBeLessThan(1.1);
    expect(Number(b.tags()['FB.PFUS'])).toBeLessThan(1);
    // A small machine (τE 1 s): heated, it burns at a modest Q, and dies when the heating stops.
    b.e.setInput('FB.HEAT.SET', 50);
    b.run(60);
    const q = Number(b.tags()['FB.Q']);
    expect(q).toBeGreaterThan(1);
    expect(q).toBeLessThan(20);
    expect(b.tags()['FB.IGNITED']).toBe(false);
    b.e.setInput('FB.HEAT.SET', 0);
    b.run(60);
    expect(Number(b.tags()['FB.T'])).toBeLessThan(2);
    // A bigger one (τE 2 s): it ignites and holds itself with the heating off, near Unit 3's 15–25 keV.
    b.e.setInput('FB.TAU.SET', 2);
    b.e.setInput('FB.HEAT.SET', 50);
    b.run(60);
    b.e.setInput('FB.HEAT.SET', 0);
    b.run(60);
    const t = b.tags();
    expect(t['FB.IGNITED']).toBe(true);
    expect(Number(t['FB.T'])).toBeGreaterThan(12);
    expect(Number(t['FB.T'])).toBeLessThan(40);
    // Lawson’s 3 × 10²¹ is for flat profiles; Unit 3’s peaking of 2 ignites nearer 2 × 10²¹.
    expect(Number(t['FB.TRIPLE'])).toBeGreaterThan(15);
    expect(t['FB.Q']).toBe(Infinity);
    expect(evalCond(benchCheck('fusion', 'c12-ignite'), t)).toBe(true);
  });
});

