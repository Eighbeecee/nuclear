/** Reactor school as the shell sees it (C5). */
import type { PlantDef } from '../../types';
import type { PlantUi } from '../../../ui/layout/plantUi';
import { SCREENS } from './screens';
import { schoolWidget } from './widgets';
import './school.css';

const UI: PlantUi = {
  brand: 'SCHOOL',
  subtitle: 'How reactors work',
  chips: [],
  trip: { tag: 'KIN.RUNAWAY', label: 'BENCH RUNAWAY', normal: 'Benches ready' },
  holdKeys: {},
  nudges: [],
  shortcuts: [],
};

export const SCHOOL: PlantDef = {
  id: 'school',
  modelId: 'school-benches',
  storage: 'school',
  ui: UI,
  screens: SCREENS,
  session: { areas: [], openInputs: [], openCommands: [] },
  modernWidget: schoolWidget,
  retroWidget: schoolWidget,
  widgetRefs: () => undefined,
  noInstructor: true,
  noSidebar: true,
  noDebug: true,
};
