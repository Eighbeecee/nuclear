import { describe, expect, it } from 'vitest';
import { SimEngine } from '../../src/engine/engine';
import type { InitialCondition } from '../../src/engine/types';
import { condTags } from '../../src/sim/procedures/evaluate';
import { createFusionModel, GAME, INPUTS, TAGS } from '../../src/plants/fusion/sim/index';
import { FAULTS } from '../../src/plants/fusion/sim/faults';
import { activeAlarms, ALARMS } from '../../src/plants/fusion/sim/alarms';
import type { FusionState } from '../../src/plants/fusion/sim/plasma';
import { SCENARIOS } from '../../src/plants/fusion/sim/scenarios';
import { TUTORIALS } from '../../src/plants/fusion/sim/tutorials';
import { PROCEDURES } from '../../src/plants/fusion/procedures';
import { FUSION_INSTRUCTOR } from '../../src/plants/fusion/instructor';
import { SCREENS } from '../../src/plants/fusion/ui/screens';

const tagIds = new Set(TAGS.map((t) => t.id));
const ids = new Set([...tagIds, ...INPUTS.map((i) => i.id)]);
const screens = new Set(SCREENS.map((s) => s.id));

function plant(ic: InitialCondition = 'power-100') {
  const e = new SimEngine(createFusionModel(), ic);
  const messages: string[] = [];
  const tag = (id: string) => e.readTags()[id];
  const num = (id: string) => Number(tag(id));
  const run = (seconds: number, held: Record<string, boolean> = {}, until?: () => boolean) => {
    for (let i = 0; i < seconds * 20; i++) {
      for (const [id, v] of Object.entries(held)) e.setInput(id, v);
      for (const ev of e.stepOnce()) if (ev.kind === 'message') messages.push(ev.text);
      if (until && i % 20 === 0 && until()) break;
    }
    for (const id of Object.keys(held)) e.setInput(id, false);
  };
  const tut = () => JSON.parse(String(tag('TUT.STATE')) || 'null') as { status: string; index: number; total: number; step: { title: string } } | null;
  const scn = () => JSON.parse(String(tag('SCN.STATE')) || 'null') as { status: string; message: string } | null;
  return { e, tag, num, run, messages, tut, scn, set: (id: string, v: number | boolean) => e.setInput(id, v), s: () => e.state as FusionState };
}

describe('content is sound', () => {
  it('procedures name only real tags, controls and screens', () => {
    for (const p of PROCEDURES) {
      for (const st of p.steps) {
        if (st.cond) for (const t of condTags(st.cond)) expect(tagIds, `${p.id} ${st.id}: ${t}`).toContain(t);
        for (const r of st.refs ?? []) expect(ids, `${p.id} ${st.id}: ${r}`).toContain(r);
        if (st.screen) expect(screens, `${p.id} ${st.id}`).toContain(st.screen);
        if (st.to) expect(PROCEDURES.map((x) => x.id)).toContain(st.to.procedure);
      }
      for (const c of p.continuous ?? []) for (const t of condTags(c.cond)) expect(tagIds, `${p.id} ${c.id}: ${t}`).toContain(t);
    }
  });

  it('tutorials and scenarios name real controls, screens and faults', () => {
    for (const t of TUTORIALS) {
      for (const st of t.steps) {
        for (const f of st.focus ?? []) expect(ids, `${t.id}: ${f}`).toContain(f);
        if (st.screen) expect(screens, `${t.id}`).toContain(st.screen);
      }
      // A tutorial completes on Next at its last step: the last step waits for it.
      expect(t.steps[t.steps.length - 1]!.check, t.id).toBeUndefined();
    }
    const faults = new Set(FAULTS.map((f) => f.id));
    for (const s of SCENARIOS) for (const ev of s.events ?? []) if (ev.fault) expect(faults, s.id).toContain(ev.fault);
  });

  it('the instructor material uses real faults and procedures', () => {
    const faults = new Set(FAULTS.map((f) => f.id));
    const procs = new Set(PROCEDURES.map((p) => p.id));
    for (const l of FUSION_INSTRUCTOR.lessons ?? []) for (const m of l.malfunctions) if (m.kind === 'fault') expect(faults, l.id).toContain(m.fault);
    for (const r of FUSION_INSTRUCTOR.remote ?? []) if ('clearFault' in r.action) expect(faults, r.id).toContain(r.action.clearFault);
    for (const [f, ps] of Object.entries(FUSION_INSTRUCTOR.faultProcedures ?? {})) {
      expect(faults).toContain(f);
      for (const p of ps) expect(procs).toContain(p);
    }
    for (const t of FUSION_INSTRUCTOR.practiceTags ?? []) expect(tagIds).toContain(t);
  });
});

