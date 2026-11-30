/**
 * Unit 1 plant model: reactor core, reactor coolant system, pressurizer, CVCS,
 * RHR, secondary plant, automatic controls, reactor protection, ESF and alarms.
 */
import { newProcState, procedureCommand } from '../../../../sim/procedures/runtime';
import { PROCEDURES } from '../../procedures';
import { CSF } from './csf';
import { alarmCommand, alarmExtras } from '../../../../control/annunciator';
import { ALARM_CONFIG, ALARMS } from './alarms';
import type { CommandResult, InputValues, PlantModel, StepContext, InitialCondition, TagValues } from '../../../../engine/types';
import { tripTurbine } from '../secondary/turbine';
import { FAULTS, type FaultId } from './faults';
import { GRID_PROFILES, GRID_SCORING, GRID_STARTS, newGridRun } from './grid';
import { newScenarioRun } from './scenarioRunner';
import { newTutorialRun, tutorialNavigate } from './tutorialRunner';
import { tutorialById, TUTORIALS } from './tutorials';
import { scenarioById, SCENARIOS } from './scenarios';
import { computeReactivity } from '../core/core';
import { coreFlowFrac, coreModTemp } from '../primary/rcs';
import { plantInit } from './init';
import { INPUTS } from './inputs';
import { readPlant } from './read';
import type { Unit1State } from './state';
import { stepPlant } from './step';
import { TAGS } from './tags';

export type { Unit1State } from './state';

/** Starting states this plant offers, in menu order. */
export const UNIT1_INITIAL_CONDITIONS = ['cold-shutdown', 'hot-standby', 'hot-zero-power', 'power-50', 'power-100'] as const satisfies readonly InitialCondition[];

export function createUnit1Model(): PlantModel<Unit1State> {
  return {
    id: 'unit1-pwr',
    name: 'Unit 1 PWR',
    initialConditions: UNIT1_INITIAL_CONDITIONS,
    dt: 0.05,
    tags: TAGS,
    inputs: INPUTS,
    init: (ic) => structuredClone(plantInit(ic).state),
    initInputs: (ic) => ({ ...plantInit(ic).inputs }),
    step: stepPlant,
    read: readPlant,
    command: unit1Command,
    extras: () => ({
      ...alarmExtras(ALARM_CONFIG),
      procedures: PROCEDURES,
      csf: CSF,
      faults: FAULTS.map((f) => ({ id: f.id, label: f.label, group: f.group, description: f.description, oneShot: 'oneShot' in f && f.oneShot ? true : undefined })),
      gridProfiles: GRID_PROFILES.map(({ id, title, summary, duration }) => ({ id, title, summary, duration })),
      gridStarts: GRID_STARTS,
      gridScoring: GRID_SCORING,
      tutorials: TUTORIALS.map((t) => ({ id: t.id, title: t.title, summary: t.summary, ic: t.ic, minutes: t.minutes, steps: t.steps.length })),
      scenarios: SCENARIOS.map((d) => ({
        id: d.id,
        title: d.title,
        category: d.category,
        difficulty: d.difficulty,
        ic: d.ic,
        summary: d.summary,
        briefing: d.briefing,
        objectives: d.objectives.map((o) => o.label),
        timeLimit: d.timeLimit ?? null,
      })),
    }),
  };
}

/** Default input values for a starting condition (as the engine would set them on reset). */
function defaultInputs(ic: Parameters<typeof plantInit>[0]): InputValues {
  const values: InputValues = {};
  for (const d of INPUTS) values[d.id] = d.default;
  return { ...values, ...plantInit(ic).inputs } as InputValues;
}

/**
 * Commands:
 * - `scenario.start` { id }: restart at the scenario's starting state and run it.
 * - `scenario.stop`: abandon the scenario; the plant keeps running (faults stay until cleared).
 * - `fault.set` { id, active }: inject or clear a fault.
 * - `fault.clearAll`
 */
