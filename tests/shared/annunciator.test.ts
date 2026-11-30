import { describe, expect, it } from 'vitest';
import {
  ALM_ACKED,
  ALM_ALERT,
  ALM_CLEARED,
  ALM_EXPECTED,
  ALM_NORMAL,
  ALM_SHELVED,
  alarmRate,
  ensureAnnunciator,
  initAnnunciator,
  readAnnunciator,
  shelveAlarm,
  stepAnnunciator,
  unshelveAlarm,
  type AlarmConfig,
  type AnnunciatorState,
} from '../../src/control/annunciator';
import type { TagValues } from '../../src/engine/types';

const CFG: AlarmConfig = {
  defs: [
    { id: 'TRIP', label: 'Reactor trip', group: 'R', priority: 1 },
    { id: 'P_LOW', label: 'Pressure low', group: 'P', priority: 2 },
    { id: 'FLUX_HIGH', label: 'Flux high', group: 'R', priority: 1 },
    { id: 'TURB', label: 'Turbine trip', group: 'S', priority: 2 },
    { id: 'GEN', label: 'Generator off line', group: 'S', priority: 3 },
    { id: 'PUMP', label: 'Pump stopped', group: 'P', priority: 2 },
  ],
  firstOut: [{ id: 'rx', label: 'Reactor trip', trigger: 'TRIP', members: ['FLUX_HIGH', 'P_LOW'] }],
  consequences: { TRIP: ['TURB', 'GEN', 'P_LOW'] },
};

/** Drive the annunciator through a list of (time, present alarms, ack) steps. */
function run(steps: [number, string[], boolean?][], expected: Record<string, boolean> = {}, s: AnnunciatorState = initAnnunciator(CFG.defs, {})) {
  for (const [t, on, ack] of steps) {
    stepAnnunciator(s, CFG, Object.fromEntries(on.map((id) => [id, true])), Boolean(ack), () => undefined, { t, expected });
  }
  return ensureAnnunciator(s);
}

describe('annunciator states', () => {
  it('alerts, acknowledges, rings back and resets as before', () => {
    const s = run([[1, ['PUMP']]]);
    expect(s.windows.PUMP).toBe(ALM_ALERT);
    run([[2, ['PUMP'], true]], {}, s);
    expect(s.windows.PUMP).toBe(ALM_ACKED);
    run([[3, ['P_LOW']], [4, []]], {}, s);
    expect(s.windows.P_LOW).toBe(ALM_CLEARED);
    expect(s.windows.PUMP).toBe(ALM_NORMAL);
    run([[5, [], false], [6, [], true]], {}, s);
    expect(s.windows.P_LOW).toBe(ALM_NORMAL);
    expect(s.events.map((e) => `${e.id}:${e.kind}`)).toEqual(['PUMP:in', 'PUMP:ack', 'PUMP:out', 'P_LOW:in', 'P_LOW:out']);
  });
});

describe('first out', () => {
  it('marks the member that came in first before the trigger', () => {
    const s = run([
      [10, ['P_LOW']],
      [12, ['P_LOW', 'FLUX_HIGH']],
      [13, ['P_LOW', 'FLUX_HIGH', 'TRIP']],
    ]);
    expect(s.firstOut.rx).toBe('P_LOW');
  });

  it('ignores members that came in long before, and falls back to the trigger', () => {
    const s = run([
      [0, ['P_LOW']],
      // More than 30 minutes later: too long ago to have set the trip off.
      [2000, ['P_LOW', 'TRIP']],
    ]);
    expect(s.firstOut.rx).toBe('TRIP');
  });

  it('prefers the member listed first when they come in together, and clears with the trigger', () => {
    const s = run([[5, ['FLUX_HIGH', 'P_LOW', 'TRIP']]]);
    expect(s.firstOut.rx).toBe('FLUX_HIGH');
    run([[6, [], true], [7, []]], {}, s);
    expect(s.firstOut.rx).toBeUndefined();
  });
});

