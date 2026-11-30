import { describe, expect, it } from 'vitest';
import { ALM_ALERT, ALM_EXPECTED, ALM_SHELVED } from '../../src/control/annunciator';
import { SimEngine } from '../../src/engine/engine';
import type { InitialCondition } from '../../src/engine/types';
import { AFW_RUN } from '../../src/plants/pwr/control/secondaryControl';
import { createUnit1Model } from '../../src/plants/pwr/sim/unit1';

function plant(ic: InitialCondition = 'power-100') {
  const e = new SimEngine(createUnit1Model(), ic);
  const tags = () => e.readTags();
  const json = (id: string) => JSON.parse(String(tags()[id] || '{}')) as Record<string, string>;
  const run = (seconds: number, until?: () => boolean) => {
    for (let i = 0; i < seconds * 20; i++) {
      e.stepOnce();
      if (until?.()) return;
    }
  };
  return { e, tags, json, run, window: (id: string) => Number(tags()[`ALM.${id}`]) };
}

/** Inject a fault at full power and run until a minute after the reactor trips. */
function tripOn(fault: string) {
  const p = plant();
  p.e.command('fault.set', { id: fault, active: true });
  p.run(600, () => Boolean(p.tags()['RPS.TRIPPED']));
  expect(p.tags()['RPS.TRIPPED']).toBe(true);
  p.run(60);
  return p;
}

describe('Unit 1 first-out: the true first cause of each trip', () => {
  it.each([
    ['MFW_LOSS', 'MFW_OFF'],
    ['LOOP', 'OFFSITE'],
    ['TURBINE_TRIP', 'TURB_TRIP'],
    ['RCP1_TRIP', 'RCP_OFF'],
    // A slow leak: the sump alarm minutes before the trip.
    ['SBLOCA', 'SUMP'],
  ])('%s → %s', (fault, first) => {
    expect(tripOn(fault).json('ALARM.FIRSTOUT').reactor).toBe(first);
  });

  it('a turbine that trips after the reactor shows the reactor trip as its first out', () => {
    expect(tripOn('MFW_LOSS').json('ALARM.FIRSTOUT').turbine).toBe('RX_TRIP');
    expect(tripOn('TURBINE_TRIP').json('ALARM.FIRSTOUT').turbine).toBe('TURB_TRIP');
  });
});

describe('Unit 1 consequential alarms', () => {
  it('files what a reactor trip brings under it, and the cause under nothing', () => {
    const p = tripOn('RCP1_TRIP');
    const csq = p.json('ALARM.CSQ');
    expect(csq.TURB_TRIP).toBe('RX_TRIP');
    expect(csq.RCP_OFF).toBeUndefined();
    expect(Object.keys(csq).length).toBeGreaterThanOrEqual(4);
  });

  it('files a reactor trip caused by losing offsite power under that loss', () => {
    const csq = tripOn('LOOP').json('ALARM.CSQ');
    expect(csq.RX_TRIP).toBe('OFFSITE');
    expect(csq.RCP_OFF).toBe('OFFSITE');
  });
});

describe('Unit 1 expected alarms', () => {
  it('a coolant pump stopped by the operator is expected; one that trips is not', () => {
    const p = plant('hot-standby');
    p.e.setInput('RCP.2.RUN', false);
    p.run(5);
    expect(p.window('RCP_OFF')).toBe(ALM_EXPECTED);
    const q = plant();
    q.e.command('fault.set', { id: 'RCP1_TRIP', active: true });
    q.run(1);
    expect(q.window('RCP_OFF')).toBe(ALM_ALERT);
    // Losing offsite power stops pumps whose switches are still on: not expected either.
    expect(tripOn('LOOP').json('ALARM.CSQ').RCP_OFF).toBe('OFFSITE');
  });

  it('AFW run by hand is expected; an automatic start is not', () => {
    const p = plant('hot-standby');
    p.e.setInput('AFW.MODE', AFW_RUN);
    p.run(5);
    expect([ALM_EXPECTED, 0]).toContain(p.window('AFW_RUN'));
    const q = plant();
    q.e.command('fault.set', { id: 'MFW_LOSS', active: true });
    q.run(2);
    expect(q.window('AFW_RUN')).toBe(ALM_ALERT);
  });
});

describe('Unit 1 shelving and statistics', () => {
  it('shelves through a command and reports the flood', () => {
    const p = tripOn('LOOP');
    p.e.command('alarm.shelve', { id: 'AFD', minutes: 30 });
    expect(p.window('AFD')).toBe(ALM_SHELVED);
    expect(Object.keys(p.json('ALARM.SHELVED'))).toEqual(['AFD']);
    expect(Number(p.tags()['ALARM.FLOOD.PEAK'])).toBeGreaterThan(10);
    p.e.command('alarm.unshelve', { id: 'AFD' });
    p.run(1);
    expect(p.window('AFD')).not.toBe(ALM_SHELVED);
  });

  it('a steady plant raises no alarms', () => {
    const p = plant();
    p.run(120);
    expect(Number(p.tags()['ALARM.RATE'])).toBe(0);
    expect(p.tags()['ALARM.FLOOD']).toBe(false);
  });
});