function unit1Command(
  s: Unit1State,
  _inputs: InputValues,
  name: string,
  args: unknown,
  ctx: StepContext,
): CommandResult<Unit1State> | void {
  const a = (args ?? {}) as { id?: string; active?: boolean };
  if (alarmCommand(s.ann, ALARMS, name, args, ctx.simTime, ctx.emit)) return;
  if (procedureCommand((s.procs ??= newProcState()), PROCEDURES, name, args, ctx.simTime, ctx.emit, () => readTagsOf(s))) return;
  switch (name) {
    case 'scenario.start': {
      const def = scenarioById(a.id ?? '');
      if (!def) throw new Error(`Unknown scenario: ${a.id}`);
      const state = structuredClone(plantInit(def.ic).state);
      const inputs = defaultInputs(def.ic);
      def.setup?.(state, inputs);
      state.scenario = newScenarioRun(def.id);
      ctx.emit({ kind: 'message', text: `Scenario started: ${def.title}` });
      return { restart: { state, inputs, initialCondition: def.ic } };
    }
    case 'scenario.stop':
      if (s.scenario) ctx.emit({ kind: 'message', text: 'Scenario abandoned' });
      s.scenario = null;
      return;
    case 'fault.set': {
      const def = FAULTS.find((f) => f.id === a.id);
      if (!def) throw new Error(`Unknown fault: ${a.id}`);
      if ('oneShot' in def && def.oneShot) {
        if (a.id === 'TURBINE_TRIP') tripTurbine(s.sec.turbine, 'Spurious trip', ctx.emit);
        return;
      }
      const on = Boolean(a.active);
      if (Boolean(s.faults[def.id]) === on) return;
      s.faults[def.id as FaultId] = on;
      ctx.emit({ kind: 'message', text: `${on ? 'Fault injected' : 'Fault cleared'}: ${def.label}` });
      return;
    }
    case 'grid.start': {
      const g = (args ?? {}) as { profile?: string; start?: string; randomFaults?: boolean; seed?: number };
      const start = g.start === 'hot-zero-power' ? 'hot-zero-power' : 'power-100';
      const state = structuredClone(plantInit(start).state);
      const inputs = defaultInputs(start);
      state.grid = newGridRun(g.profile ?? 'day', start, Boolean(g.randomFaults), g.seed ?? 12345);
      const p = GRID_PROFILES.find((x) => x.id === state.grid!.profile)!;
      ctx.emit({ kind: 'message', text: `Grid session started: ${p.title}${g.randomFaults ? ' with random faults' : ''}` });
      return { restart: { state, inputs, initialCondition: start } };
    }
    case 'tutorial.start': {
      const def = tutorialById(a.id ?? '');
      if (!def) throw new Error(`Unknown tutorial: ${a.id}`);
      const state = structuredClone(plantInit(def.ic).state);
      const inputs = defaultInputs(def.ic);
      state.tutorial = newTutorialRun(def.id);
      ctx.emit({ kind: 'message', text: `Tutorial started: ${def.title}` });
      return { restart: { state, inputs, initialCondition: def.ic } };
    }
    case 'tutorial.next':
      tutorialNavigate(s, 1);
      return;
    case 'tutorial.back':
      tutorialNavigate(s, -1);
      return;
    case 'tutorial.stop':
      if (s.tutorial) ctx.emit({ kind: 'message', text: 'Tutorial closed' });
      s.tutorial = null;
      return;
    case 'grid.stop':
      if (s.grid) ctx.emit({ kind: 'message', text: 'Grid session ended' });
      s.grid = null;
      return;
    case 'fault.clearAll':
      for (const k of Object.keys(s.faults)) s.faults[k] = false;
      ctx.emit({ kind: 'message', text: 'All faults cleared' });
      return;
    default:
      throw new Error(`Unknown command: ${name}`);
  }
}

/** Reactivity breakdown for the current state. */
export function unit1Reactivity(s: Unit1State) {
  return computeReactivity(s.core, { boronPpm: s.boron, modTemp: coreModTemp(s.rcs), flowFrac: coreFlowFrac(s.rcs) });
}

/** The plant's tags now (for recording what a procedure step's condition showed when marked). */
function readTagsOf(s: Unit1State): TagValues {
  const out: TagValues = {};
  readPlant(s, out);
  return out;
}
