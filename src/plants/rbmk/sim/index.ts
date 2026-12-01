/**
 * Unit 2: an RBMK-1000 plant model. R1: the core (point kinetics with a coarse
 * nodal shape, 211 rods, feedback, poisons) over a fixed-flow coolant boundary,
 * AZ-5 on power and period, alarms and the game layer.
 */
import { PROCEDURES } from '../procedures';
import { alarmExtras } from '../../../control/annunciator';
import { ALARM_CONFIG } from './alarms';
import type { CommandResult, InputValues, PlantModel, StepContext, InitialCondition } from '../../../engine/types';
import { gameCommand, gameExtras } from '../../../sim/game/game';
import { GAME } from './game';
import { DEFAULT_DESIGN, plantInit } from './init';
import { DESIGNS, type CoreDesign } from './params';
import { INPUTS } from './inputs';
import { RODS } from './lattice';
import { readPlant } from './read';
import type { Unit2State } from './state';
import { stepPlant } from './step';
import { TAGS } from './tags';
import { plantCommand } from './commands';

export type { Unit2State } from './state';

/** Starting states this plant offers, in menu order. */
export const UNIT2_INITIAL_CONDITIONS = ['cold-shutdown', 'hot-standby', 'low-power', 'power-50', 'power-100'] as const satisfies readonly InitialCondition[];

/**
 * The core this unit is built with: the upgraded core (the default) or the
 * original 1986 one. `core.design` { design, ic } changes it and restarts the
 * plant at `ic`; later restarts keep the choice, and a save carries its own.
 */
export function createUnit2Model(): PlantModel<Unit2State> {
  let design: CoreDesign = DEFAULT_DESIGN;
  return {
    id: 'unit2-rbmk',
    name: 'Unit 2 RBMK',
    initialConditions: UNIT2_INITIAL_CONDITIONS,
    dt: 0.05,
    tags: TAGS,
    inputs: INPUTS,
    init: (ic) => structuredClone(plantInit(ic, design).state),
    initInputs: (ic) => ({ ...plantInit(ic, design).inputs }),
    step: stepPlant,
    read: readPlant,
    command: (s: Unit2State, _inputs: InputValues, name: string, args: unknown, ctx: StepContext): CommandResult<Unit2State> | void => {
      if (name === 'core.design') {
        const a = (args ?? {}) as { design?: string; ic?: string };
        if (!(a.design && a.design in DESIGNS)) throw new Error(`Unknown core design: ${String(a.design)}`);
        const ic = (UNIT2_INITIAL_CONDITIONS as readonly string[]).includes(String(a.ic)) ? (a.ic as InitialCondition) : 'hot-standby';
        design = a.design as CoreDesign;
        const p = plantInit(ic, design);
        ctx.emit({ kind: 'message', text: `Core changed to the ${DESIGNS[design].label.toLowerCase()}: the plant restarts` });
        return { restart: { state: structuredClone(p.state), inputs: { ...p.inputs }, initialCondition: ic } };
      }
      if (plantCommand(s, name, args, ctx)) return;
      const r = gameCommand(GAME, s, name, args, ctx);
      if (!r.handled) throw new Error(`Unknown command: ${name}`);
      return r.result;
    },
    extras: () => ({
      ...alarmExtras(ALARM_CONFIG),
      designs: Object.entries(DESIGNS).map(([id, d]) => ({ id, ...d })),
      procedures: PROCEDURES, ...gameExtras(GAME), rods: RODS.map(({ i, x, y, zone, kind, group, label }) => ({ i, x, y, zone, kind, group, label })),
    }),
  };
}
