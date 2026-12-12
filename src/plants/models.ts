/** Plant models for the simulation worker, each loaded only when asked for. */
import type { PlantModel } from '../engine/types';
import { withInstructor } from '../sim/instructor/instructor';

/** Each plant comes with the instructor layer (malfunctions, instrument failures). */
export async function loadPlantModel(id: string): Promise<PlantModel<unknown>> {
  switch (id) {
    case 'pwr':
      return withInstructor(await loadBare(id), (await import('./pwr/instructor')).PWR_INSTRUCTOR);
    case 'rbmk':
      return withInstructor(await loadBare(id), (await import('./rbmk/instructor')).RBMK_INSTRUCTOR);
    case 'fusion':
      return withInstructor(await loadBare(id), (await import('./fusion/instructor')).FUSION_INSTRUCTOR);
    case 'school':
      return (await import('../school/benches')).createSchoolModel() as PlantModel<unknown>;
    case 'grid':
      // Each unit inside carries its own instructor layer.
      return (await import('./grid/sim/system')).createSystemModel() as PlantModel<unknown>;
    default:
      return withInstructor(await loadBare(id));
  }
}

async function loadBare(id: string): Promise<PlantModel<unknown>> {
  switch (id) {
    case 'pwr':
      return (await import('./pwr/sim/unit1/index')).createUnit1Model() as PlantModel<unknown>;
    case 'rbmk':
      return (await import('./rbmk/sim/index')).createUnit2Model() as PlantModel<unknown>;
    case 'fusion':
      return (await import('./fusion/sim/index')).createFusionModel() as PlantModel<unknown>;
    default:
      throw new Error(`Unknown plant: ${id}`);
  }
}
