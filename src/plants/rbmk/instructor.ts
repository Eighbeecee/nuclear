/**
 * Unit 2's instructor material (C3): lesson plans, the field operators'
 * local actions, and what solo practice may fail.
 */
import type { InstructorPlant, Lesson, RemoteFunction } from '../../sim/instructor/types';

export const LESSONS: Lesson[] = [
  {
    id: 'rbmk-feed',
    title: 'Loss of main feedwater at full power',
    summary: 'The main feed pumps trip two minutes in. Drum levels fall fast; the automatic AZ-5 comes on low level within about two minutes.',
    ic: 'power-100',
    minutes: 20,
    briefing: 'Unit 2 at full power, both turbines on line, all systems normal.',
    notes: [
      'The feed pumps trip at 0:02:00. Feed flow to both drums collapses; the emergency feed pumps start.',
      'A good crew presses AZ-5 before the automatic trip, enters EOP-AZ5 and confirms emergency feed.',
      'Levels recover slowly on emergency feed; watch that the crew does not overfill once the main feed pumps are back.',
    ],
    malfunctions: [{ kind: 'fault', fault: 'MFP_LOSS', trigger: { type: 'time', at: 120 }, ref: 'feed', note: 'Main feed pumps trip' }],
    criticalTasks: [
      { id: 'az5', text: 'Press AZ-5 within 45 seconds of losing feed', start: { after: 'feed' }, done: { tag: 'AZ5.ACTIVE', op: '==', value: true }, within: 45 },
      { id: 'level', text: 'Loop 1 drum level back above 20 % within 10 minutes of falling below 15 %', start: { tag: 'DRUM.1.LEVEL', op: '<', value: 15 }, done: { tag: 'DRUM.1.LEVEL', op: '>', value: 20 }, within: 600 },
    ],
    diagnosis: { procedures: ['EOP-AZ5'], after: 'feed' },
  },
  {
    id: 'rbmk-level-channel',
    title: 'Drum level channel fails high',
    summary: 'The level channel loop 1 feed control uses reads 15 % high from minute two, so the controller under-feeds and the true level settles low.',
    ic: 'power-100',
    minutes: 20,
    briefing: 'Unit 2 at full power. Instrument technicians are working on the loop 1 drum level transmitters.',
    notes: [
      'LEVEL1_HIGH from 0:02:00. The indicated loop 1 drum level is true; the feed controller sees it 15 % high.',
      'The crew should notice the drum level below its setpoint while the controller does nothing, take loop 1 feed to manual and enter AOP-DRUM.',
      'Field: the channel can be repaired from the instructor station (about 10 minutes).',
    ],
    malfunctions: [{ kind: 'fault', fault: 'LEVEL1_HIGH', trigger: { type: 'time', at: 120 }, ref: 'channel' }],
    criticalTasks: [
      { id: 'recover', text: 'Loop 1 drum level back above 40 % within 10 minutes of the failure', start: { after: 'channel' }, done: { tag: 'DRUM.1.LEVEL', op: '>', value: 40 }, within: 600 },
      { id: 'noaz5', text: 'Keep the reactor at power (no AZ-5) for 15 minutes', start: { after: 'channel' }, fail: { tag: 'AZ5.ACTIVE', op: '==', value: true }, within: 900 },
    ],
    diagnosis: { procedures: ['AOP-DRUM'], after: 'channel' },
  },
];

export const REMOTE: RemoteFunction[] = [
  { id: 'mcp1-breaker', label: 'Reset the MCP 1 breaker', group: 'Circulation', description: 'Clears an MCP 1 trip so the pump can be restarted.', delay: 180, action: { clearFault: 'MCP1_TRIP' }, done: 'MCP 1 breaker reset; the pump is ready to start.' },
  { id: 'mfp', label: 'Restart the main feed pumps locally', group: 'Feedwater', description: 'Clears a main feed pump trip.', delay: 600, action: { clearFault: 'MFP_LOSS' }, done: 'Main feed pumps reset and running.' },
  { id: 'efw', label: 'Reset the emergency feed pumps', group: 'Feedwater', description: 'Clears an emergency feed pump failure.', delay: 300, action: { clearFault: 'EFW_FAIL' }, done: 'Emergency feed pumps reset locally and ready.' },
  { id: 'fw1', label: 'Free the loop 1 feed valve', group: 'Feedwater', description: 'Clears a stuck loop 1 feed regulating valve.', delay: 240, action: { clearFault: 'FW1_STUCK' }, done: 'Loop 1 feed regulating valve freed; it answers its controller again.' },
  { id: 'level1', label: 'Repair the loop 1 level channel', group: 'Instruments', description: 'Clears the failed level channel.', delay: 600, action: { clearFault: 'LEVEL1_HIGH' }, done: 'Loop 1 drum level channel repaired and back in service.' },
  { id: 'bruk', label: 'Reset the BRU-K actuators', group: 'Steam', description: 'Clears a BRU-K that will not open.', delay: 300, action: { clearFault: 'BRUK_FAIL' }, done: 'BRU-K actuators reset; they answer their controller.' },
  { id: 'brua', label: 'Isolate the stuck BRU-A', group: 'Steam', description: 'Clears a stuck-open BRU-A.', delay: 240, action: { clearFault: 'BRUA_OPEN' }, done: 'BRU-A isolated by its manual valve.' },
  { id: 'reg', label: 'Reset the regulator rod drives', group: 'Reactor', description: 'Clears a regulator rod drive failure.', delay: 300, action: { clearFault: 'REG_FAIL' }, done: 'Regulator rod drive power restored.' },
];

export const RBMK_INSTRUCTOR: InstructorPlant = {
  lessons: LESSONS,
  remote: REMOTE,
  practiceTags: ['DRUM.1.LEVEL', 'DRUM.2.LEVEL', 'DRUM.1.PRESS', 'LOOP.1.FLOW', 'FW.2.FLOW'],
  faultProcedures: {
    MCP1_TRIP: ['AOP-MCP'],
    LOOP: ['EOP-AZ5'],
    MFP_LOSS: ['EOP-AZ5', 'AOP-DRUM'],
    EFW_FAIL: ['AOP-DRUM'],
    FW1_STUCK: ['AOP-DRUM'],
    LEVEL1_HIGH: ['AOP-DRUM'],
    REG_FAIL: ['AOP-ORM'],
  },
};
