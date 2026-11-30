import { describe, expect, it } from 'vitest';
import {
  bankReactivity,
  controlPositionsFromCounter,
  integralWorthFraction,
  makeRods,
  overlapCounter,
  stepRods,
  totalRodReactivity,
} from '../../src/plants/pwr/sim/core/rods';
import { BANKS, CONTROL_BANK_IDX, OVERLAP_COUNTER_MAX, ROD_DROP_TIME, ROD_STEPS } from '../../src/plants/pwr/sim/params';

const SEQ = 0;
const dt = 0.05;

describe('rod worth', () => {
  it('has an S-shaped integral worth curve', () => {
    expect(integralWorthFraction(0)).toBe(0);
    expect(integralWorthFraction(1)).toBeCloseTo(1, 12);
    expect(integralWorthFraction(0.5)).toBeCloseTo(0.5, 12);
    let prev = 0;
    for (let x = 0.01; x <= 1; x += 0.01) {
      const v = integralWorthFraction(x);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    // Most worth is in the middle of the core.
    expect(integralWorthFraction(0.25)).toBeLessThan(0.1);
  });

  it('totals the bank worths with all rods in, and zero with all out', () => {
    const total = BANKS.reduce((a, b) => a + b.worthPcm, 0);
    expect(totalRodReactivity(makeRods(false, 0))).toBeCloseTo(-total, 6);
    expect(totalRodReactivity(makeRods(true, OVERLAP_COUNTER_MAX))).toBeCloseTo(0, 6);
    expect(bankReactivity(0, ROD_STEPS / 2)).toBeCloseTo(-BANKS[0]!.worthPcm / 2, 6);
  });
});

describe('rod motion', () => {
  it('withdraws control banks in sequence with overlap', () => {
    const rods = makeRods(true, 0);
    const speed = 72;
    let t = 0;
    while (overlapCounter(rods) < OVERLAP_COUNTER_MAX && t < 1000) {
      stepRods(rods, { select: SEQ, direction: 1, speed }, false, dt);
      t += dt;
      const expected = controlPositionsFromCounter(overlapCounter(rods));
      CONTROL_BANK_IDX.forEach((bank, k) => expect(rods.pos[bank]).toBeCloseTo(expected[k]!, 6));
    }
    // 612 steps at 72 steps/min ≈ 8.5 minutes
    expect(t / 60).toBeCloseTo(OVERLAP_COUNTER_MAX / speed, 1);
  });

  it('inserts control banks in reverse sequence', () => {
    const rods = makeRods(true, OVERLAP_COUNTER_MAX);
    for (let i = 0; i < 20 * 60 * 10; i++) {
      stepRods(rods, { select: SEQ, direction: -1, speed: 72 }, false, dt);
      const expected = controlPositionsFromCounter(overlapCounter(rods));
      CONTROL_BANK_IDX.forEach((bank, k) => expect(rods.pos[bank]).toBeCloseTo(expected[k]!, 6));
    }
    expect(overlapCounter(rods)).toBe(0);
    expect(rods.pos[0]).toBe(ROD_STEPS); // shutdown banks untouched
  });

  it('moves both shutdown banks together, and nothing else', () => {
    const rods = makeRods(false, 0);
    for (let i = 0; i < 20 * 60; i++) stepRods(rods, { select: 1, direction: 1, speed: 60 }, false, dt);
    expect(rods.pos[0]).toBeCloseTo(60, 6);
    expect(rods.pos[1]).toBeCloseTo(60, 6);
    expect(rods.pos.slice(2).every((p) => p === 0)).toBe(true);
  });

  it('drops every rod to the bottom within the drop time on a trip', () => {
    const rods = makeRods(true, OVERLAP_COUNTER_MAX);
    let t = 0;
    while (rods.pos.some((p) => p > 0)) {
      stepRods(rods, { select: SEQ, direction: 1, speed: 72 }, true, dt);
      t += dt;
    }
    expect(t).toBeLessThanOrEqual(ROD_DROP_TIME + dt + 1e-9);
    expect(t).toBeGreaterThan(ROD_DROP_TIME - 0.2);
  });
});
