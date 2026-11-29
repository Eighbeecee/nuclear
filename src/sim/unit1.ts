/**
 * Unit 1 plant model.
 *
 * M1: the reactor core with a TEST HARNESS standing in for the reactor coolant
 * system. The operator sets core inlet temperature, flow and a boron target
 * directly. M2 replaces the harness with the RCS, pressurizer and CVCS.
 */
import type { InitialCondition, InputDef, PlantModel, TagDef, TagValues } from '../engine/types';
import {
  computeReactivity,
  decayHeatPower,
  fissionPower,
  fuelCentreline,
  initCore,
  keff,
  stepCore,
  thermalPower,
  type CoreInit,
  type CoreState,
} from './core/core';
import { dopplerCoefficient, moderatorCoefficient } from './core/feedback';
import { intermediateRangeAmps, periodFromSur, powerRangePct, sourceRangeCps } from './core/instruments';
import { equilibriumXenon } from './core/poisons';
import { overlapCounter, ROD_SELECT_CONTROL_SEQ, ROD_SELECT_OPTIONS } from './core/rods';
import { IC_SPECS, inletForTavg } from './initialConditions';
import {
  BANKS,
  CORE_DT_RATED,
  GAMMA_I,
  LAMBDA_I,
  RATED_THERMAL_MW,
  ROD_SPEED_DEFAULT,
  ROD_SPEED_MAX,
  ROD_SPEED_MIN,
  TRIP_HIGH_FLUX_PCT,
  TRIP_HIGH_SUR_DPM,
} from './params';

export interface Unit1State {
  core: CoreState;
  /** RCS boron concentration, ppm. */
  boron: number;
  /** Core inlet temperature, °C (lags the harness setpoint). */
  tin: number;
  /** Core flow, fraction of rated (lags the harness setpoint). */
  flow: number;
  tripCause: string;
  prevResetButton: boolean;
}

const HARNESS_TIN_TAU = 60; // s
const HARNESS_FLOW_TAU = 10; // s
const MIN_FLOW = 0.05; // natural circulation floor

/** Core outlet minus inlet temperature, K. */
function coreDeltaT(s: Unit1State): number {
  return (CORE_DT_RATED * thermalPower(s.core)) / Math.max(s.flow, MIN_FLOW);
}
const coreTavg = (s: Unit1State) => s.tin + coreDeltaT(s) / 2;

// ---------------------------------------------------------------- Inputs
const H = 'Test harness';
const INPUTS: InputDef[] = [
  {
    id: 'ROD.SELECT',
    label: 'Rod bank select',
    group: 'Rods',
    kind: 'select',
    options: ROD_SELECT_OPTIONS,
    default: ROD_SELECT_CONTROL_SEQ,
  },
  {
    id: 'ROD.SPEED',
    label: 'Rod speed',
    group: 'Rods',
    unit: 'steps/min',
    kind: 'analog',
    min: ROD_SPEED_MIN,
    max: ROD_SPEED_MAX,
    step: 1,
    default: ROD_SPEED_DEFAULT,
  },
  { id: 'ROD.OUT', label: 'Rods OUT', group: 'Rods', kind: 'button', default: false },
  { id: 'ROD.IN', label: 'Rods IN', group: 'Rods', kind: 'button', default: false },
  { id: 'RPS.MANUAL_TRIP', label: 'Reactor trip', group: 'Protection', kind: 'button', default: false },
  { id: 'RPS.RESET', label: 'Trip reset', group: 'Protection', kind: 'button', default: false },
  {
    id: 'TEST.BORON.TARGET',
    label: 'Boron target',
    group: H,
    unit: 'ppm',
    kind: 'analog',
    min: 0,
    max: 2500,
    step: 1,
    default: 1000,
  },
  {
    id: 'TEST.BORON.RATE',
    label: 'Boron change rate',
    group: H,
    unit: 'ppm/min',
    kind: 'analog',
    min: 0.5,
    max: 50,
    step: 0.5,
    default: 5,
  },
  {
    id: 'TEST.TIN',
    label: 'Core inlet temperature',
    group: H,
    unit: '°C',
    kind: 'analog',
    min: 20,
    max: 320,
    step: 0.1,
    default: 291.7,
  },
  { id: 'TEST.FLOW', label: 'Core flow', group: H, unit: '%', kind: 'analog', min: 0, max: 100, step: 1, default: 100 },
];

