/**
 * The grid control centre's simulation (C4): the units and the grid in one
 * model, stepped together.
 *
 * - Unit 1 (PWR), Unit 2 (RBMK) and Unit 3 (fusion) run their full models.
 *   Their tags and controls carry a prefix (`U1.`…), their commands too (`u1.`…),
 *   and each unit's interface reaches them through a desk view that removes
 *   it again, so the unit desks are the plants' own screens.
 * - Every step the grid's frequency goes to the units' turbines (speed and
 *   governor droop) and their output comes back to the grid. A trip is the
 *   real plant tripping.
 * - The dispatcher's orders reach a unit's crew; an automatic crew can follow
 *   them instead (Unit 1 by its turbine load setpoint, Unit 2 by its reactor
 *   power setpoint, Unit 3 by its fusion power setpoint).
 * - Unit 3 came with a flat 800 MW industrial load, so the rest of the area
 *   balances as it did with two units.
 *
 * Commands: `u1.*`, `u2.*` and `u3.*` go to the units; `sys.*` to the grid (see
 * `gridCommand`), plus `sys.scenario.start` { id } and `sys.scenario.stop`.
 */
import type { InitialCondition, InputDef, InputValues, PlantModel, SimEvent, StepContext, TagDef, TagValues } from '../../../engine/types';
import { withInstructor } from '../../../sim/instructor/instructor';
import { currentOrder, dayClock, gridCommand, hourOf, newGrid, renewables, stepGrid } from '../../../sim/grid/grid';
import { GENS, profileLoad, solarForecast, windForecast } from '../../../sim/grid/fleet';
import { endScenario, GRID_SCENARIOS, scenarioEvents } from '../../../sim/grid/scenarios';
import { GRID_UNITS, type GridState, type GridUnitId, type UnitLink } from '../../../sim/grid/types';
import { newTutorialRun, stepTutorial, tutorialNavigate, tutorialSummary, type TutorialRun } from '../../../sim/game/tutorial';
import type { GameDefs } from '../../../sim/game/types';
import { GRID_TUTORIALS } from './tutorial';
import { PWR_INSTRUCTOR } from '../../pwr/instructor';
import { createUnit1Model, UNIT1_INITIAL_CONDITIONS } from '../../pwr/sim/unit1/index';
import type { Unit1State } from '../../pwr/sim/unit1/state';
import { RBMK_INSTRUCTOR } from '../../rbmk/instructor';
import { setpointForMWe } from '../../rbmk/sim/grid';
import { createUnit2Model, UNIT2_INITIAL_CONDITIONS } from '../../rbmk/sim/index';
import type { Unit2State } from '../../rbmk/sim/state';
import { FUSION_INSTRUCTOR } from '../../fusion/instructor';
import { FUSION_PER_MWE } from '../../fusion/sim/grid';
import { createFusionModel, FUSION_INITIAL_CONDITIONS } from '../../fusion/sim/index';
import type { FusionState } from '../../fusion/sim/plasma';
import { DENS_BURN } from '../../fusion/sim/plasma';

export const SYSTEM_MODEL_ID = 'grid-system';

export type UnitId = GridUnitId;

/** The flat load that came with Unit 3, MW. */
export const UNIT3_BASE_LOAD = 800;

export interface SystemState {
  u1: Unit1State;
  u2: Unit2State;
  u3: FusionState;
  sys: GridState;
  /** The dispatcher's tutorial in progress. */
  game?: { tutorial: TutorialRun | null };
}

interface TurbineLike {
  breaker: boolean;
  mwe: number;
  freqPu?: number;
}

/** How the system model drives one unit. */
interface UnitAdapter<S> {
  id: UnitId;
  label: string;
  tagPrefix: string;
  cmdPrefix: string;
  model: PlantModel<S>;
  turbines(s: S): TurbineLike[];
  rated: number;
  /** Rotating energy on line, MW·s. */
  inertia: number;
  /** Marginal cost, $/MWh. */
  cost: number;
  /** The automatic crew: set the unit's controls to make `target` MW. */
  follow(inputs: InputValues, target: number): void;
}

/** What a desk view needs to show a unit as its own plant. */
export interface UnitMeta {
  modelId: string;
  modelName: string;
  tags: TagDef[];
  inputs: InputDef[];
  initialConditions: InitialCondition[];
  extras: unknown;
  tagPrefix: string;
  cmdPrefix: string;
  label: string;
}

