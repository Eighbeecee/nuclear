/** Unit 1's shell settings: header readings, trip status and keys. */
import type { PlantUi } from '../../../ui/layout/plantUi';

export const PLANT_UI: PlantUi = {
  brand: 'UNIT 1',
  subtitle: 'PWR simulator',
  chips: [
    { label: 'Power', tag: 'NI.PR.PCT', precision: 1 },
    { label: 'Output', tag: 'GEN.MWE', precision: 0 },
    { label: 'Tavg', tag: 'RCS.TAVG', precision: 1 },
    { label: 'PZR', tag: 'PZR.PRESS', precision: 2 },
  ],
  trip: { tag: 'RPS.TRIPPED', causeTag: 'RPS.TRIP_CAUSE', label: 'TRIPPED' },
  emergency: { tag: 'ESF.SI.ACTIVE', label: 'SI' },
  holdKeys: { w: 'ROD.OUT', s: 'ROD.IN' },
  nudges: [
    { down: ['d'], up: ['b'], input: 'CVCS.BORON.TARGET', step: 5, big: 1 },
    { down: ['-', '_'], up: ['=', '+'], input: 'TURB.LOAD.SP', step: 10, big: 50 },
  ],
  tripInput: 'RPS.MANUAL_TRIP',
  loadInput: 'TURB.LOAD.SP',
  shortcuts: [
    { group: 'Reactor', keys: 'W (hold)', action: 'Withdraw rods (manual rod control)' },
    { group: 'Reactor', keys: 'S (hold)', action: 'Insert rods (manual rod control)' },
    { group: 'Reactor', keys: 'D  /  B', action: 'Dilute / borate: boron target −5 / +5 ppm (Shift: 1 ppm)' },
    { group: 'Reactor', keys: 'Shift + X', action: 'Manual reactor trip' },
    { group: 'Turbine', keys: '−  /  +', action: 'Load setpoint −10 / +10 MWe (Shift: 50 MWe)' },
  ],
};
