/**
 * Pressurizer pressure and level controllers, each with MAN/AUTO and bumpless transfer.
 *
 * Pressure: a master PI controller whose output (MPa-equivalent) drives
 * proportional heaters (full on at −0.1, off at +0.1), backup heaters (on
 * below −0.17, off above −0.10) and spray (opening from +0.17 to fully open at +0.52).
 *
 * Level: PI on programmed level error, setting charging flow around the letdown flow.
 */
import {
  CHARGING_MAX,
  PZR_LEVEL_FULL,
  PZR_LEVEL_NOLOAD,
  TAVG_HFP,
  TAVG_HZP,
} from '../sim/params';

export const MODE_MAN = 0;
export const MODE_AUTO = 1;
export const MAN_AUTO_OPTIONS = [
  { value: MODE_MAN, label: 'Manual' },
  { value: MODE_AUTO, label: 'Auto' },
];

// ---------------------------------------------------------------- Pressure
const P_KP = 1.0;
const P_TI = 120; // s

export interface PressureCtlState {
  /** Integral term, MPa-equivalent. */
  integral: number;
  backupOn: boolean;
  /** Controller output, MPa-equivalent (for display). */
  output: number;
}

export interface PressureCtlOut {
  propFrac: number;
  backupOn: boolean;
  sprayFrac: number;
}

const propFromOutput = (o: number) => Math.min(1, Math.max(0, 0.5 - o / 0.2));
const sprayFromOutput = (o: number) => Math.min(1, Math.max(0, (o - 0.17) / 0.35));

/** Controller output needed for a given proportional-heater fraction (used for initialisation). */
export const outputForProp = (prop: number) => (0.5 - prop) * 0.2;

export function stepPressureCtl(
  s: PressureCtlState,
  mode: number,
  pressure: number,
  setpoint: number,
  manual: PressureCtlOut,
  dt: number,
): PressureCtlOut {
  const err = pressure - setpoint;
  if (mode !== MODE_AUTO) {
    // Track so the switch to AUTO is bumpless on the proportional heaters.
    s.integral = outputForProp(manual.propFrac) - P_KP * err;
    s.output = outputForProp(manual.propFrac);
    s.backupOn = manual.backupOn;
    return manual;
  }
  const out = P_KP * err + s.integral;
  // Anti-windup: integrate only while the output is inside the active band.
  if (out > -0.25 && out < 0.6) s.integral += (P_KP / P_TI) * err * dt;
  s.integral = Math.min(0.6, Math.max(-0.25, s.integral));
  s.output = out;
  if (out < -0.17) s.backupOn = true;
  else if (out > -0.1) s.backupOn = false;
  return { propFrac: propFromOutput(out), backupOn: s.backupOn, sprayFrac: sprayFromOutput(out) };
}

// ---------------------------------------------------------------- Level
const L_KP = 2.0; // kg/s per % level
const L_TI = 600; // s

export interface LevelCtlState {
  integral: number;
}

/** Programmed pressurizer level for an average loop temperature, %. */
export function levelProgram(tavg: number): number {
  const f = Math.min(1, Math.max(0, (tavg - TAVG_HZP) / (TAVG_HFP - TAVG_HZP)));
  return PZR_LEVEL_NOLOAD + (PZR_LEVEL_FULL - PZR_LEVEL_NOLOAD) * f;
}

export function stepLevelCtl(
  s: LevelCtlState,
  mode: number,
  level: number,
  setpoint: number,
  letdown: number,
  manualCharging: number,
  dt: number,
): number {
  const err = setpoint - level;
  if (mode !== MODE_AUTO) {
    s.integral = manualCharging - letdown - L_KP * err;
    return manualCharging;
  }
  const raw = letdown + L_KP * err + s.integral;
  if (raw > 0 && raw < CHARGING_MAX) s.integral += (L_KP / L_TI) * err * dt;
  return Math.min(CHARGING_MAX, Math.max(0, raw));
}
