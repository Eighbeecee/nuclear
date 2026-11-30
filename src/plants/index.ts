/**
 * The plants this app can run. Each loads on demand, so the opening screen
 * loads neither: the interface definitions here, the models in the worker
 * (`models.ts`).
 */
import type { PlantDef, PlantId } from './types';

export interface PlantInfo {
  id: PlantId;
  unit: string;
  name: string;
  /** One line for the opening screen. */
  summary: string;
  facts: string[];
  /** Prefix of the plant's browser storage keys. */
  storage: string;
  modelId: string;
  load(): Promise<PlantDef>;
}

export const PLANTS: PlantInfo[] = [
  {
    id: 'pwr',
    unit: 'Unit 1',
    name: 'Pressurized water reactor',
    summary: 'A Western PWR: rod banks and boron, a pressurizer, steam generators and one large turbine.',
    facts: ['3000 MWt · 1000 MWe', '60 Hz, 1800 rpm', 'Rods in banks, soluble boron, strongly negative feedback'],
    storage: 'unit1',
    modelId: 'unit1-pwr',
    load: () => import('./pwr/ui/def').then((m) => m.PWR),
  },
  {
    id: 'rbmk',
    unit: 'Unit 2',
    name: 'RBMK-1000',
    summary: 'A Soviet graphite-moderated channel reactor: 211 rods driven one by one or in groups, boiling in the core, two turbines.',
    facts: ['3200 MWt · 2 × 500 MWe', '50 Hz, 3000 rpm', 'Positive void effect; the 1986 core and the upgraded one'],
    storage: 'unit2',
    modelId: 'unit2-rbmk',
    load: () => import('./rbmk/ui/def').then((m) => m.RBMK),
  },
];

export const plantInfo = (id: string): PlantInfo | undefined => PLANTS.find((p) => p.id === id);
export const plantForModel = (modelId: string): PlantInfo | undefined => PLANTS.find((p) => p.modelId === modelId);
