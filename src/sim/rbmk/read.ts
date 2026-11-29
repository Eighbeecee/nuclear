/** Fill the tag values from the plant state. */
import { unacknowledgedCount } from '../../control/annunciator';
import type { TagValues } from '../../engine/types';
import { readGame } from '../game/game';
import { ALARMS } from './alarms';
import { GAME } from './game';
import type { Unit2State } from './state';

export function readPlant(s: Unit2State, out: TagValues): void {
  out['NI.POWER.PCT'] = s.kinetics.n * 100;
  out['NI.PERIOD.S'] = Number.isFinite(s.period) && Math.abs(s.period) < 1e5 ? s.period : Infinity;
  out['RX.RHO.TOTAL'] = NaN;
  out['AZ5.ACTIVE'] = s.az5.active;
  out['AZ5.CAUSE'] = s.az5.cause || '—';
  for (const a of ALARMS) out[`ALM.${a.id}`] = s.ann.windows[a.id] ?? 0;
  out['ALARM.UNACKED'] = unacknowledgedCount(s.ann);
  const present = ALARMS.filter((a) => (s.ann.windows[a.id] ?? 0) !== 0).map((a) => a.label);
  out['ALARM.LIST'] = present.length ? present.join('; ') : '—';
  readGame(GAME, s, out);
}
