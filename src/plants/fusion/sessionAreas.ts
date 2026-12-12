/** Unit 3's control areas for a crew session (C6). */
import type { SessionConfig } from '../../engine/session/policy';

export const SESSION_CONFIG: SessionConfig = {
  areas: [
    { id: 'plasma', label: 'Plasma: current, shape and protection', groups: ['Plasma', 'Protection'] },
    { id: 'burn', label: 'Burn: fuelling, heating and current drive', groups: ['Fusion', 'Current drive'] },
  ],
  openCommands: ['proc.', 'field.'],
  // Anyone at the desk may acknowledge alarms or fire the disruption mitigation.
  openInputs: ['ALARM.ACK', 'SPI.FIRE'],
};
