/**
 * Instructor mode (C3): malfunctions the instructor sets up, and the
 * instructor's view of them. Plant-agnostic: `withInstructor` wraps any plant
 * model, so both units get the same instructor station.
 *
 * A malfunction is either one of the plant's own faults, or an instrument
 * failure: an indication that lies while the plant itself is fine. It waits
 * for its trigger (a time, a condition on the plant, or the instructor's
 * button), then becomes active after an optional delay. Removing it clears
 * the fault or restores the instrument.
 */
import type { Cond } from '../procedures/types';

/**
 * How a failed instrument reads:
 * - high / low: towards the top or bottom of its range (severity is how far, %).
 * - asis:       frozen at the reading it had when it failed.
 * - drift:      creeping away from the true value (severity: % of range per minute; negative drifts down).
 * - noise:      jumping about the true value (severity: % of range).
 */
export type InstrumentMode = 'high' | 'low' | 'asis' | 'drift' | 'noise';

export const INSTRUMENT_MODES: { id: InstrumentMode; label: string; severity: number; unit: string }[] = [
  { id: 'high', label: 'Fails high', severity: 100, unit: '% of the way to the top of range' },
  { id: 'low', label: 'Fails low', severity: 100, unit: '% of the way to the bottom of range' },
  { id: 'asis', label: 'Fails as is', severity: 0, unit: '' },
  { id: 'drift', label: 'Drifts', severity: 2, unit: '% of range per minute' },
  { id: 'noise', label: 'Noisy', severity: 3, unit: '% of range' },
];

export type Trigger =
  | { type: 'manual' }
  /** At this simulated time, seconds. */
  | { type: 'time'; at: number }
  /** As soon as this holds (checked once a simulated second). */
  | { type: 'cond'; cond: Cond };

export type MalfunctionStatus = 'armed' | 'pending' | 'active' | 'removed';

export interface Malfunction {
  id: string;
  kind: 'fault' | 'instrument';
  /** The plant's fault id (kind 'fault'). */
  fault?: string;
  /** The indication that fails (kind 'instrument'). */
  tag?: string;
  mode?: InstrumentMode;
  severity?: number;
  /** Seconds for an instrument failure to reach full effect. */
  ramp?: number;
  trigger: Trigger;
  /** Seconds from the trigger to the malfunction taking effect. */
  delay?: number;
  /** Instructor's note, e.g. what the crew should notice. */
  note?: string;
  status: MalfunctionStatus;
  armedAt: number;
  triggeredAt?: number;
  /** When it takes (or took) effect. */
  activeAt?: number;
  removedAt?: number;
  /** The true reading when an instrument failed (the starting point of the failure). */
  value0?: number | boolean;
}

/** One entry in the instructor's own log (never shown to the crew). */
export interface InstrLogEntry {
  t: number;
  text: string;
}

export interface InstrState {
  seq: number;
  /** Simulated time of the last step (read() has no clock of its own). */
  t: number;
  nextCheck: number;
  mal: Malfunction[];
  log: InstrLogEntry[];
}

export const newInstrState = (t = 0): InstrState => ({ seq: 0, t, nextCheck: t, mal: [], log: [] });

/** The instructor state for the station (the INSTR.STATE tag). */
export const INSTR_TAG = { id: 'INSTR.STATE', label: 'Instructor station (JSON)', group: 'Instructor' };

/** Tag ids the crew must not see while an instructor runs the session. */
export function isInstructorTag(id: string): boolean {
  return id.startsWith('INSTR.') || id.startsWith('FAULT.') || id === 'SCN.STATE';
}
