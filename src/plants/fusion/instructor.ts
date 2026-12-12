/** Unit 3's instructor material (C6 stage 4): lessons, the field crews' local actions, practice. */
import type { InstructorPlant, Lesson, RemoteFunction } from '../../sim/instructor/types';

export const LESSONS: Lesson[] = [
  {
    id: 'fx-cryo',
    title: 'Refrigerator train lost at full power',
    summary: 'Train A trips two minutes in. The coils warm towards a quench unless fusion power comes down.',
    ic: 'power-100',
    minutes: 30,
    briefing: 'Unit 3 at full power, 2000 MW, all systems normal.',
    notes: [
      'CRYO_A_TRIP at 0:02:00. The helium supply warms; the hottest coil loses a kelvin of margin every two minutes or so.',
      'A good crew enters AOP-MAGNET and lowers the burn to about half power within ten minutes, then asks the field crew for the train.',
      'Field: the train can be restored from the instructor station (about 10 minutes).',
    ],
    malfunctions: [{ kind: 'fault', fault: 'CRYO_A_TRIP', trigger: { type: 'time', at: 120 }, ref: 'cryo', note: 'Refrigerator train A trips' }],
    criticalTasks: [{ id: 'power', text: 'Fusion power below 1200 MW within 10 minutes of the trip', start: { after: 'cryo' }, done: { tag: 'FUS.P', op: '<', value: 1200 }, within: 600 }],
    diagnosis: { procedures: ['AOP-MAGNET'], after: 'cryo' },
  },
  {
    id: 'fx-circulator',
    title: 'Helium circulator trips at full power',
    summary: 'Circulator 1 trips two minutes in. The blanket structure runs past its alarm unless the burn comes down.',
    ic: 'power-100',
    minutes: 20,
    briefing: 'Unit 3 at full power, 2000 MW, all systems normal.',
    notes: [
      'CIRC1_TRIP at 0:02:00. Half the helium flow is lost; the blanket structure climbs towards 690 °C (alarm 680, trip 720).',
      'A good crew enters AOP-BLANKET, lowers the burn to about 1500 MW, and asks the field crew to restart the circulator.',
      'Field: the circulator can be restarted from the instructor station (about 15 minutes).',
    ],
    malfunctions: [{ kind: 'fault', fault: 'CIRC1_TRIP', trigger: { type: 'time', at: 120 }, ref: 'circ', note: 'Helium circulator 1 trips' }],
    criticalTasks: [{ id: 'cool', text: 'Blanket structure below 680 °C within 10 minutes of the trip', start: { after: 'circ' }, done: { tag: 'BLK.T', op: '<', value: 680 }, within: 600 }],
    diagnosis: { procedures: ['AOP-BLANKET'], after: 'circ' },
  },
];

export const REMOTE: RemoteFunction[] = [
  { id: 'fx-cryo-a', label: 'Restore refrigerator train A', group: 'Magnets', description: 'Field crew resets and restarts train A.', delay: 600, action: { clearFault: 'CRYO_A_TRIP' }, done: 'Refrigerator train A is back in service.' },
  { id: 'fx-circ-1', label: 'Restart helium circulator 1', group: 'Blanket', description: 'Field crew resets circulator 1 and restarts it.', delay: 900, action: { clearFault: 'CIRC1_TRIP' }, done: 'Helium circulator 1 is running.' },
  { id: 'fx-vs', label: 'Repair the vertical controller supply', group: 'Plasma', description: 'Electricians replace the failed power supply.', delay: 1200, action: { clearFault: 'VS_FAIL' }, done: 'The vertical controller is powered again.' },
  { id: 'fx-interferometer', label: 'Recalibrate the interferometer', group: 'Instruments', description: 'Technicians recalibrate the density interferometer.', delay: 300, action: { clearFault: 'DENS_LOW' }, done: 'The density interferometer is recalibrated.' },
  { id: 'fx-rmp', label: 'Restore the RMP coil supply', group: 'Divertor', description: 'Electricians reset the RMP coil power supply.', delay: 900, action: { clearFault: 'RMP_FAIL' }, done: 'The RMP coils are powered again.' },
  { id: 'fx-tplant', label: 'Restart the tritium plant', group: 'Fuel cycle', description: 'The tritium plant crew restarts isotope separation.', delay: 1800, action: { clearFault: 'TPLANT_FAIL' }, done: 'The tritium plant is processing again.' },
];

export const FUSION_INSTRUCTOR: InstructorPlant = {
  lessons: LESSONS,
  remote: REMOTE,
  practiceTags: ['PLASMA.N', 'MAG.T.MAX', 'HE.T.OUT', 'DIV.T', 'CS.FLUX'],
  faultProcedures: {
    CRYO_A_TRIP: ['AOP-MAGNET'],
    COIL_HOTSPOT: ['AOP-MAGNET'],
    CIRC1_TRIP: ['AOP-BLANKET'],
    TPLANT_FAIL: ['AOP-TRITIUM'],
    VS_FAIL: ['EOP-TERM'],
    DENS_LOW: ['EOP-TERM'],
  },
};
