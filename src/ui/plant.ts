/** The plant this page is showing. Set once at start-up, before the interface is mounted. */
import type { PlantDef } from '../plants/types';

let active: PlantDef | undefined;

export function setPlant(p: PlantDef): void {
  active = p;
}

export function plant(): PlantDef {
  if (!active) throw new Error('No plant selected');
  return active;
}

/** A browser storage key for this plant, e.g. `unit1.quicksave`. */
export const plantKey = (name: string) => `${plant().storage}.${name}`;
