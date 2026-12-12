/** Unit 3, the fusion plant, as the shell sees it (C6). */
import type { PlantDef } from '../../types';
import { SESSION_CONFIG } from '../sessionAreas';
import { PLANT_UI } from './plant';
import { SCREENS } from './screens';
import { fusionWidget, fusionWidgetRefs } from './widgets';
import './fusion.css';

export const FUSION: PlantDef = {
  id: 'fusion',
  modelId: 'unit3-fusion',
  storage: 'unit3',
  ui: PLANT_UI,
  screens: SCREENS,
  session: SESSION_CONFIG,
  modernWidget: fusionWidget,
  retroWidget: fusionWidget,
  widgetRefs: fusionWidgetRefs,
  glass: true,
  icLabels: { 'hot-standby': 'Standby: magnets at field, no plasma', 'low-power': 'L-mode deuterium plasma, no burn', 'power-50': 'Burning at 1000 MW', 'power-100': 'Burning at 2000 MW' },
  catastrophe: (t) => (t['MACHINE.DAMAGED'] === true ? { title: 'The machine is wrecked', cause: String(t['MACHINE.DAMAGE'] ?? '') } : null),
};
