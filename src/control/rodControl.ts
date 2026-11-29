/**
 * Automatic rod control: drives the control banks (sequenced) to hold loop
 * Tavg on the programmed Tref. Speed varies from 8 to 72 steps/min with the
 * size of the error. Hysteresis stops the rods hunting around the deadband.
 * Automatic withdrawal is blocked at low turbine load (C-5), where the
 * operator controls reactivity by hand.
 */
import {
  ROD_AUTO_FULL,
  ROD_AUTO_MIN_LOAD,
  ROD_AUTO_START,
  ROD_AUTO_STOP,
  ROD_SPEED_MAX,
  ROD_SPEED_MIN,
} from '../sim/params';

export interface RodCtlState {
  moving: boolean;
  /** Rod control is in automatic (for display). */
  auto: boolean;
}

export interface RodDemand {
  /** +1 withdraw, −1 insert, 0 hold. */
  direction: number;
  /** steps/min */
  speed: number;
}

export function autoRodDemand(s: RodCtlState, tavg: number, tref: number, turbineLoad: number): RodDemand {
  const err = tavg - tref;
  const mag = Math.abs(err);
  if (mag > ROD_AUTO_START) s.moving = true;
  else if (mag < ROD_AUTO_STOP) s.moving = false;
  if (!s.moving) return { direction: 0, speed: 0 };
  // Tavg above Tref → insert; below → withdraw (unless C-5 blocks it).
  const direction = err > 0 ? -1 : 1;
  if (direction > 0 && turbineLoad < ROD_AUTO_MIN_LOAD) return { direction: 0, speed: 0 };
  const f = Math.min(1, Math.max(0, (mag - ROD_AUTO_START) / (ROD_AUTO_FULL - ROD_AUTO_START)));
  return { direction, speed: ROD_SPEED_MIN + (ROD_SPEED_MAX - ROD_SPEED_MIN) * f };
}