export const SYS_TAGS: TagDef[] = [
  { id: 'SYS.FREQ', label: 'Frequency', group: 'Grid', unit: 'Hz', precision: 3, min: 49, max: 51 },
  { id: 'SYS.FREQ.DEV', label: 'Frequency deviation', group: 'Grid', unit: 'Hz', precision: 3, min: -1, max: 1 },
  { id: 'SYS.F0', label: 'Nominal frequency', group: 'Grid', unit: 'Hz', precision: 0 },
  { id: 'SYS.ROCOF', label: 'Rate of change of frequency', group: 'Grid', unit: 'Hz/s', precision: 3, min: -1, max: 1 },
  { id: 'SYS.LOAD', label: 'Load', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 6000 },
  { id: 'SYS.DEMAND', label: 'Demand (all customers)', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 6000 },
  { id: 'SYS.GEN', label: 'Generation', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 6000 },
  { id: 'SYS.TIE', label: 'Tie-line flow (export +)', group: 'Grid', unit: 'MW', precision: 0, min: -1500, max: 1500 },
  { id: 'SYS.TIE.SCHED', label: 'Tie-line schedule', group: 'Grid', unit: 'MW', precision: 0, min: -800, max: 800 },
  { id: 'SYS.TIE.ON', label: 'Tie-line closed', group: 'Grid' },
  { id: 'SYS.ACE', label: 'Area control error', group: 'Grid', unit: 'MW', precision: 0, min: -1000, max: 1000 },
  { id: 'SYS.RESERVE', label: 'Spinning reserve', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 3000 },
  { id: 'SYS.COST.RATE', label: 'Running cost', group: 'Grid', unit: '$/h', precision: 0 },
  { id: 'SYS.WIND', label: 'Wind', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 700 },
  { id: 'SYS.SOLAR', label: 'Solar', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 450 },
  { id: 'SYS.WATER', label: 'Hydro water left', group: 'Grid', unit: 'MWh', precision: 0, min: 0, max: 6000 },
  { id: 'SYS.SHED', label: 'Load shed', group: 'Grid', unit: '%', precision: 0, min: 0, max: 100 },
  { id: 'SYS.DEAD', label: 'Area black', group: 'Grid' },
  { id: 'SYS.CLOCK', label: 'Time of day', group: 'Grid' },
  { id: 'SYS.U1.MWE', label: 'Unit 1 output', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 1100 },
  { id: 'SYS.U2.MWE', label: 'Unit 2 output', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 1100 },
  { id: 'SYS.U3.MWE', label: 'Unit 3 output', group: 'Grid', unit: 'MW', precision: 0, min: 0, max: 1100 },
  { id: 'SYS.STATE', label: 'Grid state (JSON)', group: 'Grid' },
  { id: 'SYS.ORDER.U1', label: 'Unit 1 order (JSON)', group: 'Grid' },
  { id: 'SYS.ORDER.U2', label: 'Unit 2 order (JSON)', group: 'Grid' },
  { id: 'SYS.ORDER.U3', label: 'Unit 3 order (JSON)', group: 'Grid' },
  { id: 'TUT.STATE', label: 'Tutorial progress (JSON)', group: 'Tutorial' },
];

export const SYS_INPUTS: InputDef[] = [
  { id: 'SYS.AGC', label: 'Automatic generation control', group: 'Dispatch', kind: 'switch', default: true },
  { id: 'SYS.U1.AUTO', label: 'Unit 1 automatic crew', group: 'Dispatch', kind: 'switch', default: true },
  { id: 'SYS.U2.AUTO', label: 'Unit 2 automatic crew', group: 'Dispatch', kind: 'switch', default: true },
  { id: 'SYS.U3.AUTO', label: 'Unit 3 automatic crew', group: 'Dispatch', kind: 'switch', default: true },
];

/** Initial conditions every unit offers. */
const SYSTEM_ICS = UNIT1_INITIAL_CONDITIONS.filter((ic) => (UNIT2_INITIAL_CONDITIONS as readonly string[]).includes(ic) && (FUSION_INITIAL_CONDITIONS as readonly string[]).includes(ic)) as InitialCondition[];

