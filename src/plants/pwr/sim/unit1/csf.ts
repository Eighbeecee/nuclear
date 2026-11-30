/**
 * Critical safety function status (C2): six functions, each green (0),
 * yellow (1), orange (2) or red (3), from the plant's own indications. They
 * are watched after a trip; before it they read -1 (not monitored).
 * Simplified from the status trees real PWRs use: each colour beyond green
 * points to its recovery procedure.
 */
import type { TagValues } from '../../../../engine/types';

export const CSF = [
  { id: 'CSF.SUBCRIT', label: 'Subcriticality', procedure: 'FR-S.1' },
  { id: 'CSF.CORE_COOLING', label: 'Core cooling', procedure: 'FR-C.1' },
  { id: 'CSF.HEAT_SINK', label: 'Heat sink', procedure: 'FR-H.1' },
  { id: 'CSF.INTEGRITY', label: 'RCS integrity', procedure: 'FR-P.1' },
  { id: 'CSF.CONTAINMENT', label: 'Containment', procedure: 'E-0' },
  { id: 'CSF.INVENTORY', label: 'Inventory', procedure: 'FR-I.1' },
] as const;

const num = (t: TagValues, id: string) => Number(t[id]);

export function csfStatus(t: TagValues): Record<string, number> {
  const out: Record<string, number> = {};
  if (!t['RPS.TRIPPED'] && !t['ESF.SI.ACTIVE']) {
    for (const f of CSF) out[f.id] = -1;
    return out;
  }
  const pr = num(t, 'NI.PR.PCT');
  const sur = num(t, 'NI.SUR.DPM');
  out['CSF.SUBCRIT'] = pr > 5 ? 3 : sur > 0.2 ? 2 : sur > 0 ? 1 : 0;
  const sub = num(t, 'CORE.SUBCOOLING');
  const cet = num(t, 'CORE.TOUT');
  out['CSF.CORE_COOLING'] = cet > 650 ? 3 : cet > 370 ? 2 : sub < 0 ? 2 : sub < 15 ? 1 : 0;
  const levels = [num(t, 'SG.1.NR'), num(t, 'SG.2.NR')];
  const feed = num(t, 'SG.1.AFW') + num(t, 'SG.2.AFW') + num(t, 'SG.1.FEED') + num(t, 'SG.2.FEED');
  out['CSF.HEAT_SINK'] = levels.every((l) => l < 10) ? (feed < 5 ? 3 : 1) : levels.some((l) => l < 10) ? 1 : Math.max(num(t, 'SG.1.PRESS'), num(t, 'SG.2.PRESS')) > 8.4 ? 1 : 0;
  const tcold = Math.min(num(t, 'RCS.L1.TCOLD'), num(t, 'RCS.L2.TCOLD'));
  const p = num(t, 'PZR.PRESS');
  out['CSF.INTEGRITY'] = tcold < 120 && p > 7 ? 3 : tcold < 200 && p > 10 ? 2 : tcold < 250 && p > 12 ? 1 : 0;
  const leak = num(t, 'RCS.LEAK.LOCA');
  out['CSF.CONTAINMENT'] = leak > 50 ? 2 : leak > 0.5 ? 1 : 0;
  const lvl = num(t, 'PZR.LEVEL');
  out['CSF.INVENTORY'] = lvl > 92 || lvl < 5 ? 1 : 0;
  return out;
}
