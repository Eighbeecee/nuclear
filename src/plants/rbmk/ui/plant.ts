/** Unit 2's shell settings: header readings, trip status and keys. */
import type { PlantUi } from '../../../ui/layout/plantUi';

export const PLANT_UI: PlantUi = {
  brand: 'UNIT 2',
  subtitle: 'RBMK simulator',
  chips: [
    { label: 'Power', tag: 'NI.POWER.PCT', precision: 1 },
    { label: 'ORM', tag: 'ROD.ORM', precision: 1 },
    { label: 'Drums', tag: 'DRUM.1.PRESS', precision: 2 },
    { label: 'Output', tag: 'GEN.MWE', precision: 0 },
  ],
  trip: { tag: 'AZ5.ACTIVE', causeTag: 'AZ5.CAUSE', label: 'AZ-5' },
  holdKeys: { w: 'ROD.OUT', s: 'ROD.IN' },
  nudges: [],
  tripInput: 'AZ5.MANUAL',
  keys: [
    { key: 'g', cycle: 'ROD.GROUP' },
    { key: 'Escape', command: 'rods.clear' },
    { key: 'r', tap: 'ORM.REQUEST' },
  ],
  shortcuts: [
    { group: 'Reactor', keys: 'G', action: 'Next rod group (selected rods, sectors 1–8, all manual, USP)' },
    { group: 'Reactor', keys: 'Esc', action: 'Clear the rod selection' },
    { group: 'Reactor', keys: 'R', action: 'Request an ORM calculation (SKALA)' },
    { group: 'Reactor', keys: 'W (hold)', action: 'Withdraw the selected rods' },
    { group: 'Reactor', keys: 'S (hold)', action: 'Insert the selected rods' },
    { group: 'Reactor', keys: 'Shift + X', action: 'AZ-5: emergency shutdown' },
  ],
};
