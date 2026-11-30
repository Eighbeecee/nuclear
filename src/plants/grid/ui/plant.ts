/** The grid control centre's shell settings: header readings and status. */
import type { PlantUi } from '../../../ui/layout/plantUi';

export const PLANT_UI: PlantUi = {
  brand: 'GRID',
  subtitle: 'Control centre',
  chips: [
    { label: 'Frequency', tag: 'SYS.FREQ', precision: 3 },
    { label: 'ACE', tag: 'SYS.ACE', precision: 0 },
    { label: 'Load', tag: 'SYS.LOAD', precision: 0 },
    { label: 'Reserve', tag: 'SYS.RESERVE', precision: 0 },
  ],
  trip: { tag: 'SYS.DEAD', label: 'AREA BLACK', normal: 'Area normal' },
  holdKeys: {},
  nudges: [],
  shortcuts: [],
};