/** Largest time scale with all the plants running. */
export const SYSTEM_MAX_SCALE = 20;

export function createSystemModel(): PlantModel<SystemState> & { units: Record<UnitId, UnitMeta> } {
  const m1 = withInstructor(createUnit1Model(), PWR_INSTRUCTOR);
  const m2 = withInstructor(createUnit2Model(), RBMK_INSTRUCTOR);
  const m3 = withInstructor(createFusionModel(), FUSION_INSTRUCTOR);
  const u1: UnitAdapter<Unit1State> = {
    id: 'u1',
    label: 'Unit 1',
    tagPrefix: 'U1.',
    cmdPrefix: 'u1.',
    model: m1,
    turbines: (s) => [s.sec.turbine],
    rated: 1000,
    inertia: 4 * 1100,
    cost: 12,
    follow: (inputs, target) => {
      inputs['TURB.LOAD.SP'] = Math.max(0, Math.min(1050, target));
    },
  };
  const u2: UnitAdapter<Unit2State> = {
    id: 'u2',
    label: 'Unit 2',
    tagPrefix: 'U2.',
    cmdPrefix: 'u2.',
    model: m2,
    turbines: (s) => s.steam.turbines,
    rated: 971,
    inertia: 2 * 4 * 588,
    cost: 14,
    follow: (inputs, target) => {
      inputs['REG.SP'] = setpointForMWe(target);
    },
  };
  const u3: UnitAdapter<FusionState> = {
    id: 'u3',
    label: 'Unit 3',
    tagPrefix: 'U3.',
    cmdPrefix: 'u3.',
    model: m3,
    // The Brayton set follows the heat: no governor, so no frequency response (a leap: it rides the grid).
    turbines: (s) => (s.b ? [s.b.tg] : []),
    rated: 1058,
    inertia: 4 * 1100,
    cost: 6,
    follow: (inputs, target) => {
      inputs['DENS.MODE'] = DENS_BURN;
      inputs['BURN.SP'] = Math.max(0, Math.min(2100, target * FUSION_PER_MWE));
    },
  };
  const adapters = [u1, u2, u3] as const;
  const stateOf = (s: SystemState, a: UnitAdapter<unknown>) => s[a.id] as unknown;

  const prefixed = <T extends TagDef>(defs: readonly T[], a: UnitAdapter<unknown>): T[] => defs.map((d) => ({ ...d, id: a.tagPrefix + d.id, group: `${a.label} · ${d.group}` }));
  const tags: TagDef[] = [...adapters.flatMap((a) => prefixed(a.model.tags, a as UnitAdapter<unknown>)), ...SYS_TAGS];
  const inputs: InputDef[] = [...adapters.flatMap((a) => prefixed(a.model.inputs, a as UnitAdapter<unknown>)), ...SYS_INPUTS];

  /** The unit's own controls, from the system's (prefix removed). */
  const unitInputs = (all: InputValues, a: UnitAdapter<unknown>): InputValues => {
    const out: InputValues = {};
    for (const d of a.model.inputs) {
      const v = all[a.tagPrefix + d.id];
      if (v !== undefined) out[d.id] = v;
    }
    return out;
  };
  /** Write a unit's controls back (after a command or the automatic crew changed them). */
  const writeBack = (all: InputValues, a: UnitAdapter<unknown>, own: InputValues) => {
    for (const [k, v] of Object.entries(own)) all[a.tagPrefix + k] = v;
  };
  const scratch: TagValues = {};
  const link = (s: SystemState, a: UnitAdapter<unknown>): UnitLink => {
    const ts = a.turbines(stateOf(s, a));
    const on = ts.filter((t) => t.breaker);
    return { id: a.id, label: a.label, mwe: on.reduce((x, t) => x + Math.max(0, t.mwe), 0), online: on.length > 0, rated: a.rated, inertia: ts.length ? (a.inertia * on.length) / ts.length : 0, cost: a.cost };
  };
  const unitCtx = (ctx: StepContext, a: UnitAdapter<unknown>): StepContext => ({
    simTime: ctx.simTime,
    emit: (e: SimEvent) => ctx.emit(e.kind === 'message' ? { ...e, source: a.id } : e),
  });
  const sysEmit = (ctx: StepContext) => (text: string) => ctx.emit({ kind: 'message', text, source: 'sys' });

  type Ics = { u1: InitialCondition; u2: InitialCondition; u3?: InitialCondition };
  const build = (ic: Ics, grid: Parameters<typeof newGrid>[0] = {}): { state: SystemState; inputs: InputValues } => {
    const state = { u1: m1.init(ic.u1), u2: m2.init(ic.u2), u3: m3.init(ic.u3 ?? ic.u1), sys: undefined as unknown as GridState };
    const links = adapters.map((a) => link(state, a as UnitAdapter<unknown>));
    state.sys = newGrid({ baseLoad: UNIT3_BASE_LOAD, ...grid, units: links.map((l) => ({ mwe: l.online ? l.mwe : 0, rated: l.rated })) });
    const inputs: InputValues = {};
    for (const d of inputs_(ic)) inputs[d[0]] = d[1];
    return { state, inputs };
  };
  /** Default controls for a start: every input's default, then each unit's own for its starting state. */
  const inputs_ = (ic: Ics): [string, number | boolean][] => {
    const out: [string, number | boolean][] = inputs.map((d) => [d.id, d.default]);
    for (const a of adapters) {
      const own = (a.model.initInputs?.(ic[a.id] ?? ic.u1) ?? {}) as InputValues;
      for (const [k, v] of Object.entries(own)) out.push([a.tagPrefix + k, v]);
    }
    return out;
  };

  // The shared tutorial engine needs only these parts of a game.
  let readAll: (s: SystemState, out: TagValues) => void = () => undefined;
  const tutorialDefs = {
    game: (s: SystemState) => (s.game ??= { tutorial: null }),
    read: (s: SystemState, out: TagValues) => readAll(s, out),
    tripped: () => false,
    tutorials: GRID_TUTORIALS,
  } as unknown as GameDefs<SystemState>;

  const units = Object.fromEntries(
    adapters.map((a) => [
      a.id,
      {
        modelId: a.model.id,
        modelName: a.model.name,
        tags: [...a.model.tags],
        inputs: [...a.model.inputs],
        initialConditions: [...(a.model.initialConditions ?? [])],
        extras: a.model.extras?.(),
        tagPrefix: a.tagPrefix,
        cmdPrefix: a.cmdPrefix,
        label: a.label,
      } satisfies UnitMeta,
    ]),
  ) as Record<UnitId, UnitMeta>;

  const model: PlantModel<SystemState> & { units: Record<UnitId, UnitMeta> } = {
    id: SYSTEM_MODEL_ID,
    name: 'Grid control centre',
    dt: 0.05,
    tags,
    inputs,
    initialConditions: SYSTEM_ICS,
    // A grid needs its units: all start at full power.
    defaultInitialCondition: 'power-100',
    maxTimeScale: SYSTEM_MAX_SCALE,
    units,
    init: (ic) => build({ u1: ic, u2: ic, u3: ic }).state,
    initInputs: (ic) => Object.fromEntries(inputs_({ u1: ic, u2: ic, u3: ic })),
    step(s, all, dt, ctx) {
      const sys = s.sys;
      sys.agc.on = Boolean(all['SYS.AGC']);
      for (const u of GRID_UNITS) sys.autoCrew[u] = Boolean(all[`SYS.${u.toUpperCase()}.AUTO`]);
      const mutable = all as InputValues;
      for (const a of adapters as readonly UnitAdapter<unknown>[]) {
        const us = stateOf(s, a);
        for (const t of a.turbines(us)) t.freqPu = sys.dead ? 0 : sys.f;
        const own = unitInputs(all, a);
        const order = currentOrder(sys, a.id);
        if (sys.autoCrew[a.id] && order) {
          a.follow(own, order.target);
          writeBack(mutable, a, own);
        }
        a.model.step(us, own, dt, unitCtx(ctx, a));
      }
      const links = adapters.map((a) => link(s, a as UnitAdapter<unknown>));
      stepGrid(sys, links, dt, sysEmit(ctx));
      if (s.game?.tutorial) stepTutorial(tutorialDefs, s, dt, { simTime: ctx.simTime, emit: (e) => ctx.emit(e.kind === 'message' ? { ...e, source: 'sys' } : e) });
      for (const f of scenarioEvents(sys, sysEmit(ctx))) {
        const a = (adapters as readonly UnitAdapter<unknown>[]).find((x) => x.id === f.unit)!;
        const own = unitInputs(all, a);
        a.model.command?.(stateOf(s, a), own, 'fault.set', { id: f.fault, active: true }, { simTime: ctx.simTime, emit: () => undefined });
        writeBack(mutable, a, own);
      }
    },
    read(s, out) {
      for (const a of adapters as readonly UnitAdapter<unknown>[]) {
        for (const k of Object.keys(scratch)) delete scratch[k];
        a.model.read(stateOf(s, a), scratch);
        for (const [k, v] of Object.entries(scratch)) out[a.tagPrefix + k] = v;
      }
      readSystem(s, out, adapters.map((a) => link(s, a as UnitAdapter<unknown>)));
      out['TUT.STATE'] = s.game?.tutorial ? tutorialSummary(tutorialDefs, s) : '';
    },
    command(s, all, name, args, ctx) {
      for (const a of adapters as readonly UnitAdapter<unknown>[]) {
        if (!name.startsWith(a.cmdPrefix)) continue;
        const own = unitInputs(all, a);
        const r = a.model.command?.(stateOf(s, a), own, name.slice(a.cmdPrefix.length), args, unitCtx(ctx, a));
        if (r?.restart) {
          // A unit's own restart (its scenario or tutorial) replaces that unit only.
          (s as unknown as Record<UnitId, unknown>)[a.id] = r.restart.state;
          for (const k of Object.keys(own)) delete own[k];
          Object.assign(own, r.restart.inputs);
        }
        writeBack(all, a, own);
        return;
      }
      if (name === 'sys.scenario.start') {
        const def = GRID_SCENARIOS.find((d) => d.id === (args as { id?: string } | undefined)?.id);
        if (!def) throw new Error(`Unknown grid scenario: ${String((args as { id?: string } | undefined)?.id)}`);
        const { state, inputs: inp } = build(def.ic, def.grid);
        def.setup?.(state.sys);
        state.sys.scenario = { id: def.id, title: def.title, startedAt: 0, duration: def.minutes * 60, status: 'running', next: 0 };
        ctx.emit({ kind: 'message', text: `Grid scenario: ${def.title}. ${def.summary}`, source: 'sys' });
        return { restart: { state, inputs: inp, initialCondition: def.ic.u1 } };
      }
      if (name === 'tutorial.start') {
        const def = GRID_TUTORIALS.find((d) => d.id === (args as { id?: string } | undefined)?.id);
        if (!def) throw new Error(`Unknown tutorial: ${String((args as { id?: string } | undefined)?.id)}`);
        const { state, inputs: inp } = build({ u1: def.ic, u2: def.ic, u3: def.ic });
        def.setup?.(state, inp);
        state.game = { tutorial: newTutorialRun(tutorialDefs, def.id) };
        ctx.emit({ kind: 'message', text: `Tutorial started: ${def.title}`, source: 'sys' });
        return { restart: { state, inputs: inp, initialCondition: def.ic } };
      }
      if (name === 'tutorial.next' || name === 'tutorial.back') {
        tutorialNavigate(tutorialDefs, s, name === 'tutorial.next' ? 1 : -1);
        return;
      }
      if (name === 'tutorial.stop') {
        if (s.game) s.game.tutorial = null;
        return;
      }
      if (name === 'sys.scenario.stop') {
        endScenario(s.sys, sysEmit(ctx));
        return;
      }
      const links = adapters.map((a) => link(s, a as UnitAdapter<unknown>));
      if (!gridCommand(s.sys, name, args, links, sysEmit(ctx))) throw new Error(`Unknown command: ${name}`);
      // Switches the dispatcher also has on the desk follow the command.
      if (name === 'sys.agc') all['SYS.AGC'] = s.sys.agc.on;
      if (name === 'sys.auto') {
        for (const u of GRID_UNITS) all[`SYS.${u.toUpperCase()}.AUTO`] = s.sys.autoCrew[u];
      }
    },
    extras: () => ({
      units,
      tutorials: GRID_TUTORIALS.map((t) => ({ id: t.id, title: t.title, summary: t.summary, ic: t.ic, minutes: t.minutes, steps: t.steps.length })),
      grid: {
        gens: GENS.map((g) => ({ ...g, startTime: Number.isFinite(g.startTime) ? g.startTime : null })),
        scenarios: GRID_SCENARIOS.map(({ id, title, summary, goals, minutes, grid, restoration }) => ({ id, title, summary, goals, minutes, f0: grid.f0 ?? 50, startHour: grid.startHour ?? 12, restoration })),
      },
    }),
  };
  readAll = (st, out) => model.read(st, out);
  return model;
}