// ---------------------------------------------------------------- Tags
const TAGS: TagDef[] = [
  // Nuclear instruments
  { id: 'NI.SR.CPS', label: 'Source range', group: 'Nuclear instruments', unit: 'cps', precision: 2, min: 0.1, max: 1e6, log: true },
  { id: 'NI.IR.AMPS', label: 'Intermediate range', group: 'Nuclear instruments', unit: 'A', precision: 2, min: 1e-11, max: 1e-3, log: true },
  { id: 'NI.PR.PCT', label: 'Power range', group: 'Nuclear instruments', unit: '%', precision: 2, min: 0, max: 120 },
  { id: 'NI.SUR.DPM', label: 'Startup rate', group: 'Nuclear instruments', unit: 'DPM', precision: 2, min: -1, max: 5 },
  { id: 'NI.PERIOD.S', label: 'Reactor period', group: 'Nuclear instruments', unit: 's', precision: 0 },
  // Core power and heat
  { id: 'CORE.POWER.THERMAL.PCT', label: 'Core thermal power', group: 'Core', unit: '%', precision: 2, min: 0, max: 120 },
  { id: 'CORE.POWER.THERMAL.MW', label: 'Core thermal power', group: 'Core', unit: 'MWt', precision: 1, min: 0, max: 3600 },
  { id: 'CORE.POWER.FISSION.PCT', label: 'Fission power', group: 'Core', unit: '%', precision: 3, min: 0, max: 120 },
  { id: 'CORE.DECAY_HEAT.MW', label: 'Decay heat', group: 'Core', unit: 'MWt', precision: 2, min: 0, max: 200 },
  { id: 'CORE.KEFF', label: 'k-effective', group: 'Core', precision: 5, min: 0.9, max: 1.01 },
  { id: 'CORE.FUEL.TAVG', label: 'Fuel average temperature', group: 'Core', unit: '°C', precision: 1, min: 0, max: 1200 },
  { id: 'CORE.FUEL.TCL', label: 'Fuel centreline (est.)', group: 'Core', unit: '°C', precision: 1, min: 0, max: 2800 },
  { id: 'CORE.CLAD.T', label: 'Clad temperature', group: 'Core', unit: '°C', precision: 1, min: 0, max: 400 },
  { id: 'CORE.TIN', label: 'Core inlet temperature', group: 'Core', unit: '°C', precision: 1, min: 0, max: 350 },
  { id: 'CORE.TOUT', label: 'Core outlet temperature', group: 'Core', unit: '°C', precision: 1, min: 0, max: 350 },
  { id: 'CORE.TAVG', label: 'Core average temperature', group: 'Core', unit: '°C', precision: 2, min: 0, max: 350 },
  { id: 'CORE.FLOW.PCT', label: 'Core flow', group: 'Core', unit: '%', precision: 1, min: 0, max: 110 },
  { id: 'RCS.BORON.PPM', label: 'RCS boron', group: 'Core', unit: 'ppm', precision: 1, min: 0, max: 2500 },
  // Reactivity
  ...(
    [
      ['TOTAL', 'Total reactivity'],
      ['RODS', 'Control rods'],
      ['BORON', 'Soluble boron'],
      ['DOPPLER', 'Doppler (fuel temp.)'],
      ['MOD', 'Moderator temp.'],
      ['XENON', 'Xenon'],
      ['SAMARIUM', 'Samarium'],
    ] as const
  ).map(([k, label]) => ({ id: `RX.RHO.${k}`, label, group: 'Reactivity', unit: 'pcm', precision: 1 })),
  { id: 'RX.MTC', label: 'Moderator temp. coefficient', group: 'Reactivity', unit: 'pcm/K', precision: 2 },
  { id: 'RX.DTC', label: 'Doppler coefficient', group: 'Reactivity', unit: 'pcm/K', precision: 2 },
  { id: 'RX.XENON.REL', label: 'Xenon (rel. to 100 % eq.)', group: 'Reactivity', unit: '%', precision: 1, min: 0, max: 200 },
  { id: 'RX.IODINE.REL', label: 'Iodine (rel. to 100 % eq.)', group: 'Reactivity', unit: '%', precision: 1, min: 0, max: 120 },
  // Rods
  ...BANKS.map((b) => ({ id: `ROD.${b.id}.POS`, label: `${b.label} position`, group: 'Rods', unit: 'steps', precision: 0, min: 0, max: 228 })),
  { id: 'ROD.OVERLAP.COUNTER', label: 'Control bank overlap counter', group: 'Rods', precision: 0, min: 0, max: 612 },
  // Protection
  { id: 'RPS.TRIPPED', label: 'Reactor tripped', group: 'Protection' },
  { id: 'RPS.TRIP_CAUSE', label: 'Trip cause', group: 'Protection' },
];

