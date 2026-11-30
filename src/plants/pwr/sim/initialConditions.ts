/** Plant-level definitions of the sandbox starting states. */
import type { InitialCondition } from '../../../engine/types';
import type { CoreInitSpec } from './core/core';
import {
  BANK_OVERLAP_START,
  RCS_P_NOMINAL,
  T_COLD_SHUTDOWN,
  TAVG_HFP,
  TAVG_HZP,
} from './params';

/** Programmed Tavg for a thermal power fraction. */
export function tavgProgram(power: number): number {
  return TAVG_HZP + (TAVG_HFP - TAVG_HZP) * Math.min(1, Math.max(0, power));
}

/** Overlap counter with control bank D at `dSteps` (A, B and C fully out). */
const withBankD = (dSteps: number) => 3 * BANK_OVERLAP_START + dSteps;

/** Estimated critical position for the startup: control bank D at 120 steps. */
export const ECP_COUNTER = withBankD(120);

export interface PlantIcSpec {
  label: string;
  /** Nominal thermal power fraction (sets coolant programme and heat removal). */
  power: number;
  core: Omit<CoreInitSpec, 'modTemp' | 'flowFrac'>;
  /** How decay/fission heat leaves the RCS: SG steam dumps, or RHR (cold shutdown). */
  sink: 'sg' | 'rhr';
  /** Loop Tavg (sg) or RHR return / lower plenum temperature (rhr), °C. */
  temp: number;
  /** Pressurizer pressure, MPa. */
  pressure: number;
}

const SHUTDOWN_DAYS = 14;

/** Unit 1's starting states (it has no 'low-power'; its low-power state is hot zero power). */
export const IC_SPECS: Partial<Record<InitialCondition, PlantIcSpec>> = {
  'cold-shutdown': {
    label: 'Cold shutdown',
    power: 0,
    sink: 'rhr',
    temp: T_COLD_SHUTDOWN,
    pressure: 2.8,
    core: {
      n: 'source',
      shutdownBanksOut: false,
      overlapCounter: 0,
      history: { kind: 'shutdown', daysSince: SHUTDOWN_DAYS },
      // Borated so even with every rod withdrawn, the cold core stays 1000 pcm subcritical.
      boron: { kind: 'aroReactivity', pcm: -1000 },
    },
  },
  'hot-standby': {
    label: 'Hot standby',
    power: 0,
    sink: 'sg',
    temp: TAVG_HZP,
    pressure: RCS_P_NOMINAL,
    core: {
      n: 'source',
      shutdownBanksOut: true,
      overlapCounter: 0,
      history: { kind: 'shutdown', daysSince: SHUTDOWN_DAYS },
      // Boron set so criticality is expected at the ECP rod position.
      boron: { kind: 'critical', atOverlapCounter: ECP_COUNTER },
    },
  },
  'hot-zero-power': {
    label: 'Hot zero power',
    power: 0,
    sink: 'sg',
    temp: TAVG_HZP,
    pressure: RCS_P_NOMINAL,
    core: {
      n: 1e-5,
      shutdownBanksOut: true,
      overlapCounter: ECP_COUNTER,
      history: { kind: 'shutdown', daysSince: SHUTDOWN_DAYS },
      boron: { kind: 'critical' },
    },
  },
  'power-50': {
    label: '50% power',
    power: 0.5,
    sink: 'sg',
    temp: tavgProgram(0.5),
    pressure: RCS_P_NOMINAL,
    core: {
      n: 0.5,
      shutdownBanksOut: true,
      overlapCounter: withBankD(180),
      history: { kind: 'equilibrium', power: 0.5 },
      boron: { kind: 'critical' },
    },
  },
  'power-100': {
    label: '100% power',
    power: 1,
    sink: 'sg',
    temp: tavgProgram(1),
    pressure: RCS_P_NOMINAL,
    core: {
      n: 1,
      shutdownBanksOut: true,
      overlapCounter: withBankD(215),
      history: { kind: 'equilibrium', power: 1 },
      boron: { kind: 'critical' },
    },
  },
};
