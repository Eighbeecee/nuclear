/** Factory for the active plant model. */
import type { PlantModel } from '../../../engine/types';
import { createUnit2Model } from './index';

export function createPlantModel(): PlantModel<unknown> {
  return createUnit2Model() as PlantModel<unknown>;
}
