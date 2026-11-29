/** Unit 2 annunciator windows and the conditions that light them. */
import type { AlarmDef } from '../../control/annunciator';
import type { Unit2State } from './state';

export const ALARMS: AlarmDef[] = [
  { id: 'AZ5', label: 'AZ-5 emergency shutdown', group: 'Reactor', log: true },
  { id: 'PERIOD_SHORT', label: 'Reactor period short (< 30 s)', group: 'Reactor', log: true },
];

export function activeAlarms(s: Unit2State): Record<string, boolean> {
  return {
    AZ5: s.az5.active,
    PERIOD_SHORT: s.period > 0 && s.period < 30,
  };
}
