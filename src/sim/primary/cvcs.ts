/**
 * Chemical and volume control system (simplified):
 * - Letdown from the RCS (orifice selection) to the volume control tank (VCT),
 *   diverted to the holdup tanks when the VCT is high.
 * - Charging from the VCT back to the RCS; the flow is set by the level controller.
 * - Reactor makeup: AUTO tops up the VCT at RCS boron concentration when low;
 *   DILUTE/BORATE deliver a batch of pure water / boric acid to the VCT.
 *
 * RCS boron follows from mixing: M_rcs·dB/dt = W_charging·(C_vct − B).
 */
import {
  BORIC_ACID_PPM,
  CHARGING_MAX,
  LETDOWN_OPTIONS,
  MAKEUP_RATE_MAX,
  PZR_HEATER_CUTOFF_LEVEL,
  VCT_AUTO_MAKEUP_START,
  VCT_AUTO_MAKEUP_STOP,
  VCT_CAPACITY,
  VCT_DIVERT_START,
  VCT_DIVERT_STOP,
} from '../params';
import type { SimEvent } from '../../engine/types';

export const MAKEUP_AUTO = 0;
export const MAKEUP_DILUTE = 1;
export const MAKEUP_BORATE = 2;
export const MAKEUP_OPTIONS = [
  { value: MAKEUP_AUTO, label: 'Auto' },
  { value: MAKEUP_DILUTE, label: 'Dilute' },
  { value: MAKEUP_BORATE, label: 'Borate' },
];
export const LETDOWN_SELECT_OPTIONS = LETDOWN_OPTIONS.map((w, i) => ({
  value: i,
  label: i === 0 ? 'Isolated' : `${w} kg/s`,
}));

export interface CvcsState {
  vctMass: number;
  vctBoron: number;
  autoMakeupActive: boolean;
  diverting: boolean;
  /** Remaining batch, kg (0 = no batch running). */
  batchRemaining: number;
  /** Mode of the running batch (dilute or borate). */
  batchMode: number;
  /** Letdown isolated by the low pressurizer level interlock. */
  letdownIsolated: boolean;
  prevStart: boolean;
  prevStop: boolean;
  /** Last-step flows for display, kg/s. */
  charging: number;
  letdown: number;
  makeup: number;
  makeupBoron: number;
  divert: number;
  /** Cumulative water sent to holdup tanks, kg. */
  holdupMass: number;
}

export interface CvcsInputs {
  chargingDemand: number;
  letdownSelect: number;
  makeupMode: number;
  makeupRate: number;
  batchSize: number;
  start: boolean;
  stop: boolean;
  rcsBoron: number;
  pzrLevel: number;
}

export function initCvcs(rcsBoron: number): CvcsState {
  return {
    vctMass: 0.5 * VCT_CAPACITY,
    vctBoron: rcsBoron,
    autoMakeupActive: false,
    diverting: false,
    batchRemaining: 0,
    batchMode: MAKEUP_DILUTE,
    letdownIsolated: false,
    prevStart: false,
    prevStop: false,
    charging: 0,
    letdown: 0,
    makeup: 0,
    makeupBoron: 0,
    divert: 0,
    holdupMass: 0,
  };
}

export const vctLevel = (s: CvcsState) => (s.vctMass / VCT_CAPACITY) * 100;

export function stepCvcs(s: CvcsState, inp: CvcsInputs, dt: number, emit: (e: SimEvent) => void): void {
  // --- Batch control
  if (inp.start && !s.prevStart) {
    if (inp.makeupMode === MAKEUP_AUTO) {
      emit({ kind: 'message', text: 'Makeup: select DILUTE or BORATE before starting a batch' });
    } else if (inp.batchSize > 0) {
      s.batchRemaining = inp.batchSize;
      s.batchMode = inp.makeupMode;
      emit({
        kind: 'message',
        text: `Makeup: ${inp.makeupMode === MAKEUP_DILUTE ? 'dilution' : 'boration'} of ${Math.round(inp.batchSize)} kg started`,
      });
    }
  }
  if (inp.stop && !s.prevStop && s.batchRemaining > 0) {
    s.batchRemaining = 0;
    emit({ kind: 'message', text: 'Makeup: batch stopped' });
  }
  s.prevStart = inp.start;
  s.prevStop = inp.stop;

  // --- Letdown, with isolation on low pressurizer level
  if (inp.pzrLevel < PZR_HEATER_CUTOFF_LEVEL && !s.letdownIsolated) {
    s.letdownIsolated = true;
    emit({ kind: 'message', text: 'Letdown isolated: low pressurizer level' });
  } else if (s.letdownIsolated && inp.pzrLevel > PZR_HEATER_CUTOFF_LEVEL + 3) {
    s.letdownIsolated = false;
    emit({ kind: 'message', text: 'Letdown isolation reset' });
  }
  const letdown = s.letdownIsolated ? 0 : (LETDOWN_OPTIONS[inp.letdownSelect] ?? 0);

  // --- Charging from the VCT (lost if the VCT is empty)
  const charging = s.vctMass > 50 ? Math.min(CHARGING_MAX, Math.max(0, inp.chargingDemand)) : 0;

  // --- VCT level control: divert and auto makeup
  const level = vctLevel(s);
  if (level > VCT_DIVERT_START) s.diverting = true;
  else if (level < VCT_DIVERT_STOP) s.diverting = false;
  if (inp.makeupMode === MAKEUP_AUTO && level < VCT_AUTO_MAKEUP_START) s.autoMakeupActive = true;
  if (level > VCT_AUTO_MAKEUP_STOP || inp.makeupMode !== MAKEUP_AUTO) s.autoMakeupActive = false;

  let makeup = 0;
  let makeupBoron = 0;
  const rate = Math.min(MAKEUP_RATE_MAX, Math.max(0, inp.makeupRate));
  if (s.batchRemaining > 0) {
    makeup = Math.min(rate, s.batchRemaining / dt);
    makeupBoron = s.batchMode === MAKEUP_BORATE ? BORIC_ACID_PPM : 0;
    s.batchRemaining -= makeup * dt;
    if (s.batchRemaining <= 1e-6) {
      s.batchRemaining = 0;
      emit({ kind: 'message', text: 'Makeup: batch complete' });
    }
  } else if (s.autoMakeupActive) {
    makeup = rate;
    makeupBoron = inp.rcsBoron; // blender set to RCS concentration
  }

  const divert = s.diverting ? letdown : 0;
  const toVct = letdown - divert;
  const boronMass = s.vctMass * s.vctBoron + dt * (toVct * inp.rcsBoron + makeup * makeupBoron - charging * s.vctBoron);
  s.vctMass = Math.max(0, s.vctMass + dt * (toVct + makeup - charging));
  s.vctBoron = s.vctMass > 1 ? Math.max(0, boronMass / s.vctMass) : s.vctBoron;
  s.holdupMass += divert * dt;

  s.charging = charging;
  s.letdown = letdown;
  s.makeup = makeup;
  s.makeupBoron = makeupBoron;
  s.divert = divert;
}

/** RCS boron change over a step from charging at VCT concentration. */
export function rcsBoronChange(s: CvcsState, rcsBoron: number, rcsMass: number, dt: number): number {
  return (dt * s.charging * (s.vctBoron - rcsBoron)) / rcsMass;
}
