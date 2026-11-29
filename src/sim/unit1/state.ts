/** Unit 1 plant state: everything needed to save, restore and step the plant. */
import type { AnnunciatorState } from '../../control/annunciator';
import type { LevelCtlState, PressureCtlState } from '../../control/pzrControl';
import type { RodCtlState } from '../../control/rodControl';
import type { TripId } from '../../control/rps';
import type { CoreState } from '../core/core';
import type { CvcsState } from '../primary/cvcs';
import type { PzrState } from '../primary/pressurizer';
import type { RcsState } from '../primary/rcs';
import type { SecondaryState } from '../secondary/secondary';

export interface RpsState {
  /** First trip signal that tripped the reactor (empty when not tripped). */
  firstOut: TripId | '';
  /** All trip signals present on the last step. */
  active: TripId[];
  /** IR and PR low-setpoint trips blocked (latched above P-10). */
  lowSetpointsBlocked: boolean;
  prevReset: boolean;
}

export interface EsfState {
  siActive: boolean;
  siCause: string;
  /** Low-pressure SI signal blocked (operator block, effective below P-11). */
  siBlocked: boolean;
  /** Low-Tavg feedwater isolation latched after a reactor trip (cleared by trip reset). */
  fwiLowTavg: boolean;
  fwIsolated: boolean;
  siFlow: number;
  prevSiManual: boolean;
  prevSiReset: boolean;
}

export interface RhrState {
  inService: boolean;
  /** Cooldown target that ramps down to cold shutdown temperature, °C. */
  target: number;
  integral: number;
  flow: number;
}

export interface Unit1State {
  core: CoreState;
  rcs: RcsState;
  pzr: PzrState;
  cvcs: CvcsState;
  sec: SecondaryState;
  pressureCtl: PressureCtlState;
  levelCtl: LevelCtlState;
  rodCtl: RodCtlState;
  rps: RpsState;
  esf: EsfState;
  rhr: RhrState;
  ann: AnnunciatorState;
  /** RCS boron concentration, ppm. */
  boron: number;
  /** Pressurizer pressure setpoint in use, MPa (for deviation alarms). */
  pzrSetpoint: number;
  /** Heat delivered to the coolant by the core last step, MW. */
  coreHeat: number;
  /** Rod motion last step, steps/min (signed), for display. */
  rodSpeed: number;
  /** Latches so interlock messages are not repeated every step. */
  notices: Record<string, boolean>;
}

export const rcsTotalMass = (s: Unit1State) => s.rcs.liquidMass + s.pzr.m;
