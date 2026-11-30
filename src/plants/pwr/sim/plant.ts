/** Factory for the active plant model. */
import type { PlantModel } from '../../../engine/types';
import { createUnit1Model } from './unit1/index';

export function createPlantModel(): PlantModel<unknown> {
  return createUnit1Model() as PlantModel<unknown>;
}
