/** One fixed step of the Unit 2 plant. */
import { stepAnnunciator } from '../../control/annunciator';
import type { InputValues, StepContext } from '../../engine/types';
import { stepGame } from '../game/game';
import { MCP_PER_HALF, TG_COUNT } from '../params';
import { activeAlarms, ALARMS } from './alarms';
import { H_FEED, mixedInlet } from './channels';
import { stepLoop } from './circulation';
import { stepCore, stepRods } from './core';
import { stepFeed } from './feed';
import { GAME } from './game';
import { groupByValue } from './groups';
import type { Unit2State } from './state';
import { stepSteam } from './steam';

/** Emergency protection set points (R1: power and period; the full set arrives in R4). */
export const AZ5_POWER = 1.1;
export const AZ5_PERIOD = 10;

function trip(s: Unit2State, cause: string, ctx: StepContext): void {
  if (s.az5.active) return;
  s.az5 = { active: true, cause };
  ctx.emit({ kind: 'message', text: `AZ-5: ${cause}` });
  ctx.emit({ kind: 'slowdown', reason: 'AZ-5' });
}

const num = (v: unknown) => Number(v);

export function stepPlant(s: Unit2State, inputs: Readonly<InputValues>, dt: number, ctx: StepContext): void {
  const c = s.core;
  if (inputs['AZ5.MANUAL']) trip(s, 'Manual', ctx);
  if (c.kinetics.n > AZ5_POWER) trip(s, 'Excess power', ctx);
  if (c.period > 0 && c.period < AZ5_PERIOD && c.kinetics.n > 1e-6) trip(s, 'Short period', ctx);
  if (inputs['AZ5.RESET'] && s.az5.active) {
    s.az5 = { active: false, cause: '' };
    ctx.emit({ kind: 'message', text: 'AZ-5 reset' });
  }

  // Rods.
  const dir = (inputs['ROD.IN'] ? 1 : 0) - (inputs['ROD.OUT'] ? 1 : 0);
  const group = groupByValue(num(inputs['ROD.GROUP']));
  // Emergency rods are only moved out (cocked) after a reset; they never insert by hand.
  const allowed = group.value === 13 ? (dir < 0 && !s.az5.active ? dir : 0) : dir;
  stepRods(c, { drive: [{ rods: group.rods, dir: allowed }], scram: s.az5.active }, dt);

  // Core, with the coolant boundary from each loop.
  const loops = s.circ.loops;
  c.bc = {
    p: [loops[0].p, loops[1].p],
    flow: [loops[0].flow, loops[1].flow],
    hIn: [mixedInlet(loops[0].p, loops[0].feed, loops[0].flow), mixedInlet(loops[1].p, loops[1].feed, loops[1].flow)],
  };
  stepCore(c, dt);

  // Steam side and feedwater (using this step's drum pressures and levels).
  const steamOut = stepSteam(
    s.steam,
    [loops[0].p, loops[1].p],
    {
      mode: num(inputs['PRESS.MODE']),
      setpoint: num(inputs['PRESS.SP']),
      brukMode: num(inputs['BRUK.MODE']),
      brukManual: num(inputs['BRUK.MAN']) / 100,
      bruaMode: num(inputs['BRUA.MODE']),
      turbines: Array.from({ length: TG_COUNT }, (_, k) => ({
        latch: Boolean(inputs[`TG.${k + 1}.LATCH`]),
        sync: Boolean(inputs[`TG.${k + 1}.SYNC`]),
        trip: Boolean(inputs[`TG.${k + 1}.TRIP`]),
        load: num(inputs[`TG.${k + 1}.LOAD`]),
      })),
      loadRate: num(inputs['TG.LOAD.RATE']),
    },
    dt,
    ctx.emit,
  );
  const feed = stepFeed(
    s.feed,
    {
      mfp: Boolean(inputs['MFP.RUN']),
      efwMode: num(inputs['EFW.MODE']),
      loops: [0, 1].map((h) => ({
        mode: num(inputs[`FW.${h + 1}.MODE`]),
        setpoint: num(inputs[`FW.${h + 1}.SP`]),
        manual: num(inputs[`FW.${h + 1}.MAN`]) / 100,
        level: loops[h]!.level,
        steam: steamOut[h]!,
      })),
    },
    dt,
  );

  // Circulation loops: pumps, flow, drum mass and energy.
  for (const h of [0, 1] as const) {
    stepLoop(
      loops[h],
      s.circ.pumps.slice(h * MCP_PER_HALF, (h + 1) * MCP_PER_HALF),
      {
        coreMW: c.out.heat[h],
        quality: c.out.quality[h],
        void: c.out.void[h],
        hIn: c.bc.hIn[h],
        pumps: Array.from({ length: MCP_PER_HALF }, (_, k) => {
          const n = h * MCP_PER_HALF + k + 1;
          return { run: Boolean(inputs[`MCP.${n}.RUN`]), valve: num(inputs[`MCP.${n}.VALVE`]) / 100 };
        }),
        feed: feed[h],
        hFeed: H_FEED,
        steam: steamOut[h],
        cooldown: Boolean(inputs['COOLDOWN.RUN']),
      },
      dt,
    );
  }

  s.time += dt;
  stepAnnunciator(s.ann, ALARMS, activeAlarms(s), Boolean(inputs['ALARM.ACK']), ctx.emit);
  stepGame(GAME, s, inputs, dt, ctx);
}
