/** Starting states for Unit 2. */
import { initAnnunciator } from '../../control/annunciator';
import type { InitialCondition, InputValues } from '../../engine/types';
import { kineticsEquilibrium } from '../core/kinetics';
import { newGameState } from '../game/game';
import { activeAlarms, ALARMS } from './alarms';
import { INPUTS } from './inputs';
import type { Unit2State } from './state';

const POWER: Record<InitialCondition, number> = {
  'cold-shutdown': 1e-8,
  'hot-standby': 1e-7,
  'low-power': 0.05,
  'power-50': 0.5,
  'power-100': 1,
};

export function plantInit(ic: InitialCondition): { state: Unit2State; inputs: InputValues } {
  const state: Unit2State = {
    time: 0,
    kinetics: kineticsEquilibrium(POWER[ic]),
    period: Infinity,
    az5: { active: false, cause: '' },
    ann: { windows: {}, prevAck: false },
    notices: {},
    game: newGameState(),
  };
  state.ann = initAnnunciator(ALARMS, activeAlarms(state));
  const inputs: InputValues = {};
  for (const d of INPUTS) inputs[d.id] = d.default;
  return { state, inputs };
}