describe('consequential alarms', () => {
  it('files arrivals after the cause under it, and not those that came first', () => {
    const s = run([
      [1, ['P_LOW']],
      [2, ['P_LOW', 'TRIP']],
      [3, ['P_LOW', 'TRIP', 'TURB', 'GEN']],
    ]);
    expect(s.csq).toEqual({ TURB: 'TRIP', GEN: 'TRIP' });
    const out: TagValues = {};
    readAnnunciator(s, CFG.defs, { P_LOW: true, TRIP: true, TURB: true, GEN: true }, out, 3);
    expect(JSON.parse(String(out['ALARM.CSQ']))).toEqual({ TURB: 'TRIP', GEN: 'TRIP' });
  });
});

describe('expected alarms', () => {
  it('stay quiet while the mode explains them and alert the moment it does not', () => {
    const s = run([[1, ['PUMP']]], { PUMP: true });
    expect(s.windows.PUMP).toBe(ALM_EXPECTED);
    expect(s.events).toEqual([]);
    run([[2, ['PUMP']]], { PUMP: false }, s);
    expect(s.windows.PUMP).toBe(ALM_ALERT);
    run([[3, []]], {}, s);
    expect(s.windows.PUMP).toBe(ALM_CLEARED);
  });
});

describe('shelving', () => {
  it('silences a window for a time, then alerts if it is still present', () => {
    const s = run([[1, ['PUMP']]]);
    shelveAlarm(s, 'PUMP', 1, 300);
    run([[2, ['PUMP']], [200, ['PUMP']]], {}, s);
    expect(s.windows.PUMP).toBe(ALM_SHELVED);
    run([[302, ['PUMP']]], {}, s);
    expect(s.windows.PUMP).toBe(ALM_ALERT);
    expect(s.events.map((e) => e.kind)).toEqual(['in', 'shelve', 'unshelve', 'in']);
  });

  it('can be lifted early, and a cleared condition returns to normal', () => {
    const s = run([[1, ['PUMP']]]);
    shelveAlarm(s, 'PUMP', 1, 3600);
    unshelveAlarm(s, 'PUMP', 10);
    run([[10, []]], {}, s);
    expect(s.windows.PUMP).toBe(ALM_NORMAL);
    expect(() => shelveAlarm(s, 'NOPE', 1, 60)).toThrow(/Unknown alarm/);
  });
});

describe('flood statistics', () => {
  it('counts arrivals in ten seconds and the hourly rate', () => {
    const defs = Array.from({ length: 14 }, (_, i) => ({ id: `A${i}`, label: `A${i}`, group: 'X' }));
    const s = initAnnunciator(defs, {});
    const on: Record<string, boolean> = {};
    for (let i = 0; i < 14; i++) {
      on[`A${i}`] = true;
      stepAnnunciator(s, defs, { ...on }, false, () => undefined, { t: 100 + i * 0.5 });
    }
    const out: TagValues = {};
    readAnnunciator(s, defs, on, out, 107);
    expect(out['ALARM.FLOOD']).toBe(true);
    expect(out['ALARM.FLOOD.PEAK']).toBe(14);
    expect(out['ALARM.ALERT.P2']).toBe(14);
    stepAnnunciator(s, defs, on, false, () => undefined, { t: 200 });
    readAnnunciator(s, defs, on, out, 200);
    expect(out['ALARM.FLOOD']).toBe(false);
    expect(alarmRate(s, 600)).toBeCloseTo(14, 5);
  });

  it('loads a state saved before alarm-flood handling', () => {
    const old: AnnunciatorState = { windows: { PUMP: ALM_ACKED }, prevAck: false };
    run([[5, []]], {}, old);
    expect(old.windows.PUMP).toBe(ALM_NORMAL);
    expect(old.events?.map((e) => e.kind)).toEqual(['out']);
  });
});