describe('alarms', () => {
  it('a plant running normally at full power shows no alarm', () => {
    const p = plant('power-100');
    p.run(60);
    const lit = Object.entries(activeAlarms(p.s())).filter(([, v]) => v).map(([k]) => k);
    expect(lit).toEqual([]);
  });

  it('a termination lights its window with the cause first out', () => {
    const p = plant('power-100');
    p.set('CIRC.1.RUN', false);
    p.set('CIRC.2.RUN', false);
    p.run(30);
    expect(activeAlarms(p.s()).TERMINATION).toBe(true);
    expect(p.s().ann?.firstOut?.['termination']).toMatch(/BLANKET_HOT|CIRC_TRIP/);
    expect(ALARMS.find((a) => a.id === 'TERMINATION')?.priority).toBe(1);
  });

  it('circulators stopped by hand are expected; tripped by a fault, they alert', () => {
    const p = plant('power-100');
    p.e.command('fault.set', { id: 'CIRC1_TRIP', active: true });
    p.run(5);
    expect(p.s().ann?.windows['CIRC_TRIP']).not.toBe(4);
  });
});

describe('faults', () => {
  it('the interferometer reading low fools the readout and density control, not the physics', () => {
    const p = plant('power-100');
    p.set('DENS.MODE', 1);
    p.set('DENS.SP', 1.6);
    p.e.command('fault.set', { id: 'DENS_LOW', active: true });
    p.run(1);
    expect(p.num('PLASMA.N')).toBeCloseTo(p.s().n * 0.85, 3);
    // Density control fuels to the low reading: the true density climbs past the warning; the predictor sees it.
    p.run(120);
    const truth = p.s().n / p.s().d.greenwald;
    expect(truth).toBeGreaterThan(0.9);
    expect(p.num('PLASMA.NGFRAC')).toBeLessThan(truth * 0.86);
    expect(p.num('DISRUPT.INDEX') > 0.3 || p.num('DISRUPT.COUNT') > 0).toBe(true);
  });

  it('burn control is not fooled: it holds the fusion power whatever the density reads', () => {
    const p = plant('power-100');
    p.e.command('fault.set', { id: 'DENS_LOW', active: true });
    p.run(300);
    expect(p.num('FUS.P')).toBeGreaterThan(1950);
    expect(p.s().n / p.s().d.greenwald).toBeLessThan(0.85);
  });

  it('a damaged shield heats one coil towards a quench at full power', () => {
    const p = plant('power-100');
    p.e.command('fault.set', { id: 'COIL_HOTSPOT', active: true });
    p.run(600);
    expect(p.num('MAG.T.HOTTEST')).toBe(7);
    expect(p.num('MAG.MARGIN')).toBeLessThan(8);
  });

  it('one-shot faults trip the gyrotrons, the beams and the turbine', () => {
    const p = plant('power-100');
    for (const id of ['GYRO_ARCS', 'BEAMS_TRIP', 'TG_TRIP']) p.e.command('fault.set', { id, active: true });
    p.run(2);
    expect(p.num('HEAT.TRIPPED')).toBe(5);
    expect(p.tag('TG.TRIPPED')).toBe(true);
  });
});

describe('tutorials', () => {
  it('each starts at its starting state and runs its first moments', () => {
    for (const t of TUTORIALS) {
      const p = plant('hot-standby');
      p.e.command('tutorial.start', { id: t.id });
      expect(p.e.initialCondition).toBe(t.ic);
      p.run(3);
      expect(p.tut()).toMatchObject({ status: 'running' });
    }
  });

  const playthrough = (id: string, actions: ((p: ReturnType<typeof plant>) => void)[]) => {
    const p = plant('hot-standby');
    p.e.command('tutorial.start', { id });
    for (let k = 0; k < actions.length; k++) {
      const before = p.tut()!.index;
      actions[k]!(p);
      expect(p.tut()?.status, `${id}: step ${before + 1}`).toBe('running');
      if (p.tut()!.index === before) p.e.command('tutorial.next', undefined);
    }
    expect(p.tut()?.status, `${id}: ${p.messages.slice(-3).join(' | ')}`).toBe('complete');
    expect(p.num('DISRUPT.COUNT')).toBe(0);
  };
  const until = (p: ReturnType<typeof plant>, seconds: number, step: number) => p.run(seconds, {}, () => p.tut()!.index > step);

  it('1, the magnets: energise from cold', () => {
    playthrough('fx-magnets', [
      () => {},
      () => {},
      (p) => {
        p.set('TF.ON', true);
        until(p, 30, 2);
      },
      (p) => until(p, 320, 3),
      () => {},
    ]);
  });

  it('2, a first plasma', () => {
    playthrough('fx-plasma', [
      (p) => {
        p.set('ECRH.P', 10);
        until(p, 5, 0);
      },
      (p) => p.run(2, { 'PLASMA.BREAKDOWN': true }),
      (p) => {
        p.set('IP.SP', 6);
        until(p, 60, 2);
      },
      () => {},
      (p) => until(p, 40, 4),
      () => {},
    ]);
  });

  it('3, H-mode', () => {
    playthrough('fx-hmode', [
      (p) => {
        p.set('IP.SP', 11);
        until(p, 60, 0);
      },
      (p) => {
        p.set('SEED.RATE', 20);
        until(p, 30, 1);
      },
      (p) => {
        p.set('ECRH.P', 40);
        p.set('NBI.P', 20);
        until(p, 60, 2);
      },
      (p) => {
        p.set('DENS.SP', 1.2);
        until(p, 90, 3);
      },
      () => {},
    ]);
  });

  it('4, igniting the burn and going on line', () => {
    playthrough('fx-burn', [
      (p) => {
        p.set('FUEL.TFRAC', 50);
        until(p, 60, 0);
      },
      (p) => until(p, 120, 1),
      (p) => {
        p.set('BURN.SP', 1000);
        p.set('DENS.MODE', 2);
        until(p, 400, 2);
      },
      (p) => {
        p.set('TG.RUN', true);
        until(p, 120, 3);
      },
      (p) => {
        p.set('GEN.SYNC', true);
        until(p, 10, 4);
      },
      (p) => {
        p.set('SEED.RATE', 20);
        p.set('BURN.SP', 2000);
        until(p, 1500, 5);
      },
      () => {},
    ]);
  });

  it('5, a soft landing from full power', () => {
    playthrough('fx-landing', [
      (p) => {
        p.set('BURN.SP', 500);
        until(p, 600, 0);
      },
      (p) => {
        p.set('DENS.MODE', 1);
        p.set('DENS.SP', 1.0);
        p.set('SEED.RATE', 5);
        p.set('FUEL.TFRAC', 0);
        until(p, 300, 1);
      },
      (p) => {
        p.set('GEN.SYNC', false);
        p.set('TG.RUN', false);
        until(p, 10, 2);
      },
      (p) => {
        p.set('IP.SP', 0);
        until(p, 120, 3);
      },
      (p) => {
        p.set('ECRH.P', 0);
        p.set('NBI.P', 0);
        until(p, 5, 4);
      },
      () => {},
    ]);
  });
});

