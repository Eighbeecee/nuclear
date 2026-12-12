/** Unit 3's shell settings: header readings and status (C6). */
import type { PlantUi } from '../../../ui/layout/plantUi';

export const PLANT_UI: PlantUi = {
  brand: 'UNIT 3',
  subtitle: 'Fusion tokamak',
  chips: [
    { label: 'Fusion', tag: 'FUS.P', precision: 0 },
    { label: 'Q', tag: 'FUS.Q', precision: 1 },
    { label: 'Ip', tag: 'PLASMA.IP', precision: 2 },
    { label: 'βN', tag: 'PLASMA.BETAN', precision: 2 },
    { label: 'n/nG', tag: 'PLASMA.NGFRAC', precision: 2 },
    { label: 'Disruptivity', tag: 'DISRUPT.INDEX', precision: 2 },
  ],
  trip: { tag: 'DISRUPT.RECENT', causeTag: 'DISRUPT.LAST', label: 'DISRUPTION', normal: 'No disruption' },
  holdKeys: {},
  nudges: [{ down: ['['], up: [']'], input: 'BURN.SP', step: 10, big: 100 }],
  tripInput: 'SPI.FIRE',
  shortcuts: [
    { group: 'Unit 3', keys: '[ / ]', action: 'Fusion power setpoint −/+ 10 MW (Shift: 100 MW)' },
    { group: 'Unit 3', keys: 'Shift+X', action: 'Fire the shattered pellets (end the plasma, mitigated)' },
  ],
};