/** The grid's tags. */
function readSystem(s: SystemState, out: TagValues, links: UnitLink[]): void {
  const sys = s.sys;
  const f = sys.dead ? 0 : sys.f * sys.f0;
  out['SYS.FREQ'] = f;
  out['SYS.FREQ.DEV'] = sys.dead ? -sys.f0 : (sys.f - 1) * sys.f0;
  out['SYS.F0'] = sys.f0;
  out['SYS.ROCOF'] = sys.rocof * sys.f0;
  out['SYS.LOAD'] = sys.loadMW;
  out['SYS.DEMAND'] = sys.demandMW;
  out['SYS.GEN'] = sys.genMW;
  out['SYS.TIE'] = sys.tie.flow;
  out['SYS.TIE.SCHED'] = sys.tie.scheduled;
  out['SYS.TIE.ON'] = sys.tie.connected;
  out['SYS.ACE'] = sys.ace;
  out['SYS.RESERVE'] = sys.reserve;
  out['SYS.COST.RATE'] = sys.costRate;
  const { wind, solar } = renewables(sys);
  out['SYS.WIND'] = sys.gens.find((g) => g.id === 'wind')?.p ?? wind;
  out['SYS.SOLAR'] = sys.gens.find((g) => g.id === 'solar')?.p ?? solar;
  out['SYS.WATER'] = sys.water;
  out['SYS.SHED'] = Math.round(Math.min(1, (sys.load.ufls + sys.load.manual) * 0.1 + (1 - sys.load.connected)) * 100);
  out['SYS.DEAD'] = sys.dead;
  out['SYS.CLOCK'] = dayClock(sys);
  for (const l of links) out[`SYS.${l.id.toUpperCase()}.MWE`] = l.online ? l.mwe : 0;
  for (const u of GRID_UNITS) {
    const o = currentOrder(sys, u);
    out[`SYS.ORDER.${u.toUpperCase()}`] = o ? JSON.stringify({ ...o, byClock: dayClock(sys, o.by), auto: sys.autoCrew[u] }) : '';
  }
  // Forecast for the next six hours (every 15 minutes): load, wind and solar.
  const h0 = hourOf(sys);
  const forecast = Array.from({ length: 25 }, (_, i) => {
    const h = h0 + i * 0.25;
    return { h, load: profileLoad(h) * sys.load.scale + sys.load.base, wind: windForecast(h) * 700, solar: solarForecast(h) * 450 * (1 - sys.weather.cloud) };
  });
  out['SYS.STATE'] = JSON.stringify({
    t: sys.t,
    clock: dayClock(sys),
    f0: sys.f0,
    dead: sys.dead,
    gens: sys.gens.map((g) => ({ id: g.id, online: g.online, starting: g.starting, setpoint: g.setpoint, p: g.p, agc: g.agc, onAgc: g.onAgc })),
    units: links.map((l) => ({ id: l.id, label: l.label, mwe: l.mwe, online: l.online, rated: l.rated, cost: l.cost, auto: sys.autoCrew[l.id] })),
    tie: { connected: sys.tie.connected, scheduled: sys.tie.scheduled, flow: sys.tie.flow, limit: sys.tie.limit },
    agc: sys.agc.on,
    ufls: { armed: sys.uflsArmed, stages: sys.load.ufls, manual: sys.load.manual, connected: sys.load.connected },
    orders: sys.orders.slice(-12).map((o) => ({ ...o, byClock: dayClock(sys, o.by), issuedClock: dayClock(sys, o.issuedAt) })),
    log: sys.log.slice(-40).map((e) => ({ ...e, clock: dayClock(sys, e.t) })),
    score: sys.score,
    scenario: sys.scenario,
    forecast,
  });
}
