/** Unit 3's advisor: contextual hints, each with the screen to open (C6 stage 4). */
import type { TagValues } from '../../../engine/types';
import type { AdvisorRule } from '../../../sim/game/advisor';
import type { FusionState } from './plasma';

const n = (t: TagValues, id: string) => Number(t[id]);
const LIMITS: [string, string][] = [
  ['LIMIT.DENSITY', 'density: lower the density or burn setpoint'],
  ['LIMIT.BETA', 'beta: lower the burn setpoint or the heating'],
  ['LIMIT.Q', 'kink (q95): lower the plasma current'],
  ['LIMIT.RAD', 'radiation: less neon, more heating, or less density'],
  ['LIMIT.VERT', 'vertical position: check vertical control is on'],
];

export const ADVISOR_RULES: AdvisorRule<FusionState>[] = [
  {
    id: 'fx-disrupt',
    severity: 'warn',
    screen: 'plasma',
    delay: 2,
    check: (t) => {
      if (!t['PLASMA.ON'] || n(t, 'DISRUPT.INDEX') < 0.5) return false;
      const [, advice] = LIMITS.reduce((a, b) => (n(t, b[0]) > n(t, a[0]) ? b : a));
      return `Disruptivity ${n(t, 'DISRUPT.INDEX').toFixed(2)}. Nearest limit — ${advice}.`;
    },
  },
  { id: 'fx-terminated', severity: 'warn', screen: 'protection', delay: 1, check: (t) => Boolean(t['DISRUPT.RECENT']) && !t['PLASMA.ON'] && `The plasma was terminated: ${String(t['DISRUPT.LAST'])}. Follow EOP-TERM.` },
  { id: 'fx-margin', severity: 'warn', screen: 'magnets', delay: 5, check: (t) => n(t, 'MAG.B') > 0.5 && n(t, 'MAG.MARGIN') < 6 && `Coil ${n(t, 'MAG.T.HOTTEST')} has ${n(t, 'MAG.MARGIN').toFixed(1)} K of margin. Lower the fusion power (the neutrons heat the coils); check both refrigerator trains.` },
  { id: 'fx-flux', severity: 'info', screen: 'heating', delay: 10, check: (t) => Boolean(t['PLASMA.ON']) && n(t, 'CS.MINUTES') < 20 && `The solenoid's flux lasts ${n(t, 'CS.MINUTES').toFixed(0)} minutes. Raise the non-inductive fraction (more current drive, or a lower current) or plan a ramp-down.` },
  { id: 'fx-divertor', severity: 'warn', screen: 'protection', delay: 3, check: (t) => n(t, 'DIV.TPEAK') > 1000 && `The divertor peaks at ${n(t, 'DIV.TPEAK').toFixed(0)} °C. More neon radiates the power before the targets${n(t, 'ELM.FREQ') > 0 ? '; the ELMs are unmitigated: turn on the RMP coils' : ''}.` },
  { id: 'fx-blanket', severity: 'warn', screen: 'plant', delay: 3, check: (t) => n(t, 'BLK.T') > 680 && `The blanket structure is at ${n(t, 'BLK.T').toFixed(0)} °C (trip at 720 °C). Lower the fusion power, and check the circulators.` },
  { id: 'fx-heating', severity: 'info', screen: 'heating', delay: 5, check: (t) => n(t, 'HEAT.TRIPPED') > 0 && `${n(t, 'HEAT.TRIPPED')} heating unit(s) tripped: reset them (Heating & CD).` },
  { id: 'fx-tritium', severity: 'warn', screen: 'fuel', delay: 5, check: (t) => n(t, 'FUEL.T.STORE') < 200 && `Only ${n(t, 'FUEL.T.STORE').toFixed(0)} g of tritium in store. Lower the burn and check the tritium plant (AOP-TRITIUM).` },
  { id: 'fx-seed', severity: 'info', screen: 'protection', delay: 5, check: (t) => Boolean(t['PLASMA.ON']) && n(t, 'PLASMA.PLOSS') > 150 && n(t, 'PLASMA.FIMP') < 0.15 && 'Seed neon before raising the power: unradiated, the edge power overheats the divertor in seconds.' },
];