describe('scenarios', () => {
  it.each(SCENARIOS.map((s) => s.id))('%s starts and runs its first minute and a half without failing', (id) => {
    const p = plant('hot-standby');
    p.e.command('scenario.start', { id });
    p.run(90);
    expect(p.scn()?.status, p.scn()?.message).toBe('running');
  });

  it('gyrotrons arc: reset them and pass', () => {
    const p = plant('hot-standby');
    p.e.command('scenario.start', { id: 'fx-gyros' });
    p.run(65);
    expect(p.num('HEAT.TRIPPED')).toBe(3);
    p.run(1, { 'HEAT.RESET': true });
    p.run(400);
    expect(p.scn()?.status).toBe('passed');
  });

  it('a refrigerator train trips: lower the burn to half and pass', () => {
    const p = plant('hot-standby');
    p.e.command('scenario.start', { id: 'fx-cryo' });
    p.run(90);
    p.set('BURN.SP', 1000);
    p.run(1900);
    expect(p.scn()?.status, p.scn()?.message).toBe('passed');
  });

  it('the solenoid runs dry: a soft landing in time passes; doing nothing disrupts', () => {
    const p = plant('hot-standby');
    p.e.command('scenario.start', { id: 'fx-flux' });
    p.set('BURN.SP', 500);
    p.run(150);
    p.set('DENS.MODE', 1);
    p.set('DENS.SP', 1.0);
    p.set('SEED.RATE', 5);
    p.set('FUEL.TFRAC', 0);
    p.run(120);
    p.set('IP.SP', 0);
    p.run(120);
    expect(p.scn()?.status, p.scn()?.message).toBe('passed');
    const idle = plant('hot-standby');
    idle.e.command('scenario.start', { id: 'fx-flux' });
    idle.run(1800);
    expect(idle.scn()?.status).toBe('failed');
  });

  it('a turbine trip: reset, run up, synchronise and pass', () => {
    const p = plant('hot-standby');
    p.e.command('scenario.start', { id: 'fx-turbine' });
    p.run(65);
    p.set('TG.RUN', false);
    p.set('GEN.SYNC', false);
    p.run(2);
    p.set('TG.RUN', true);
    p.set('GEN.SYNC', true);
    p.run(1500);
    expect(p.scn()?.status, p.scn()?.message).toBe('passed');
  });
});

describe('grid mode', () => {
  it('auto-dispatch drives the burn so the generator follows its target', () => {
    const p = plant('power-100');
    p.e.command('grid.start', { profile: 'day', start: 'power-100', seed: 7 });
    p.set('GRID.AUTO_DISPATCH', true);
    p.run(1800);
    expect(Math.abs(p.num('GRID.DEVIATION'))).toBeLessThan(60);
    expect(p.num('DISRUPT.COUNT')).toBe(0);
  });
});

describe('the game layer', () => {
  it('lists its faults, tutorials and scenarios for the interface', () => {
    const x = createFusionModel().extras!() as { faults: unknown[]; tutorials: unknown[]; scenarios: unknown[]; procedures: unknown[] };
    expect(x.faults.length).toBe(FAULTS.length);
    expect(x.tutorials.length).toBe(5);
    expect(x.scenarios.length).toBe(SCENARIOS.length);
    expect(x.procedures.length).toBe(PROCEDURES.length);
    expect(GAME.tutorials).toBe(TUTORIALS);
  });
});
