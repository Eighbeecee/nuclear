/** Unit 2 (RBMK-1000) as the shell sees it. */
import type { PlantDef } from '../../types';
import { SESSION_CONFIG } from '../sessionAreas';
import { PLANT_UI } from './plant';
import { axialMeters, rodDialPanel, rodLightPanel, selectedRodsPanel, zonePowerPanel } from './rbmkDesk';
import { axialShapeWidget, rbmkMimic, rodMapWidget, selectedRodsWidget, zoneMapWidget } from './rbmkWidgets';
import { SCREENS } from './screens';

export const RBMK: PlantDef = {
  id: 'rbmk',
  modelId: 'unit2-rbmk',
  storage: 'unit2',
  ui: PLANT_UI,
  catastrophe: (t) => (t['CORE.DESTROYED'] === true ? { title: 'The reactor has exploded', cause: String(t['CORE.DAMAGE'] ?? '') } : null),
  screens: SCREENS,
  session: SESSION_CONFIG,
  modernWidget(w, ctx) {
    switch (w.kind) {
      case 'rodMap':
        return rodMapWidget(ctx);
      case 'selectedRods':
        return selectedRodsWidget(ctx);
      case 'axialShape':
        return axialShapeWidget(ctx);
      case 'zoneMap':
        return zoneMapWidget(ctx);
      case 'rodDials':
        return rodDialPanel(ctx);
      case 'mimic':
        return rbmkMimic(ctx);
      default:
        return undefined;
    }
  },
  retroWidget(w, ctx) {
    switch (w.kind) {
      case 'rodMap':
        return rodLightPanel(ctx);
      case 'rodDials':
        return rodDialPanel(ctx);
      case 'zoneMap':
        return zonePowerPanel(ctx);
      case 'selectedRods':
        return selectedRodsPanel(ctx);
      case 'axialShape':
        return axialMeters(ctx);
      default:
        return undefined;
    }
  },
  widgetRefs(w) {
    switch (w.kind) {
      case 'rodMap':
        return ['rodMap', 'ROD.POS', 'ROD.SELECTED'];
      case 'selectedRods':
        return ['ROD.SELECTED'];
      case 'axialShape':
        return ['CORE.AXIAL', 'CORE.AO'];
      case 'rodDials':
        return ['rodDials', 'ROD.POS'];
      case 'zoneMap':
        return ['zoneMap', ...Array.from({ length: 12 }, (_, z) => `CORE.ZONE.${z + 1}`), 'CORE.TILT'];
      default:
        return undefined;
    }
  },
};
