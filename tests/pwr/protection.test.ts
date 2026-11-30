import { describe, expect, it } from 'vitest';
import {
  ALM_ACKED,
  ALM_ALERT,
  ALM_CLEARED,
  ALM_NORMAL,
  initAnnunciator,
  stepAnnunciator,
  unacknowledgedCount,
} from '../../src/control/annunciator';
import { autoRodDemand } from '../../src/plants/pwr/control/rodControl';
import {
  activeTrips,
  otdtSetpoint,
  permissives,
  updateLowSetpointBlock,
  type RpsSignals,
} from '../../src/plants/pwr/control/rps';
import { SimEngine } from '../../src/engine/engine';
import type { InitialCondition, SimEvent } from '../../src/engine/types';
import { createUnit1Model } from '../../src/plants/pwr/sim/unit1';

const normal: RpsSignals = {
  manual: false,
  srCps: 1e6,
  irAmps: 1e-3,
  prPct: 100,
  pzrPressure: 15.51,
  pzrLevel: 55,
  coreFlowPct: 100,
  loopFlowPct: [100, 100],
  sgLevels: [50, 50],
  turbineTripped: false,
  lowSetpointsBlocked: true,
  tavg: 307,
  loopDtPct: 100,
  siActive: false,
};
const tripsFor = (over: Partial<RpsSignals>) => {
  const sig = { ...normal, ...over };
  return activeTrips(sig, permissives(sig));
};

describe('reactor protection logic', () => {
  it('a normal full-power plant has no trip signals', () => {
    expect(tripsFor({})).toEqual([]);
    expect(otdtSetpoint(307, 15.51)).toBeGreaterThan(110);
  });

  it('source range trips only below P-6; low-setpoint trips only while unblocked', () => {
    expect(tripsFor({ prPct: 0, irAmps: 1e-11, srCps: 2e5 })).toContain('SR_HIGH');
    expect(tripsFor({ prPct: 0, irAmps: 1e-9, srCps: 2e5 })).not.toContain('SR_HIGH');
    expect(tripsFor({ prPct: 30, irAmps: 3e-4, lowSetpointsBlocked: false })).toEqual(['PR_LOW', 'IR_HIGH']);
    expect(tripsFor({ prPct: 30, irAmps: 3e-4 })).toEqual([]);
  });

  it('the low-setpoint block latches on line above P-10 and clears below it', () => {
    const p = (pr: number) => permissives({ irAmps: 1e-4, prPct: pr, pzrPressure: 15.5 });
    let b = updateLowSetpointBlock(false, p(15), false);
    expect(b).toBe(false);
    b = updateLowSetpointBlock(b, p(15), true);
    expect(b).toBe(true);
    b = updateLowSetpointBlock(b, p(60), false); // generator trips off: still blocked
    expect(b).toBe(true);
    expect(updateLowSetpointBlock(b, p(5), false)).toBe(false);
  });

  it('at-power trips respect their permissives', () => {
    expect(tripsFor({ prPct: 5, pzrPressure: 13 })).not.toContain('PZR_P_LOW');
    expect(tripsFor({ pzrPressure: 13 })).toContain('PZR_P_LOW');
    expect(tripsFor({ prPct: 30, turbineTripped: true })).not.toContain('TURBINE');
    expect(tripsFor({ turbineTripped: true })).toContain('TURBINE');
    // One loop low: only above P-8.
    expect(tripsFor({ prPct: 30, loopFlowPct: [50, 110], coreFlowPct: 90 })).not.toContain('FLOW_LOW');
    expect(tripsFor({ prPct: 40, loopFlowPct: [50, 110], coreFlowPct: 90 })).toContain('FLOW_LOW');
  });

  it('ΔT trips protect against overheating and overpower', () => {
    expect(tripsFor({ pzrPressure: 14.6, tavg: 310, loopDtPct: 105 })).toContain('OTDT');
    expect(tripsFor({ loopDtPct: 112 })).toContain('OPDT');
    expect(tripsFor({ sgLevels: [50, 10] })).toContain('SG_LOW_LOW');
  });
});

describe('annunciator', () => {
  const defs = [{ id: 'A', label: 'A', group: 'g' }];
  it('alerts, acknowledges, rings back and clears', () => {
    const s = initAnnunciator(defs, { A: false });
    const ev: SimEvent[] = [];
    const step = (on: boolean, ack = false) => {
      stepAnnunciator(s, defs, { A: on }, ack, (e) => ev.push(e));
      return s.windows.A;
    };
    expect(step(true)).toBe(ALM_ALERT);
    expect(unacknowledgedCount(s)).toBe(1);
    expect(step(true, true)).toBe(ALM_ACKED);
    step(true, false);
    expect(step(false)).toBe(ALM_NORMAL); // acked alarm clears quietly
    expect(step(true)).toBe(ALM_ALERT);
    expect(step(false)).toBe(ALM_CLEARED); // ringback
    expect(step(false, true)).toBe(ALM_NORMAL);
  });
});

