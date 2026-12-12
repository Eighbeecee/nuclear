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
  icLabels: {
    'cold-shutdown': 'Cold: magnets not energised',
    'hot-standby': 'Standby: field on, no plasma',
    'low-power': 'Low power: L-mode plasma, no burn',
    'power-50': 'Half power: 1000 MW burn',
    'power-100': 'Full power: 2000 MW burn',
  },
  catastrophe: (t) => (t['MACHINE.DAMAGED'] === true ? { title: 'The machine is wrecked', cause: String(t['MACHINE.DAMAGE'] ?? '') } : null),
};
