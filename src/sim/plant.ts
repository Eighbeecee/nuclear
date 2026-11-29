/** Factory for the active plant model. M1 swaps the placeholder for the real PWR model. */
import type { PlantModel } from '../engine/types';
import { createDemoModel } from './demoModel';

export function createPlantModel(): PlantModel<unknown> {
  return createDemoModel() as PlantModel<unknown>;
}
