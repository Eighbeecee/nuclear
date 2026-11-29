/**
 * Unit 1 plant model: reactor core, reactor coolant system, pressurizer, CVCS,
 * RHR, secondary plant, automatic controls, reactor protection, ESF and alarms.
 */
import type { PlantModel } from '../../engine/types';
import { computeReactivity } from '../core/core';
import { coreFlowFrac, coreModTemp } from '../primary/rcs';
import { plantInit } from './init';
import { INPUTS } from './inputs';
import { readPlant } from './read';
import type { Unit1State } from './state';
import { stepPlant } from './step';
import { TAGS } from './tags';

export type { Unit1State } from './state';

export function createUnit1Model(): PlantModel<Unit1State> {
  return {
    id: 'unit1-pwr',
    name: 'Unit 1 PWR',
    dt: 0.05,
    tags: TAGS,
    inputs: INPUTS,
    init: (ic) => structuredClone(plantInit(ic).state),
    initInputs: (ic) => ({ ...plantInit(ic).inputs }),
    step: stepPlant,
    read: readPlant,
  };
}

/** Reactivity breakdown for the current state. */
export function unit1Reactivity(s: Unit1State) {
  return computeReactivity(s.core, { boronPpm: s.boron, modTemp: coreModTemp(s.rcs), flowFrac: coreFlowFrac(s.rcs) });
}
