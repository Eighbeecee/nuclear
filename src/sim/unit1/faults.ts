/**
 * Plant faults. Each is a flag in plant state (saved with the game). The
 * physics and control code check these flags; injecting or clearing a fault is
 * a model command. One-shot faults act once and do not stay set.
 */
import type { Unit1State } from './state';

export interface FaultDef {
  id: string;
  label: string;
  group: string;
  description: string;
  /** Acts once when injected (e.g. a spurious trip) rather than persisting. */
  oneShot?: boolean;
}

export const FAULTS = [
  { id: 'RCP1_TRIP', label: 'RCP 1 trip', group: 'Primary', description: 'Reactor coolant pump 1 trips and cannot be restarted until the fault clears.' },
  { id: 'PORV_STUCK', label: 'PORV stuck open', group: 'Primary', description: 'A pressurizer PORV sticks open. Closing the PORV block valves isolates it.' },
  { id: 'SPRAY_STUCK', label: 'Spray valve stuck open', group: 'Primary', description: 'The pressurizer spray valve sticks fully open (while RCPs run).' },
  { id: 'HEATERS_FAIL', label: 'Pressurizer heaters fail', group: 'Primary', description: 'All pressurizer heaters lose power.' },
  { id: 'SBLOCA', label: 'Small-break LOCA', group: 'Primary', description: 'A cold-leg break leaks about 30 kg/s at full pressure into containment.' },
  { id: 'SGTR', label: 'SG 1 tube rupture', group: 'Primary', description: 'A steam generator 1 tube breaks: about 25 kg/s of reactor coolant leaks into the secondary side.' },
  { id: 'ROD_DROP', label: 'Dropped rod', group: 'Reactor', description: 'A control rod drops into the core (−250 pcm) until it is recovered.' },
  { id: 'RODS_STUCK', label: 'Rod control failure', group: 'Reactor', description: 'Control rods cannot be moved in manual or automatic (a trip still inserts them).' },
  { id: 'TAVG_HIGH', label: 'Tavg channel fails high', group: 'Instruments', description: 'The controlling Tavg channel reads 6 K high. Rod control, steam dumps and the level programme act on the false value.' },
  { id: 'PZR_P_LOW', label: 'Pressure control channel fails low', group: 'Instruments', description: 'The pressurizer pressure control channel reads 0.5 MPa low, so the controller drives real pressure up.' },
  { id: 'MFW_LOSS', label: 'Loss of main feedwater', group: 'Secondary', description: 'Both main feed pumps trip.' },
  { id: 'AFW_FAIL', label: 'AFW pumps fail', group: 'Secondary', description: 'The auxiliary feedwater pumps will not run.' },
  { id: 'MSLB', label: 'Steam line break', group: 'Secondary', description: 'A main steam header break downstream of the MSIVs releases about 400 kg/s. Closing the MSIVs isolates it.' },
  { id: 'CONDENSER_LOSS', label: 'Loss of condenser vacuum', group: 'Secondary', description: 'The condenser is lost: the turbine trips and the steam dumps are unavailable (use the ARVs).' },
  { id: 'TURBINE_TRIP', label: 'Spurious turbine trip', group: 'Secondary', description: 'The turbine trips once.', oneShot: true },
  { id: 'LOOP', label: 'Loss of offsite power', group: 'Electrical', description: 'Offsite power is lost: RCPs, main feed pumps, heaters and the condenser are lost; diesels keep SI, charging and AFW running.' },
] as const satisfies readonly FaultDef[];

export type FaultId = (typeof FAULTS)[number]['id'];

export const fault = (s: Unit1State, id: FaultId) => Boolean(s.faults[id]);

/** Leak coefficients (kg/s per √MPa). */
export const SBLOCA_K = 7.6; // ≈ 30 kg/s at 15.5 MPa
export const SGTR_K = 8.5; // ≈ 25 kg/s at 8.7 MPa ΔP
/** Steam line break: kg/s per MPa of header pressure. */
export const MSLB_K = 60; // ≈ 400 kg/s at 6.7 MPa
/** Instrument fault biases. */
export const TAVG_FAULT_BIAS = 6;
export const PZR_P_FAULT_BIAS = -0.5;
export const DROPPED_ROD_PCM = -250;
