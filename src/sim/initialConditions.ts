/** Plant-level definitions of the sandbox starting states. */
import type { InitialCondition } from '../engine/types';
import type { CoreInitSpec } from './core/core';
import { BANK_OVERLAP_START, CORE_DT_RATED, T_COLD_SHUTDOWN, TAVG_HFP, TAVG_HZP } from './params';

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
  core: CoreInitSpec;
  /** Nominal power fraction, used for the coolant programme. */
  power: number;
}

const SHUTDOWN_DAYS = 14;

export const IC_SPECS: Record<InitialCondition, PlantIcSpec> = {
  'cold-shutdown': {
    label: 'Cold shutdown',
    power: 0,
    core: {
      n: 'source',
      shutdownBanksOut: false,
      overlapCounter: 0,
      modTemp: T_COLD_SHUTDOWN,
      flowFrac: 1,
      history: { kind: 'shutdown', daysSince: SHUTDOWN_DAYS },
      // Borated so even with every rod withdrawn, the cold core stays 1000 pcm subcritical.
      boron: { kind: 'aroReactivity', pcm: -1000 },
    },
  },
  'hot-standby': {
    label: 'Hot standby',
    power: 0,
    core: {
      n: 'source',
      shutdownBanksOut: true,
      overlapCounter: 0,
      modTemp: TAVG_HZP,
      flowFrac: 1,
      history: { kind: 'shutdown', daysSince: SHUTDOWN_DAYS },
      // Boron set so criticality is expected at the ECP rod position.
      boron: { kind: 'critical', atOverlapCounter: ECP_COUNTER },
    },
  },
  'hot-zero-power': {
    label: 'Hot zero power',
    power: 0,
    core: {
      n: 1e-5,
      shutdownBanksOut: true,
      overlapCounter: ECP_COUNTER,
      modTemp: TAVG_HZP,
      flowFrac: 1,
      history: { kind: 'shutdown', daysSince: SHUTDOWN_DAYS },
      boron: { kind: 'critical' },
    },
  },
  'power-50': {
    label: '50% power',
    power: 0.5,
    core: {
      n: 0.5,
      shutdownBanksOut: true,
      overlapCounter: withBankD(180),
      modTemp: tavgProgram(0.5),
      flowFrac: 1,
      history: { kind: 'equilibrium', power: 0.5 },
      boron: { kind: 'critical' },
    },
  },
  'power-100': {
    label: '100% power',
    power: 1,
    core: {
      n: 1,
      shutdownBanksOut: true,
      overlapCounter: withBankD(215),
      modTemp: tavgProgram(1),
      flowFrac: 1,
      history: { kind: 'equilibrium', power: 1 },
      boron: { kind: 'critical' },
    },
  },
};

/** Core inlet temperature that gives the programmed Tavg at a thermal power. */
export function inletForTavg(tavg: number, thermalPower: number, flowFrac = 1): number {
  return tavg - (CORE_DT_RATED * thermalPower) / Math.max(flowFrac, 0.05) / 2;
}
