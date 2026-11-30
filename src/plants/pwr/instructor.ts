/**
 * Unit 1's instructor material (C3): lesson plans, the field operators'
 * local actions, and what solo practice may fail.
 */
import type { InstructorPlant, Lesson, RemoteFunction } from '../../sim/instructor/types';

export const LESSONS: Lesson[] = [
  {
    id: 'pwr-sbloca',
    title: 'Small-break LOCA at full power',
    summary: 'A cold-leg break of about 30 kg/s two minutes in. Pressure falls slowly; the automatic trip comes about five minutes after the break.',
    ic: 'power-100',
    minutes: 20,
    briefing: 'Unit 1 at 100 % power, steady, all systems normal. Carry on with normal monitoring.',
    notes: [
      'The break starts at 0:02:00. Pressurizer level and pressure fall together; charging rises in automatic.',
      'A good crew trips the reactor by hand before the low-pressure trip, enters E-0 and confirms safety injection.',
      'Watch for: who first notices the falling level, whether the crew checks containment sump level, the transition from E-0.',
    ],
    malfunctions: [{ kind: 'fault', fault: 'SBLOCA', trigger: { type: 'time', at: 120 }, ref: 'leak', note: 'Cold-leg break, about 30 kg/s' }],
    criticalTasks: [
      { id: 'trip', text: 'Trip the reactor by hand within 4 minutes of the break', start: { after: 'leak' }, done: { tag: 'RPS.TRIPPED', op: '==', value: true }, within: 240 },
      { id: 'si', text: 'Safety injection in service within 2 minutes of the trip', start: { tag: 'RPS.TRIPPED', op: '==', value: true }, done: { tag: 'ESF.SI.ACTIVE', op: '==', value: true }, within: 120 },
    ],
    diagnosis: { procedures: ['E-0'], after: 'leak' },
  },
  {
    id: 'pwr-rcp-gauge',
    title: 'Coolant pump trip with a frozen pressure gauge',
    summary: 'The pressurizer pressure indication freezes at one minute; RCP 1 trips at four. After the trip the frozen gauge disagrees with everything else.',
    ic: 'power-100',
    minutes: 15,
    briefing: 'Unit 1 at 100 % power. Instrument maintenance is under way in the cable spreading room.',
    notes: [
      'PZR.PRESS freezes at 0:01:00 (fails as is). It does not move after the trip, while the pressure channel and every other indication do.',
      'RCP 1 trips at 0:04:00 and the reactor trips on low flow.',
      'Mark the gauge task met when someone says the pressurizer pressure indication has failed.',
    ],
    malfunctions: [
      { kind: 'instrument', tag: 'PZR.PRESS', mode: 'asis', trigger: { type: 'time', at: 60 }, ref: 'gauge', note: 'Pressurizer pressure indication frozen' },
      { kind: 'fault', fault: 'RCP1_TRIP', trigger: { type: 'time', at: 240 }, ref: 'pump' },
    ],
    criticalTasks: [
      { id: 'gauge', text: 'Report the frozen pressurizer pressure indication within 5 minutes of the pump trip (instructor judges)', start: { after: 'pump' }, within: 300 },
      { id: 'level', text: 'Keep pressurizer level above 15 % for 10 minutes after the trip', start: { after: 'pump' }, fail: { tag: 'PZR.LEVEL', op: '<', value: 15 }, within: 600 },
    ],
    diagnosis: { procedures: ['E-0', 'AOP-RCP'], after: 'pump' },
  },
];

export const REMOTE: RemoteFunction[] = [
  { id: 'rcp1-breaker', label: 'Reset the RCP 1 breaker', group: 'Primary', description: 'Clears an RCP 1 trip so the pump can be restarted.', delay: 180, action: { clearFault: 'RCP1_TRIP' }, done: 'RCP 1 breaker reset and racked in; ready for a start.' },
  { id: 'heaters', label: 'Restore power to the pressurizer heaters', group: 'Primary', description: 'Clears a heater failure.', delay: 300, action: { clearFault: 'HEATERS_FAIL' }, done: 'Pressurizer heater supply breakers closed.' },
  { id: 'spray', label: 'Isolate the stuck spray valve', group: 'Primary', description: 'Clears a stuck-open spray valve.', delay: 240, action: { clearFault: 'SPRAY_STUCK' }, done: 'Spray valve isolated locally.' },
  { id: 'block', label: 'Close the PORV block valves locally', group: 'Primary', description: 'Closes the block valves at the valve itself.', delay: 120, action: { input: 'PZR.BLOCK', value: false }, done: 'PORV block valves closed at the valves.' },
  { id: 'rods', label: 'Reset the rod control cabinets', group: 'Reactor', description: 'Clears a rod control failure.', delay: 300, action: { clearFault: 'RODS_STUCK' }, done: 'Rod control cabinets reset; urgent failure cleared.' },
  { id: 'tavg', label: 'Repair the Tavg channel', group: 'Instruments', description: 'Clears a failed Tavg channel.', delay: 900, action: { clearFault: 'TAVG_HIGH' }, done: 'Tavg channel repaired and returned to service.' },
  { id: 'pzrp', label: 'Repair the pressure control channel', group: 'Instruments', description: 'Clears a failed pressure control channel.', delay: 900, action: { clearFault: 'PZR_P_LOW' }, done: 'Pressure control channel repaired and returned to service.' },
  { id: 'afw', label: 'Restart the AFW pumps locally', group: 'Secondary', description: 'Clears an AFW pump failure.', delay: 300, action: { clearFault: 'AFW_FAIL' }, done: 'AFW pumps reset locally and ready.' },
  { id: 'vacuum', label: 'Start the standby air ejector', group: 'Secondary', description: 'Restores condenser vacuum.', delay: 600, action: { clearFault: 'CONDENSER_LOSS' }, done: 'Standby air ejector in service; condenser vacuum recovering.' },
];

export const PWR_INSTRUCTOR: InstructorPlant = {
  lessons: LESSONS,
  remote: REMOTE,
  practiceTags: ['PZR.PRESS', 'PZR.LEVEL', 'RCS.TAVG', 'SG.1.NR', 'SG.2.NR', 'RCS.FLOW.PCT'],
  faultProcedures: {
    RCP1_TRIP: ['AOP-RCP', 'E-0'],
    SBLOCA: ['E-0'],
    SGTR: ['AOP-SGTR', 'E-0'],
    ROD_DROP: ['AOP-ROD'],
    RODS_STUCK: ['AOP-ROD'],
    MFW_LOSS: ['AOP-FW', 'E-0'],
    AFW_FAIL: ['FR-H.1', 'E-0'],
    MSLB: ['E-0'],
    LOOP: ['E-0', 'ES-0.1'],
    PORV_STUCK: ['E-0'],
  },
};
