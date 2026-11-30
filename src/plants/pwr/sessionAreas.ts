/**
 * Shared sessions (M13): this plant's control areas. An operator holds one or
 * more areas; the host (shift supervisor) assigns them.
 */
import type { SessionConfig } from '../../engine/session/policy';

export const SESSION_CONFIG: SessionConfig = {
  areas: [
    { id: 'reactor', label: 'Reactor and protection', groups: ['Reactor', 'Protection'] },
    { id: 'primary', label: 'Primary and chemistry', groups: ['Primary'] },
    { id: 'secondary', label: 'Turbine and feed', groups: ['Steam and feedwater', 'Turbine-generator', 'Grid'] },
  ],
  // Anyone at the desk may acknowledge alarms or trip the reactor.
  // Any operator may keep place in a procedure (the supervisor reads, operators act and mark).
  openCommands: ['proc.', 'field.'],
  openInputs: ['ALARM.ACK', 'RPS.MANUAL_TRIP'],
};
