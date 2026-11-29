/** Unit 2 tag database: every indication the UI and tests can read. */
import type { TagDef } from '../../engine/types';
import { gameTagDefs } from '../game/game';
import { ALARMS } from './alarms';
import { GAME } from './game';

export const TAGS: TagDef[] = [
  { id: 'NI.POWER.PCT', label: 'Reactor power', group: 'Nuclear instruments', unit: '%', precision: 2, min: 0, max: 120, log: true },
  { id: 'NI.PERIOD.S', label: 'Reactor period', group: 'Nuclear instruments', unit: 's', precision: 0 },
  { id: 'RX.RHO.TOTAL', label: 'Total reactivity', group: 'Reactivity', unit: 'pcm', precision: 1, min: -3000, max: 500 },
  { id: 'AZ5.ACTIVE', label: 'AZ-5 active', group: 'Protection' },
  { id: 'AZ5.CAUSE', label: 'AZ-5 cause', group: 'Protection' },
  { id: 'ALARM.UNACKED', label: 'Unacknowledged alarms', group: 'Alarms', precision: 0 },
  { id: 'ALARM.LIST', label: 'Alarms present', group: 'Alarms' },
  ...ALARMS.map((a) => ({ id: `ALM.${a.id}`, label: a.label, group: `Annunciator: ${a.group}`, precision: 0 })),
  ...gameTagDefs(GAME),
];