describe('automatic rod control', () => {
  it('has a deadband with hysteresis and speeds up with the error', () => {
    const s = { moving: false, auto: true };
    expect(autoRodDemand(s, 307.5, 307, 1).direction).toBe(0);
    expect(autoRodDemand(s, 308, 307, 1)).toEqual({ direction: -1, speed: expect.any(Number) });
    expect(autoRodDemand(s, 307.7, 307, 1).direction).toBe(-1); // still moving inside the start band
    expect(autoRodDemand(s, 307.4, 307, 1).direction).toBe(0); // stops below the stop band
    const fast = autoRodDemand(s, 312, 307, 1);
    expect(fast.speed).toBe(72);
    expect(autoRodDemand(s, 302, 307, 1).direction).toBe(1);
    expect(autoRodDemand(s, 302, 307, 0.1).direction).toBe(0); // C-5 blocks auto withdrawal
  });
});

function plant(ic: InitialCondition) {
  const e = new SimEngine(createUnit1Model(), ic);
  const events: SimEvent[] = [];
  const messages = () => events.flatMap((ev) => (ev.kind === 'message' ? [ev.text] : []));
  const run = (seconds: number, until?: () => boolean) => {
    for (let i = 0; i < seconds * 20; i++) {
      events.push(...e.stepOnce());
      if (until?.()) return true;
    }
    return false;
  };
  const tag = (id: string) => e.readTags()[id] as number;
  const val = (id: string) => e.readTags()[id];
  const press = (id: string) => {
    e.setInput(id, true);
    run(0.1);
    e.setInput(id, false);
  };
  return { e, run, tag, val, press, messages };
}

describe('plant control and protection', () => {
  it('automatic rods follow a load reduction and hold Tavg on Tref', () => {
    const p = plant('power-100');
    p.e.setInput('TURB.LOAD.SP', 600);
    p.run(2400);
    expect(Math.abs(p.tag('ROD.TAVG_ERROR'))).toBeLessThan(1);
    expect(p.tag('NI.PR.PCT')).toBeLessThan(75);
    expect(p.tag('ROD.OVERLAP.COUNTER')).toBeLessThan(560);
    expect(p.val('RPS.TRIPPED')).toBe(false);
  });

  it('after a trip: feedwater isolates on low Tavg, AFW starts, and the trip resets once clear', () => {
    const p = plant('power-100');
    p.press('RPS.MANUAL_TRIP');
    p.run(120);
    expect(p.val('FW.ISOLATED')).toBe(true);
    expect(p.val('AFW.RUNNING')).toBe(true);
    expect(p.messages()).toContain('Main feedwater isolated: reactor trip with low Tavg');
    p.run(1200);
    p.press('RPS.RESET');
    expect(p.val('RPS.TRIPPED')).toBe(false);
    expect(p.val('FW.ISOLATED')).toBe(false);
  });

  it('manual SI at hot standby: trip, SI flow, feedwater isolation; SI reset stops the pumps', () => {
    const p = plant('hot-standby');
    p.press('ESF.SI.MANUAL');
    p.run(60);
    expect(p.val('ESF.SI.ACTIVE')).toBe(true);
    expect(p.val('RPS.TRIP_CAUSE')).toBe('Safety injection');
    expect(p.tag('ESF.SI.FLOW')).toBeGreaterThan(5);
    expect(p.val('FW.ISOLATED')).toBe(true);
    expect(p.tag('PZR.LEVEL')).toBeGreaterThan(26); // SI is filling the pressurizer
    p.press('ESF.SI.RESET');
    p.run(1);
    expect(p.val('ESF.SI.ACTIVE')).toBe(false);
    expect(p.tag('ESF.SI.FLOW')).toBe(0);
  });

  it('depressurising through a stuck-open PORV actuates SI on low pressure; borated water is injected', () => {
    const p = plant('hot-standby');
    const b0 = p.tag('RCS.BORON.PPM');
    p.e.setInput('PZR.PORV', 2);
    expect(p.run(3600, () => p.val('ESF.SI.ACTIVE') === true)).toBe(true);
    expect(p.messages()).toContain('SAFETY INJECTION: Pressurizer pressure low');
    p.run(600);
    expect(p.tag('RCS.BORON.PPM')).toBeGreaterThan(b0);
  });

  it('SI is blocked at cold shutdown, and actuates if the block is removed', () => {
    const p = plant('cold-shutdown');
    p.run(5);
    expect(p.val('ESF.SI.ACTIVE')).toBe(false);
    expect(p.val('ESF.SI.BLOCKED')).toBe(true);
    p.e.setInput('ESF.SI.BLOCK', false);
    p.run(1);
    expect(p.val('ESF.SI.ACTIVE')).toBe(true);
  });

  it('RHR cools down at a limited rate toward cold shutdown', () => {
    const p = plant('cold-shutdown');
    p.e.setInput('RHR.RUN', false);
    p.run(3600);
    const hot = p.tag('RCS.TAVG');
    p.e.setInput('RHR.RUN', true);
    p.run(1800);
    const cooled = hot - p.tag('RCS.TAVG');
    expect(cooled).toBeGreaterThan(5);
    expect(cooled).toBeLessThan(16); // ≈ 25 K/h limit
  });

  it('alarms come in unacknowledged after a trip and ACK clears the flashing', () => {
    const p = plant('power-100');
    expect(p.tag('ALARM.UNACKED')).toBe(0);
    p.press('RPS.MANUAL_TRIP');
    p.run(5);
    expect(p.tag('ALARM.UNACKED')).toBeGreaterThan(2);
    expect(p.tag('ALM.RX_TRIP')).toBe(ALM_ALERT);
    p.press('ALARM.ACK');
    expect(p.tag('ALM.RX_TRIP')).toBe(ALM_ACKED);
  });
});
