/** One fixed step of the Unit 2 plant (skeleton: kinetics, AZ-5, alarms, game layer). */
import { stepAnnunciator } from '../../control/annunciator';
import type { InputValues, StepContext } from '../../engine/types';
import { stepKinetics } from '../core/kinetics';
import { stepGame } from '../game/game';
import { KINETICS_SUBSTEP } from '../params';
import { activeAlarms, ALARMS } from './alarms';
import { GAME } from './game';
import type { Unit2State } from './state';

/** AZ-5 inserts this much negative reactivity in the skeleton (rods arrive in R1). */
const AZ5_PCM = -5000;

export function reactivityPcm(s: Unit2State, inputs: Readonly<InputValues>): number {
  return Number(inputs['RX.TEST_RHO']) + (s.az5.active ? AZ5_PCM : 0);
}

export function stepPlant(s: Unit2State, inputs: Readonly<InputValues>, dt: number, ctx: StepContext): void {
  if (inputs['AZ5.MANUAL'] && !s.az5.active) {
    s.az5 = { active: true, cause: 'Manual' };
    ctx.emit({ kind: 'message', text: 'AZ-5: manual emergency shutdown' });
    ctx.emit({ kind: 'slowdown', reason: 'AZ-5' });
  }
  if (inputs['AZ5.RESET'] && s.az5.active) {
    s.az5 = { active: false, cause: '' };
    ctx.emit({ kind: 'message', text: 'AZ-5 reset' });
  }

  const n0 = s.kinetics.n;
  stepKinetics(s.kinetics, reactivityPcm(s, inputs) * 1e-5, 1e-9, dt, KINETICS_SUBSTEP);
  // Period from the logarithmic rate of change, filtered over about 2 s.
  const omega = Math.log(Math.max(s.kinetics.n, 1e-30) / Math.max(n0, 1e-30)) / dt;
  const filtered = 1 / (Number.isFinite(s.period) ? s.period : 1e9);
  const w = filtered + (omega - filtered) * Math.min(1, dt / 2);
  s.period = Math.abs(w) < 1e-6 ? Infinity : 1 / w;

  s.time += dt;
  stepAnnunciator(s.ann, ALARMS, activeAlarms(s), Boolean(inputs['ALARM.ACK']), ctx.emit);
  stepGame(GAME, s, inputs, dt, ctx);
}
