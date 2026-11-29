/** Unit 2 operator inputs. */
import type { InputDef } from '../../engine/types';

export const INPUTS: InputDef[] = [
  { id: 'AZ5.MANUAL', label: 'AZ-5 (emergency shutdown)', group: 'Protection', kind: 'button', default: false },
  { id: 'AZ5.RESET', label: 'AZ-5 reset', group: 'Protection', kind: 'button', default: false },
  { id: 'ALARM.ACK', label: 'Acknowledge alarms', group: 'Protection', kind: 'button', default: false },
  // Skeleton only (R0): a test reactivity, replaced by the rods in R1.
  { id: 'RX.TEST_RHO', label: 'Test reactivity', group: 'Reactor', unit: 'pcm', kind: 'analog', min: -2000, max: 300, step: 1, default: 0 },
];
