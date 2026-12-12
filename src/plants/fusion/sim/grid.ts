/**
 * Unit 3 in grid mode (C6 stage 4): the grid dispatches the generator's gross
 * output in 15-minute blocks. The turbine follows the heat, so auto-dispatch
 * sets the burn setpoint (about 1.89 MW of fusion per MWe), with a trim.
 */
import type { GridConfig, GridProfile } from '../../../sim/game/grid';
import type { FusionState } from './plasma';

const DAY: GridProfile['day'] = [
  [0, 0.92, 45],
  [3, 0.7, 30],
  [6, 0.75, 40],
  [8, 0.9, 70],
  [12, 0.88, 65],
  [17, 0.95, 100],
  [19, 0.96, 115],
  [22, 0.85, 60],
  [24, 0.92, 45],
];

/** Fusion power per MWe of gross output near the design point. */
export const FUSION_PER_MWE = 2000 / 1058;

export const GRID: GridConfig<FusionState> = {
  profiles: [
    { id: 'day', title: 'Typical day', summary: 'A day of ordinary demand: an overnight dip to 70 % and an evening peak. Each change moves the burn, its density and its limits.', duration: 24 * 3600, noise: 15, day: DAY },
    { id: 'base', title: 'Base load', summary: 'Flat out for a day: keep the plasma inside its limits and the machine healthy for 24 hours.', duration: 24 * 3600, noise: 8, day: [[0, 0.98, 50], [24, 0.98, 50]] },
  ],
  ratedMWe: 1060,
  maxTarget: 1040,
  starts: [
    { ic: 'power-100', label: 'Burning at 2000 MW', grace: 0 },
    { ic: 'power-50', label: 'Burning at 1000 MW', grace: 0 },
  ],
  score: { tolerance: 20, imbalanceFactor: 1.5, tripCost: 500_000, emergencyCost: 250_000, violationCostPerSecond: 200, randomFaults: 0.5, autoDispatch: -0.2 },
  multipliers: [{ id: 'manual-fuel', label: 'fuelling by hand (no density or burn control)', value: 0.4, active: (_s, inputs) => Number(inputs['DENS.MODE']) === 0 }],
  emergencyLabel: 'Disruption mitigation',
  randomFaults: [
    { id: 'GYRO_ARCS', weight: 3, repairMin: [0, 0] },
    { id: 'BEAMS_TRIP', weight: 2, repairMin: [0, 0] },
    { id: 'TG_TRIP', weight: 1, repairMin: [0, 0] },
    { id: 'CRYO_A_TRIP', weight: 2, repairMin: [20, 60] },
    { id: 'CIRC1_TRIP', weight: 2, repairMin: [20, 60] },
    { id: 'RMP_FAIL', weight: 2, repairMin: [15, 45] },
    { id: 'DENS_LOW', weight: 1, repairMin: [10, 30] },
  ],
  faultMeanInterval: 6 * 3600,
  plant: {
    mwe: (s) => s.b?.tg.mwe ?? 0,
    // A disruption during the session is charged as an emergency.
    emergency: (s) => Boolean(s.lastDisruption && s.time - s.lastDisruption.time < 1),
    violations: (s) => {
      const out: string[] = [];
      if (s.mode !== 'none' && s.disruptivity > 0.5) out.push('Disruptivity above 0.5');
      if (s.m && s.m.div.peak > 1200) out.push('Divertor above 1200 °C');
      if (s.b && s.b.he.tStruct > 680) out.push('Blanket above 680 °C');
      return out;
    },
  },
};
