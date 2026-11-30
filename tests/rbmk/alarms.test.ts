import { describe, expect, it } from 'vitest';
import { ALM_ALERT, ALM_EXPECTED } from '../../src/control/annunciator';
import { SimEngine } from '../../src/engine/engine';
import type { InitialCondition } from '../../src/engine/types';
import { EFW_ON } from '../../src/plants/rbmk/sim/feed';
import { createUnit2Model } from '../../src/plants/rbmk/sim';

function plant(ic: InitialCondition = 'power-100') {
  const e = new SimEngine(createUnit2Model(), ic);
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

function az5On(fault: string) {
  const p = plant();
  p.e.command('fault.set', { id: fault, active: true });
  p.run(300, () => Boolean(p.tags()['AZ5.ACTIVE']));
  expect(p.tags()['AZ5.ACTIVE']).toBe(true);
  p.run(30);
  return p;
}

describe('Unit 2 first-out: the true first cause of AZ-5', () => {
  it.each([
    ['LOOP', 'OFFSITE'],
    ['MFP_LOSS', 'FEED_LOSS'],
    ['SPURIOUS_AZ5', 'AZ5'],
  ])('%s → %s', (fault, first) => {
    expect(az5On(fault).json('ALARM.FIRSTOUT').az5).toBe(first);
  });

  it('files the turbine trips and the AZ-5 itself under the lost offsite power', () => {
    const csq = az5On('LOOP').json('ALARM.CSQ');
    expect(csq.AZ5).toBe('OFFSITE');
    expect(csq.TG1_TRIP).toBe('OFFSITE');
  });
});

describe('Unit 2 expected alarms', () => {
  it('a pump that trips alarms; a pump switched off by the operator does not', () => {
    const p = plant();
    p.e.command('fault.set', { id: 'MCP1_TRIP', active: true });
    p.run(1);
    expect(p.window('MCP_TRIP')).toBe(ALM_ALERT);
    const q = plant();
    q.e.setInput('MCP.2.RUN', false);
    q.run(2);
    expect(q.window('MCP_TRIP')).toBe(0);
  });

  it('emergency feed run by hand is expected; an automatic start is not', () => {
    const p = plant('hot-standby');
    p.e.setInput('EFW.MODE', EFW_ON);
    p.run(5);
    expect([ALM_EXPECTED, 0]).toContain(p.window('EFW_RUN'));
    const q = plant();
    q.e.command('fault.set', { id: 'MFP_LOSS', active: true });
    q.run(1);
    expect(q.window('EFW_RUN')).toBe(ALM_ALERT);
  });

  it('a blocked protection trip is never explained away', () => {
    const p = plant();
    p.e.setInput('BLOCK.TG', true);
    p.run(2);
    expect(p.window('TRIP_BLOCKED')).toBe(ALM_ALERT);
  });

  it('a steady plant raises no alarms', () => {
    const p = plant();
    p.run(60);
    expect(Number(p.tags()['ALARM.RATE'])).toBe(0);
  });
});
