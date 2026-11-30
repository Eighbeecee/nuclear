import { describe, expect, it } from 'vitest';
import { decayHeatAfterShutdown, totalDecayHeat } from '../../src/plants/pwr/sim/core/decayHeat';
import {
  boronReactivity,
  dopplerCoefficient,
  dopplerReactivity,
  moderatorCoefficient,
  moderatorReactivity,
} from '../../src/plants/pwr/sim/core/feedback';
import { equilibriumPoisons, stepPoisons, xenonReactivity } from '../../src/plants/pwr/sim/core/poisons';
import { DECAY_HEAT_FRACTION, MTC_BASE, T_REF_MOD, XENON_EQ100_PCM } from '../../src/plants/pwr/sim/params';

describe('temperature and boron feedback', () => {
  it('has realistic coefficients', () => {
    expect(dopplerCoefficient(650)).toBeLessThan(-2);
    expect(dopplerCoefficient(650)).toBeGreaterThan(-3.5);
    expect(moderatorCoefficient(T_REF_MOD, 0)).toBeCloseTo(MTC_BASE, 10);
    // Negative across normal operating boron at power, less negative at high boron.
    expect(moderatorCoefficient(307, 1100)).toBeLessThan(-20);
    expect(moderatorCoefficient(291.7, 1500)).toBeGreaterThan(moderatorCoefficient(291.7, 800));
    // Weaker when cold.
    expect(Math.abs(moderatorCoefficient(60, 1000))).toBeLessThan(Math.abs(moderatorCoefficient(291.7, 1000)));
    expect(boronReactivity(10)).toBeCloseTo(-100, 10);
  });

  it('reactivity functions are the integrals of their coefficients', () => {
    const h = 0.01;
    for (const T of [60, 150, 291.7, 310]) {
      for (const B of [0, 1000, 2000]) {
        const d = (moderatorReactivity(T + h, B) - moderatorReactivity(T - h, B)) / (2 * h);
        expect(d).toBeCloseTo(moderatorCoefficient(T, B), 6);
      }
    }
    for (const T of [300, 650, 1200]) {
      const d = (dopplerReactivity(T + h) - dopplerReactivity(T - h)) / (2 * h);
      expect(d).toBeCloseTo(dopplerCoefficient(T), 6);
    }
  });
});

describe('decay heat', () => {
  const wayWigner = (t: number) => 0.0622 * ((t + 1) ** -0.2 - (t + 1 + 3.15e7) ** -0.2);
  it.each([0, 10, 100, 1000, 3600, 86400, 7 * 86400])('matches Way–Wigner at t = %i s', (t) => {
    const d = totalDecayHeat(decayHeatAfterShutdown(1, t));
    expect(d / wayWigner(t)).toBeGreaterThan(0.96);
    expect(d / wayWigner(t)).toBeLessThan(1.04);
  });
  it('is about 6 % of fission power in equilibrium', () => {
    expect(DECAY_HEAT_FRACTION).toBeGreaterThan(0.055);
    expect(DECAY_HEAT_FRACTION).toBeLessThan(0.07);
  });
});

describe('xenon', () => {
  it('equilibrium at 100 % is the configured worth; 50 % is about 80 %', () => {
    expect(xenonReactivity(equilibriumPoisons(1))).toBeCloseTo(-XENON_EQ100_PCM, 6);
    const ratio = xenonReactivity(equilibriumPoisons(0.5)) / xenonReactivity(equilibriumPoisons(1));
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(0.9);
  });

  it('peaks 8–12 h after a trip from full power, then decays away', () => {
    const p = equilibriumPoisons(1);
    let peak = { t: 0, rho: xenonReactivity(p) };
    for (let t = 60; t <= 72 * 3600; t += 60) {
      stepPoisons(p, 0, 60);
      const rho = xenonReactivity(p);
      if (rho < peak.rho) peak = { t, rho };
    }
    expect(peak.t / 3600).toBeGreaterThan(8);
    expect(peak.t / 3600).toBeLessThan(12);
    expect(peak.rho / -XENON_EQ100_PCM).toBeGreaterThan(1.3);
    expect(xenonReactivity(p)).toBeGreaterThan(-200); // mostly gone after 3 days
  });

  it('step size does not change the answer much (exact exponential updates)', () => {
    const a = equilibriumPoisons(1);
    const b = equilibriumPoisons(1);
    for (let t = 0; t < 10 * 3600; t += 0.05 * 200) stepPoisons(a, 0.3, 0.05 * 200);
    for (let t = 0; t < 10 * 3600; t += 600) stepPoisons(b, 0.3, 600);
    expect(xenonReactivity(b) / xenonReactivity(a)).toBeCloseTo(1, 2);
  });
});
