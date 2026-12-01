/** The grid control centre as the shell sees it (C4). */
import type { PlantDef } from '../../types';
import { SESSION_CONFIG } from '../sessionAreas';
import { PLANT_UI } from './plant';
import { SCREENS } from './screens';
import { gridModernWidget, gridWidgetRefs } from './widgets';
import './grid.css';

export const GRID: PlantDef = {
  id: 'grid',
  modelId: 'grid-system',
  storage: 'grid',
  ui: PLANT_UI,
  screens: SCREENS,
  session: SESSION_CONFIG,
  modernWidget: gridModernWidget,
  // The retro theme draws the same widgets as a wall mimic board (grid.css).
  retroWidget: gridModernWidget,
  widgetRefs: gridWidgetRefs,
  noInstructor: true,
};
