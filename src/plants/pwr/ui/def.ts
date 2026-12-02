/** Unit 1 (PWR) as the shell sees it. */
import './pwr.css';
import type { PlantDef } from '../../types';
import { SESSION_CONFIG } from '../sessionAreas';
import { pwrModernWidget, pwrWidgetRefs } from './modern';
import { PLANT_UI } from './plant';
import { pwrRetroWidget } from './retro';
import { SCREENS } from './screens';

export const PWR: PlantDef = {
  id: 'pwr',
  modelId: 'unit1-pwr',
  storage: 'unit1',
  ui: PLANT_UI,
  catastrophe: (t) => (t['CORE.MELTED'] === true ? { title: 'The core has melted', cause: String(t['CORE.MELT.CAUSE'] ?? '') } : null),
  screens: SCREENS,
  session: SESSION_CONFIG,
  modernWidget: pwrModernWidget,
  retroWidget: pwrRetroWidget,
  widgetRefs: pwrWidgetRefs,
  recorders: ['invm'],
};