// ---------------------------------------------------------------- Model

const XE_EQ_100 = equilibriumXenon(1);
const I_EQ_100 = GAMMA_I / LAMBDA_I;

const initCache = new Map<InitialCondition, CoreInit>();
function coreInitFor(ic: InitialCondition): CoreInit {
  let ci = initCache.get(ic);
  if (!ci) {
    ci = initCore(IC_SPECS[ic].core);
    initCache.set(ic, ci);
  }
  return ci;
}

function tripConditions(s: Unit1State, manual: boolean): string | undefined {
  if (manual) return 'Manual trip';
  if (powerRangePct(s.core.kinetics.n) > TRIP_HIGH_FLUX_PCT) return 'High neutron flux';
  if (s.core.nis.sur > TRIP_HIGH_SUR_DPM) return 'High startup rate';
  return undefined;
}

export function createUnit1Model(): PlantModel<Unit1State> {
  return {
    id: 'unit1-pwr',
    name: 'Unit 1 PWR (M1: core + test harness)',
    dt: 0.05,
    tags: TAGS,
    inputs: INPUTS,

    init(ic) {
      const ci = coreInitFor(ic);
      const spec = IC_SPECS[ic].core;
      const core = structuredClone(ci.core);
      return {
        core,
        boron: ci.boronPpm,
        tin: inletForTavg(spec.modTemp, thermalPower(core), spec.flowFrac),
        flow: spec.flowFrac,
        tripCause: '',
        prevResetButton: false,
      };
    },

    initInputs(ic) {
      const s = this.init(ic);
      return {
        'TEST.BORON.TARGET': s.boron,
        'TEST.TIN': s.tin,
        'TEST.FLOW': s.flow * 100,
      };
    },

    step(s, inputs, dt, ctx) {
      // --- Test harness: boundary conditions the RCS will provide from M2 on.
      const target = Number(inputs['TEST.BORON.TARGET']);
      const maxChange = (Number(inputs['TEST.BORON.RATE']) / 60) * dt;
      s.boron += Math.max(-maxChange, Math.min(maxChange, target - s.boron));
      s.tin += (Number(inputs['TEST.TIN']) - s.tin) * (1 - Math.exp(-dt / HARNESS_TIN_TAU));
      s.flow += (Number(inputs['TEST.FLOW']) / 100 - s.flow) * (1 - Math.exp(-dt / HARNESS_FLOW_TAU));

      // --- Core
      const out = Boolean(inputs['ROD.OUT']);
      const ins = Boolean(inputs['ROD.IN']);
      stepCore(
        s.core,
        {
          select: Number(inputs['ROD.SELECT']),
          direction: out === ins ? 0 : out ? 1 : -1,
          speed: Number(inputs['ROD.SPEED']),
        },
        { boronPpm: s.boron, modTemp: coreTavg(s), flowFrac: Math.max(s.flow, MIN_FLOW) },
        dt,
      );

      // --- Interim protection (the full RPS arrives in M4)
      const cause = tripConditions(s, Boolean(inputs['RPS.MANUAL_TRIP']));
      if (cause && !s.core.tripped) {
        s.core.tripped = true;
        s.tripCause = cause;
        ctx.emit({ kind: 'message', text: `REACTOR TRIP: ${cause}` });
        ctx.emit({ kind: 'slowdown', reason: `Reactor trip (${cause})` });
      }
      const reset = Boolean(inputs['RPS.RESET']);
      if (reset && !s.prevResetButton && s.core.tripped) {
        if (cause) {
          ctx.emit({ kind: 'message', text: `Trip reset refused: ${cause} still present` });
        } else {
          s.core.tripped = false;
          s.tripCause = '';
          ctx.emit({ kind: 'message', text: 'Reactor trip reset' });
        }
      }
      s.prevResetButton = reset;
    },

    read(s, out: TagValues) {
      const c = s.core;
      const n = c.kinetics.n;
      const pth = thermalPower(c);
      const dT = coreDeltaT(s);
      const tavg = s.tin + dT / 2;
      out['NI.SR.CPS'] = sourceRangeCps(n);
      out['NI.IR.AMPS'] = intermediateRangeAmps(n);
      out['NI.PR.PCT'] = powerRangePct(n);
      out['NI.SUR.DPM'] = c.nis.sur;
      const period = periodFromSur(c.nis.sur);
      out['NI.PERIOD.S'] = Math.abs(period) > 9999 ? Infinity : period;
      out['CORE.POWER.THERMAL.PCT'] = pth * 100;
      out['CORE.POWER.THERMAL.MW'] = pth * RATED_THERMAL_MW;
      out['CORE.POWER.FISSION.PCT'] = fissionPower(c) * 100;
      out['CORE.DECAY_HEAT.MW'] = decayHeatPower(c) * RATED_THERMAL_MW;
      out['CORE.KEFF'] = keff(c.rho.total);
      out['CORE.FUEL.TAVG'] = c.fuel.fuel;
      out['CORE.FUEL.TCL'] = fuelCentreline(c);
      out['CORE.CLAD.T'] = c.fuel.clad;
      out['CORE.TIN'] = s.tin;
      out['CORE.TOUT'] = s.tin + dT;
      out['CORE.TAVG'] = tavg;
      out['CORE.FLOW.PCT'] = s.flow * 100;
      out['RCS.BORON.PPM'] = s.boron;
      const r = c.rho;
      out['RX.RHO.TOTAL'] = r.total;
      out['RX.RHO.RODS'] = r.rods;
      out['RX.RHO.BORON'] = r.boron;
      out['RX.RHO.DOPPLER'] = r.doppler;
      out['RX.RHO.MOD'] = r.moderator;
      out['RX.RHO.XENON'] = r.xenon;
      out['RX.RHO.SAMARIUM'] = r.samarium;
      out['RX.MTC'] = moderatorCoefficient(tavg, s.boron);
      out['RX.DTC'] = dopplerCoefficient(c.fuel.fuel);
      out['RX.XENON.REL'] = (c.poisons.xenon / XE_EQ_100) * 100;
      out['RX.IODINE.REL'] = (c.poisons.iodine / I_EQ_100) * 100;
      BANKS.forEach((b, i) => (out[`ROD.${b.id}.POS`] = c.rods.pos[i]!));
      out['ROD.OVERLAP.COUNTER'] = overlapCounter(c.rods);
      out['RPS.TRIPPED'] = c.tripped;
      out['RPS.TRIP_CAUSE'] = s.tripCause || '—';
    },
  };
}

/** Reactivity breakdown for the current state (exposed for tests and the future reactor screen). */
export function unit1Reactivity(s: Unit1State) {
  return computeReactivity(s.core, { boronPpm: s.boron, modTemp: coreTavg(s), flowFrac: s.flow });
}
