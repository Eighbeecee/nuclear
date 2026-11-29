/**
 * Unit 1 plant model.
 *
 * M2: reactor core + reactor coolant system (2 loops, RCPs), pressurizer, CVCS
 * and a simplified RHR. The steam generator secondaries are a STAND-IN (a
 * lumped saturated mass with a pressure-controlled steam dump) until M3.
 */
import {
  MAN_AUTO_OPTIONS,
  MODE_AUTO,
  levelProgram,
  outputForProp,
  stepLevelCtl,
  stepPressureCtl,
  type LevelCtlState,
  type PressureCtlState,
} from '../control/pzrControl';
import type { InitialCondition, InputDef, InputValues, PlantModel, StepContext, TagDef, TagValues } from '../engine/types';
import {
  computeReactivity,
  decayHeatPower,
  fissionPower,
  fuelCentreline,
  initCore,
  keff,
  stepCore,
  thermalPower,
  type CoreState,
} from './core/core';
import { decayHeatAfterShutdown, equilibriumDecayHeat, totalDecayHeat } from './core/decayHeat';
import { dopplerCoefficient, moderatorCoefficient } from './core/feedback';
import { intermediateRangeAmps, periodFromSur, powerRangePct, sourceRangeCps } from './core/instruments';
import { equilibriumXenon } from './core/poisons';
import { overlapCounter, ROD_SELECT_CONTROL_SEQ, ROD_SELECT_OPTIONS } from './core/rods';
import { IC_SPECS, tavgProgram } from './initialConditions';
import {
  BANKS,
  CHARGING_MAX,
  DECAY_HEAT_FRACTION,
  GAMMA_I,
  LOOP_FLOW_RATED,
  LAMBDA_I,
  LETDOWN_OPTIONS,
  MAKEUP_RATE_MAX,
  N_LOOPS,
  PZR_HEATER_BACKUP_MW,
  PZR_HEATER_CUTOFF_LEVEL,
  PZR_HEATER_PROP_MW,
  PZR_SPRAY_BYPASS,
  PZR_SPRAY_MAX,
  RATED_THERMAL_MW,
  RCP_MIN_START_PRESSURE,
  RCS_P_NOMINAL,
  RHR_MAX_PRESSURE,
  RHR_MAX_TEMP,
  ROD_SPEED_DEFAULT,
  ROD_SPEED_MAX,
  ROD_SPEED_MIN,
  TAVG_HZP,
  TRIP_HIGH_FLUX_PCT,
  TRIP_HIGH_SUR_DPM,
  TRIP_LOW_FLOW_PCT,
  TRIP_LOW_POWER_BLOCK_PCT,
  TRIP_PZR_HIGH_P,
  TRIP_PZR_LOW_P,
} from './params';
import {
  initCvcs,
  LETDOWN_SELECT_OPTIONS,
  MAKEUP_AUTO,
  MAKEUP_OPTIONS,
  rcsBoronChange,
  stepCvcs,
  vctLevel,
  type CvcsState,
} from './primary/cvcs';
import { initPzr, PORV_AUTO, pzrHeatLoss, stepPzr, type PzrState } from './primary/pressurizer';
import {
  CL,
  CORE,
  coreFlowFrac,
  coreModTemp,
  HL,
  LP,
  loopTavg,
  stepPumps,
  stepRcs,
  steadyRcs,
  type RcsState,
} from './primary/rcs';
import { hL, psat, satP, tsat } from './water/water';

export interface Unit1State {
  core: CoreState;
  rcs: RcsState;
  pzr: PzrState;
  cvcs: CvcsState;
  pressureCtl: PressureCtlState;
  levelCtl: LevelCtlState;
  /** RCS boron concentration, ppm. */
  boron: number;
  rhrInService: boolean;
  /** Heat delivered to the coolant by the core last step, MW. */
  coreHeat: number;
  tripCause: string;
  prevResetButton: boolean;
  /** Latches so interlock messages are not repeated every step. */
  notices: Record<string, boolean>;
}

// ---------------------------------------------------------------- Inputs

const PORV_OPTIONS = [
  { value: 0, label: 'Closed' },
  { value: PORV_AUTO, label: 'Auto' },
  { value: 2, label: 'Open' },
];

const INPUTS: InputDef[] = [
  // Rods
  { id: 'ROD.SELECT', label: 'Rod bank select', group: 'Rods', kind: 'select', options: ROD_SELECT_OPTIONS, default: ROD_SELECT_CONTROL_SEQ },
  { id: 'ROD.SPEED', label: 'Rod speed', group: 'Rods', unit: 'steps/min', kind: 'analog', min: ROD_SPEED_MIN, max: ROD_SPEED_MAX, step: 1, default: ROD_SPEED_DEFAULT },
  { id: 'ROD.OUT', label: 'Rods OUT', group: 'Rods', kind: 'button', default: false },
  { id: 'ROD.IN', label: 'Rods IN', group: 'Rods', kind: 'button', default: false },
  // Protection
  { id: 'RPS.MANUAL_TRIP', label: 'Reactor trip', group: 'Protection', kind: 'button', default: false },
  { id: 'RPS.RESET', label: 'Trip reset', group: 'Protection', kind: 'button', default: false },
  // Reactor coolant pumps
  { id: 'RCP.1.RUN', label: 'RCP 1', group: 'Reactor coolant pumps', kind: 'switch', default: true },
  { id: 'RCP.2.RUN', label: 'RCP 2', group: 'Reactor coolant pumps', kind: 'switch', default: true },
  // Pressurizer
  { id: 'PZR.PRESS.MODE', label: 'Pressure control', group: 'Pressurizer', kind: 'select', options: MAN_AUTO_OPTIONS, default: MODE_AUTO },
  { id: 'PZR.PRESS.SP', label: 'Pressure setpoint', group: 'Pressurizer', unit: 'MPa', kind: 'analog', min: 1.5, max: 16.0, step: 0.01, default: RCS_P_NOMINAL },
  { id: 'PZR.HTR.PROP', label: 'Proportional heaters (manual)', group: 'Pressurizer', unit: '%', kind: 'analog', min: 0, max: 100, step: 1, default: 50 },
  { id: 'PZR.HTR.BACKUP', label: 'Backup heaters (manual)', group: 'Pressurizer', kind: 'switch', default: false },
  { id: 'PZR.SPRAY', label: 'Spray valve (manual)', group: 'Pressurizer', unit: '%', kind: 'analog', min: 0, max: 100, step: 1, default: 0 },
  { id: 'PZR.PORV', label: 'PORV', group: 'Pressurizer', kind: 'select', options: PORV_OPTIONS, default: PORV_AUTO },
  // CVCS
  { id: 'CVCS.LEVEL.MODE', label: 'Pressurizer level control', group: 'CVCS', kind: 'select', options: MAN_AUTO_OPTIONS, default: MODE_AUTO },
  { id: 'CVCS.CHG.FLOW', label: 'Charging flow (manual)', group: 'CVCS', unit: 'kg/s', kind: 'analog', min: 0, max: CHARGING_MAX, step: 0.1, default: 4.5 },
  { id: 'CVCS.LD.SELECT', label: 'Letdown orifices', group: 'CVCS', kind: 'select', options: LETDOWN_SELECT_OPTIONS, default: 1 },
  { id: 'CVCS.MU.MODE', label: 'Makeup mode', group: 'CVCS', kind: 'select', options: MAKEUP_OPTIONS, default: MAKEUP_AUTO },
  { id: 'CVCS.MU.RATE', label: 'Makeup rate', group: 'CVCS', unit: 'kg/s', kind: 'analog', min: 0.5, max: MAKEUP_RATE_MAX, step: 0.1, default: 4 },
  { id: 'CVCS.MU.BATCH', label: 'Batch size', group: 'CVCS', unit: 'kg', kind: 'analog', min: 0, max: 20000, step: 50, default: 500 },
  { id: 'CVCS.MU.START', label: 'Start batch', group: 'CVCS', kind: 'button', default: false },
  { id: 'CVCS.MU.STOP', label: 'Stop batch', group: 'CVCS', kind: 'button', default: false },
  // RHR
  { id: 'RHR.RUN', label: 'RHR in service', group: 'RHR', kind: 'switch', default: false },
  { id: 'RHR.FLOW', label: 'RHR flow', group: 'RHR', unit: '%', kind: 'analog', min: 0, max: 100, step: 1, default: 50 },
  // SG stand-in
  { id: 'TEST.STEAM.PSET', label: 'Steam dump pressure setpoint', group: 'Secondary stand-in', unit: 'MPa', kind: 'analog', min: 0.01, max: 8.5, step: 0.01, default: 7.6 },
];

// ---------------------------------------------------------------- Tags

const TAGS: TagDef[] = [
  // Nuclear instruments
  { id: 'NI.SR.CPS', label: 'Source range', group: 'Nuclear instruments', unit: 'cps', precision: 2, min: 0.1, max: 1e6, log: true },
  { id: 'NI.IR.AMPS', label: 'Intermediate range', group: 'Nuclear instruments', unit: 'A', precision: 2, min: 1e-11, max: 1e-3, log: true },
  { id: 'NI.PR.PCT', label: 'Power range', group: 'Nuclear instruments', unit: '%', precision: 2, min: 0, max: 120 },
  { id: 'NI.SUR.DPM', label: 'Startup rate', group: 'Nuclear instruments', unit: 'DPM', precision: 2, min: -1, max: 5 },
  { id: 'NI.PERIOD.S', label: 'Reactor period', group: 'Nuclear instruments', unit: 's', precision: 0 },
  // Core
  { id: 'CORE.POWER.THERMAL.PCT', label: 'Core thermal power', group: 'Core', unit: '%', precision: 2, min: 0, max: 120 },
  { id: 'CORE.POWER.THERMAL.MW', label: 'Core thermal power', group: 'Core', unit: 'MWt', precision: 1, min: 0, max: 3600 },
  { id: 'CORE.POWER.FISSION.PCT', label: 'Fission power', group: 'Core', unit: '%', precision: 3, min: 0, max: 120 },
  { id: 'CORE.DECAY_HEAT.MW', label: 'Decay heat', group: 'Core', unit: 'MWt', precision: 2, min: 0, max: 200 },
  { id: 'CORE.HEAT_TO_COOLANT.MW', label: 'Heat to coolant', group: 'Core', unit: 'MWt', precision: 1, min: 0, max: 3600 },
  { id: 'CORE.KEFF', label: 'k-effective', group: 'Core', precision: 5, min: 0.9, max: 1.01 },
  { id: 'CORE.FUEL.TAVG', label: 'Fuel average temperature', group: 'Core', unit: '°C', precision: 1, min: 0, max: 1200 },
  { id: 'CORE.FUEL.TCL', label: 'Fuel centreline (est.)', group: 'Core', unit: '°C', precision: 1, min: 0, max: 2800 },
  { id: 'CORE.CLAD.T', label: 'Clad temperature', group: 'Core', unit: '°C', precision: 1, min: 0, max: 400 },
  { id: 'CORE.TIN', label: 'Core inlet temperature', group: 'Core', unit: '°C', precision: 1, min: 0, max: 350 },
  { id: 'CORE.TOUT', label: 'Core exit temperature', group: 'Core', unit: '°C', precision: 1, min: 0, max: 350 },
  { id: 'CORE.SUBCOOLING', label: 'Core exit subcooling margin', group: 'Core', unit: 'K', precision: 1, min: -20, max: 200 },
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
  // RCS
  { id: 'RCS.TAVG', label: 'Loop Tavg', group: 'Reactor coolant system', unit: '°C', precision: 2, min: 0, max: 350 },
  { id: 'RCS.TREF', label: 'Tref (programme)', group: 'Reactor coolant system', unit: '°C', precision: 2, min: 0, max: 350 },
  { id: 'RCS.FLOW.PCT', label: 'Core flow', group: 'Reactor coolant system', unit: '%', precision: 1, min: 0, max: 110 },
  { id: 'RCS.BORON.PPM', label: 'RCS boron', group: 'Reactor coolant system', unit: 'ppm', precision: 1, min: 0, max: 2500 },
  { id: 'RCS.MASS', label: 'RCS inventory (loops + PZR)', group: 'Reactor coolant system', unit: 't', precision: 2 },
  ...[1, 2].flatMap((n) => {
    const g = `Loop ${n}`;
    return [
      { id: `RCS.L${n}.THOT`, label: `Loop ${n} hot leg`, group: g, unit: '°C', precision: 1, min: 0, max: 350 },
      { id: `RCS.L${n}.TCOLD`, label: `Loop ${n} cold leg`, group: g, unit: '°C', precision: 1, min: 0, max: 350 },
      { id: `RCS.L${n}.DT`, label: `Loop ${n} ΔT`, group: g, unit: 'K', precision: 2, min: 0, max: 40 },
      { id: `RCS.L${n}.FLOW`, label: `Loop ${n} flow`, group: g, unit: '%', precision: 1, min: 0, max: 120 },
      { id: `RCP.${n}.SPEED`, label: `RCP ${n} speed`, group: g, unit: '%', precision: 1, min: 0, max: 100 },
      { id: `RCP.${n}.RUNNING`, label: `RCP ${n} running`, group: g },
      { id: `SG.${n}.HEAT`, label: `SG ${n} heat transfer`, group: g, unit: 'MW', precision: 1, min: 0, max: 1800 },
      { id: `SG.${n}.PRESS`, label: `SG ${n} steam pressure`, group: g, unit: 'MPa', precision: 3, min: 0, max: 9 },
      { id: `SG.${n}.DUMP`, label: `SG ${n} steam dump`, group: g, unit: 'MW', precision: 1, min: 0, max: 1800 },
    ];
  }),
  // Pressurizer
  { id: 'PZR.PRESS', label: 'Pressurizer pressure', group: 'Pressurizer', unit: 'MPa', precision: 3, min: 0, max: 17.5 },
  { id: 'PZR.LEVEL', label: 'Pressurizer level', group: 'Pressurizer', unit: '%', precision: 1, min: 0, max: 100 },
  { id: 'PZR.LEVEL.SP', label: 'Pressurizer level programme', group: 'Pressurizer', unit: '%', precision: 1, min: 0, max: 100 },
  { id: 'PZR.TEMP', label: 'Pressurizer temperature', group: 'Pressurizer', unit: '°C', precision: 1, min: 0, max: 360 },
  { id: 'PZR.HEATERS.MW', label: 'Heater power', group: 'Pressurizer', unit: 'MW', precision: 3, min: 0, max: 1.8 },
  { id: 'PZR.SPRAY.FLOW', label: 'Spray flow', group: 'Pressurizer', unit: 'kg/s', precision: 2, min: 0, max: 26 },
  { id: 'PZR.SURGE.FLOW', label: 'Surge flow (+ in)', group: 'Pressurizer', unit: 'kg/s', precision: 2, min: -50, max: 50 },
  { id: 'PZR.PORV.OPEN', label: 'PORV open', group: 'Pressurizer' },
  { id: 'PZR.SAFETY.OPEN', label: 'Safety valve open', group: 'Pressurizer' },
  { id: 'PZR.RELIEF.FLOW', label: 'Relief flow', group: 'Pressurizer', unit: 'kg/s', precision: 2, min: 0, max: 200 },
  { id: 'PZR.PRT.MASS', label: 'Relief tank inflow (total)', group: 'Pressurizer', unit: 'kg', precision: 0 },
  { id: 'PZR.CTL.OUTPUT', label: 'Pressure controller output', group: 'Pressurizer', unit: 'MPa', precision: 3, min: -0.3, max: 0.6 },
  // CVCS
  { id: 'CVCS.CHG.FLOW', label: 'Charging flow', group: 'CVCS', unit: 'kg/s', precision: 2, min: 0, max: CHARGING_MAX },
  { id: 'CVCS.LD.FLOW', label: 'Letdown flow', group: 'CVCS', unit: 'kg/s', precision: 2, min: 0, max: 8 },
  { id: 'CVCS.VCT.LEVEL', label: 'VCT level', group: 'CVCS', unit: '%', precision: 1, min: 0, max: 100 },
  { id: 'CVCS.VCT.BORON', label: 'VCT boron', group: 'CVCS', unit: 'ppm', precision: 1, min: 0, max: 7000 },
  { id: 'CVCS.MU.FLOW', label: 'Makeup flow', group: 'CVCS', unit: 'kg/s', precision: 2, min: 0, max: MAKEUP_RATE_MAX },
  { id: 'CVCS.MU.BATCH_LEFT', label: 'Batch remaining', group: 'CVCS', unit: 'kg', precision: 0 },
  { id: 'CVCS.DIVERT', label: 'Letdown diverted to holdup', group: 'CVCS' },
  { id: 'CVCS.HOLDUP.MASS', label: 'Holdup tank inflow (total)', group: 'CVCS', unit: 'kg', precision: 0 },
  // RHR
  { id: 'RHR.IN_SERVICE', label: 'RHR in service', group: 'RHR' },
  { id: 'RHR.HEAT', label: 'RHR heat removal', group: 'RHR', unit: 'MW', precision: 2, min: 0, max: 60 },
  // Protection
  { id: 'RPS.TRIPPED', label: 'Reactor tripped', group: 'Protection' },
  { id: 'RPS.TRIP_CAUSE', label: 'Trip cause', group: 'Protection' },
];

// ---------------------------------------------------------------- Initial conditions

interface PlantInit {
  state: Unit1State;
  inputs: Partial<InputValues>;
}

const XE_EQ_100 = equilibriumXenon(1);
const I_EQ_100 = GAMMA_I / LAMBDA_I;
const initCache = new Map<InitialCondition, PlantInit>();

/** Heater fraction that balances pressurizer losses and spray bypass in steady state. */
function balancingHeaterMW(pzr: PzrState, tCold: number, pumpsOn: boolean): number {
  const bypass = pumpsOn ? PZR_SPRAY_BYPASS : 0;
  return pzrHeatLoss(pzr.t) + (bypass * (satP(pzr.p).hf - hL(tCold))) / 1000;
}

function buildInit(ic: InitialCondition): PlantInit {
  const spec = IC_SPECS[ic];
  // Heat to coolant: fission (if at power) plus decay heat.
  const decay =
    spec.core.history.kind === 'equilibrium'
      ? totalDecayHeat(equilibriumDecayHeat(spec.core.history.power))
      : totalDecayHeat(decayHeatAfterShutdown(1, spec.core.history.daysSince * 86400));
  const n = typeof spec.core.n === 'number' ? spec.core.n : 0;
  const coreHeat = ((1 - DECAY_HEAT_FRACTION) * n + decay) * RATED_THERMAL_MW;

  const rcsSteady = steadyRcs({ coreHeat, sink: spec.sink, temp: spec.temp, pumpsRunning: true });
  const rcs = rcsSteady.rcs;
  const ci = initCore({ ...spec.core, modTemp: coreModTemp(rcs), flowFrac: coreFlowFrac(rcs) });

  const pzr = initPzr(spec.pressure, levelProgram(loopTavg(rcs)));
  const heaterMW = balancingHeaterMW(pzr, rcs.t[CL(0)]!, true);
  const propFrac = Math.min(1, heaterMW / PZR_HEATER_PROP_MW);

  // Seed last-step flows so the first frame and the first controller step see the steady state.
  const cvcs = initCvcs(ci.boronPpm);
  cvcs.letdown = LETDOWN_OPTIONS[1]!;
  cvcs.charging = cvcs.letdown;
  pzr.heaterMW = heaterMW;
  pzr.spray = PZR_SPRAY_BYPASS;
  const state: Unit1State = {
    core: ci.core,
    rcs,
    pzr,
    cvcs,
    pressureCtl: { integral: outputForProp(propFrac), backupOn: false, output: outputForProp(propFrac) },
    levelCtl: { integral: 0 },
    boron: ci.boronPpm,
    rhrInService: spec.sink === 'rhr',
    coreHeat,
    tripCause: '',
    prevResetButton: false,
    notices: {},
  };
  const inputs: Partial<InputValues> = {
    'PZR.PRESS.SP': spec.pressure,
    'PZR.HTR.PROP': propFrac * 100,
    'TEST.STEAM.PSET': rcsSteady.steamDumpSetpoint,
    'RHR.RUN': spec.sink === 'rhr',
    'RHR.FLOW': rcsSteady.rhrFlow * 100,
  };
  return { state, inputs };
}

function plantInit(ic: InitialCondition): PlantInit {
  let pi = initCache.get(ic);
  if (!pi) {
    pi = buildInit(ic);
    initCache.set(ic, pi);
  }
  return pi;
}

// ---------------------------------------------------------------- Step helpers

const rcsTotalMass = (s: Unit1State) => s.rcs.liquidMass + s.pzr.m;

/** Emit a message once while `active`; re-arms when it clears. */
function notice(s: Unit1State, ctx: StepContext, key: string, active: boolean, text: string): void {
  if (active && !s.notices[key]) ctx.emit({ kind: 'message', text });
  s.notices[key] = active;
}

function tripConditions(s: Unit1State, manual: boolean): string | undefined {
  const pr = powerRangePct(s.core.kinetics.n);
  if (manual) return 'Manual trip';
  if (pr > TRIP_HIGH_FLUX_PCT) return 'High neutron flux';
  if (s.core.nis.sur > TRIP_HIGH_SUR_DPM) return 'High startup rate';
  if (s.pzr.p > TRIP_PZR_HIGH_P) return 'High pressurizer pressure';
  if (pr > TRIP_LOW_POWER_BLOCK_PCT) {
    if (s.pzr.p < TRIP_PZR_LOW_P) return 'Low pressurizer pressure';
    if (coreFlowFrac(s.rcs) * 100 < TRIP_LOW_FLOW_PCT) return 'Low RCS flow';
  }
  return undefined;
}

/** No-load steam pressure: saturation at the hot zero power Tavg. */
const NO_LOAD_STEAM_P = psat(TAVG_HZP);

/**
 * SG stand-in steam dump setpoint. Like the real steam dumps' post-trip mode,
 * after a reactor trip the dumps never control below no-load pressure, so
 * the plant settles at no-load Tavg instead of overcooling.
 */
function effectiveDumpSetpoint(s: Unit1State, inputs: Readonly<InputValues>): number {
  const sp = Number(inputs['TEST.STEAM.PSET']);
  return s.core.tripped ? Math.max(sp, NO_LOAD_STEAM_P) : sp;
}

function stepPlant(s: Unit1State, inputs: Readonly<InputValues>, dt: number, ctx: StepContext): void {
  const rcs = s.rcs;
  const pzr = s.pzr;

  // --- Reactor coolant pumps (start interlock on RCS pressure)
  for (let i = 0; i < N_LOOPS; i++) {
    const cmd = Boolean(inputs[`RCP.${i + 1}.RUN`]);
    const blocked = cmd && !rcs.pumpRunning[i] && pzr.p < RCP_MIN_START_PRESSURE;
    notice(s, ctx, `rcp${i}`, blocked, `RCP ${i + 1} start blocked: RCS pressure below ${RCP_MIN_START_PRESSURE} MPa`);
    if (!cmd) rcs.pumpRunning[i] = false;
    else if (!blocked) {
      if (!rcs.pumpRunning[i]) ctx.emit({ kind: 'message', text: `RCP ${i + 1} started` });
      rcs.pumpRunning[i] = true;
    }
  }
  stepPumps(rcs, dt);

  // --- RHR (interlocked on pressure and temperature)
  const rhrCmd = Boolean(inputs['RHR.RUN']);
  const tHot = rcs.t[CORE]!;
  if (!rhrCmd) s.rhrInService = false;
  else if (s.rhrInService && pzr.p > RHR_MAX_PRESSURE) {
    s.rhrInService = false;
    ctx.emit({ kind: 'message', text: 'RHR isolated: RCS pressure high' });
  } else if (!s.rhrInService) {
    const blocked = pzr.p > RHR_MAX_PRESSURE || tHot > RHR_MAX_TEMP;
    notice(s, ctx, 'rhr', blocked, 'RHR cannot be placed in service: RCS pressure or temperature too high');
    if (!blocked) s.rhrInService = true;
  }

  // --- Pressurizer controllers
  const tavg = loopTavg(rcs);
  const pressOut = stepPressureCtl(
    s.pressureCtl,
    Number(inputs['PZR.PRESS.MODE']),
    pzr.p,
    Number(inputs['PZR.PRESS.SP']),
    {
      propFrac: Number(inputs['PZR.HTR.PROP']) / 100,
      backupOn: Boolean(inputs['PZR.HTR.BACKUP']),
      sprayFrac: Number(inputs['PZR.SPRAY']) / 100,
    },
    dt,
  );
  const heatersAvailable = pzr.level > PZR_HEATER_CUTOFF_LEVEL;
  notice(s, ctx, 'htrcut', !heatersAvailable, 'Pressurizer heaters cut off: low level');
  const heaterMW = heatersAvailable
    ? pressOut.propFrac * PZR_HEATER_PROP_MW + (pressOut.backupOn ? PZR_HEATER_BACKUP_MW : 0)
    : 0;
  // Spray is driven by RCP head: available only with pumps turning.
  const sprayDrive = (rcs.pumpSpeed[0]! ** 2 + rcs.pumpSpeed[1]! ** 2) / 2;
  const spray = (pressOut.sprayFrac * PZR_SPRAY_MAX + PZR_SPRAY_BYPASS) * sprayDrive;

  // --- Core and RCS
  const rodOut = Boolean(inputs['ROD.OUT']);
  const rodIn = Boolean(inputs['ROD.IN']);
  const q = stepCore(
    s.core,
    { select: Number(inputs['ROD.SELECT']), direction: rodOut === rodIn ? 0 : rodOut ? 1 : -1, speed: Number(inputs['ROD.SPEED']) },
    { boronPpm: s.boron, modTemp: coreModTemp(rcs), flowFrac: coreFlowFrac(rcs) },
    dt,
  );
  s.coreHeat = q * RATED_THERMAL_MW;
  const dmLoops = stepRcs(
    rcs,
    {
      coreHeat: s.coreHeat,
      steamDumpSetpoint: effectiveDumpSetpoint(s, inputs),
      rhrFlow: s.rhrInService ? Number(inputs['RHR.FLOW']) / 100 : 0,
    },
    dt,
  );

  // --- CVCS and boron
  const levelSp = levelProgram(tavg);
  const letdownNominal = s.cvcs.letdown;
  const chargingDemand = stepLevelCtl(
    s.levelCtl,
    Number(inputs['CVCS.LEVEL.MODE']),
    pzr.level,
    levelSp,
    letdownNominal,
    Number(inputs['CVCS.CHG.FLOW']),
    dt,
  );
  stepCvcs(
    s.cvcs,
    {
      chargingDemand,
      letdownSelect: Number(inputs['CVCS.LD.SELECT']),
      makeupMode: Number(inputs['CVCS.MU.MODE']),
      makeupRate: Number(inputs['CVCS.MU.RATE']),
      batchSize: Number(inputs['CVCS.MU.BATCH']),
      start: Boolean(inputs['CVCS.MU.START']),
      stop: Boolean(inputs['CVCS.MU.STOP']),
      rcsBoron: s.boron,
      pzrLevel: pzr.level,
    },
    dt,
    ctx.emit,
  );
  s.boron = Math.max(0, s.boron + rcsBoronChange(s.cvcs, s.boron, rcsTotalMass(s), dt));

  // --- Pressurizer mass/energy balance: loops are liquid-full, so their expansion surges in.
  const netIn = s.cvcs.charging - s.cvcs.letdown - dmLoops / dt;
  stepPzr(
    pzr,
    {
      surge: netIn - spray,
      hInsurge: hL(rcs.t[HL(0)]!),
      spray,
      hSpray: hL(rcs.t[CL(0)]!),
      heaterMW,
      porvMode: Number(inputs['PZR.PORV']),
    },
    dt,
  );
  notice(s, ctx, 'porv', pzr.porvOpen, 'Pressurizer PORV open');
  notice(s, ctx, 'safety', pzr.safetyOpen, 'PRESSURIZER SAFETY VALVE OPEN');
  notice(s, ctx, 'subcool', tsat(pzr.p) - rcs.t[CORE]! < 0, 'Core exit at saturation: subcooling margin lost');
  notice(s, ctx, 'vct', s.cvcs.vctMass < 50, 'Charging lost: VCT empty');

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
    if (cause) ctx.emit({ kind: 'message', text: `Trip reset refused: ${cause} still present` });
    else {
      s.core.tripped = false;
      s.tripCause = '';
      ctx.emit({ kind: 'message', text: 'Reactor trip reset' });
    }
  }
  s.prevResetButton = reset;
}

function readPlant(s: Unit1State, out: TagValues): void {
  const c = s.core;
  const rcs = s.rcs;
  const n = c.kinetics.n;
  const pth = thermalPower(c);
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
  out['CORE.HEAT_TO_COOLANT.MW'] = s.coreHeat;
  out['CORE.KEFF'] = keff(c.rho.total);
  out['CORE.FUEL.TAVG'] = c.fuel.fuel;
  out['CORE.FUEL.TCL'] = fuelCentreline(c);
  out['CORE.CLAD.T'] = c.fuel.clad;
  out['CORE.TIN'] = rcs.t[LP]!;
  out['CORE.TOUT'] = rcs.t[CORE]!;
  out['CORE.SUBCOOLING'] = tsat(s.pzr.p) - rcs.t[CORE]!;
  const r = c.rho;
  out['RX.RHO.TOTAL'] = r.total;
  out['RX.RHO.RODS'] = r.rods;
  out['RX.RHO.BORON'] = r.boron;
  out['RX.RHO.DOPPLER'] = r.doppler;
  out['RX.RHO.MOD'] = r.moderator;
  out['RX.RHO.XENON'] = r.xenon;
  out['RX.RHO.SAMARIUM'] = r.samarium;
  out['RX.MTC'] = moderatorCoefficient(coreModTemp(rcs), s.boron);
  out['RX.DTC'] = dopplerCoefficient(c.fuel.fuel);
  out['RX.XENON.REL'] = (c.poisons.xenon / XE_EQ_100) * 100;
  out['RX.IODINE.REL'] = (c.poisons.iodine / I_EQ_100) * 100;
  BANKS.forEach((b, i) => (out[`ROD.${b.id}.POS`] = c.rods.pos[i]!));
  out['ROD.OVERLAP.COUNTER'] = overlapCounter(c.rods);

  const tavg = loopTavg(rcs);
  out['RCS.TAVG'] = tavg;
  out['RCS.TREF'] = tavgProgram(pth); // on thermal power until the turbine exists (M3)
  out['RCS.FLOW.PCT'] = coreFlowFrac(rcs) * 100;
  out['RCS.BORON.PPM'] = s.boron;
  out['RCS.MASS'] = rcsTotalMass(s) / 1000;
  for (let i = 0; i < N_LOOPS; i++) {
    const n1 = i + 1;
    const th = rcs.t[HL(i)]!;
    const tc = rcs.t[CL(i)]!;
    out[`RCS.L${n1}.THOT`] = th;
    out[`RCS.L${n1}.TCOLD`] = tc;
    out[`RCS.L${n1}.DT`] = th - tc;
    out[`RCS.L${n1}.FLOW`] = (rcs.flow[i]! / LOOP_FLOW_RATED) * 100;
    out[`RCP.${n1}.SPEED`] = rcs.pumpSpeed[i]! * 100;
    out[`RCP.${n1}.RUNNING`] = rcs.pumpRunning[i]!;
    out[`SG.${n1}.HEAT`] = rcs.sgHeat[i]!;
    out[`SG.${n1}.PRESS`] = psat(rcs.sgT[i]!);
    out[`SG.${n1}.DUMP`] = rcs.dumpHeat[i]!;
  }

  const pzr = s.pzr;
  out['PZR.PRESS'] = pzr.p;
  out['PZR.LEVEL'] = pzr.level;
  out['PZR.LEVEL.SP'] = levelProgram(tavg);
  out['PZR.TEMP'] = pzr.t;
  out['PZR.HEATERS.MW'] = pzr.heaterMW;
  out['PZR.SPRAY.FLOW'] = pzr.spray;
  out['PZR.SURGE.FLOW'] = pzr.surge;
  out['PZR.PORV.OPEN'] = pzr.porvOpen;
  out['PZR.SAFETY.OPEN'] = pzr.safetyOpen;
  out['PZR.RELIEF.FLOW'] = pzr.relief;
  out['PZR.PRT.MASS'] = pzr.prtMass;
  out['PZR.CTL.OUTPUT'] = s.pressureCtl.output;

  const cv = s.cvcs;
  out['CVCS.CHG.FLOW'] = cv.charging;
  out['CVCS.LD.FLOW'] = cv.letdown;
  out['CVCS.VCT.LEVEL'] = vctLevel(cv);
  out['CVCS.VCT.BORON'] = cv.vctBoron;
  out['CVCS.MU.FLOW'] = cv.makeup;
  out['CVCS.MU.BATCH_LEFT'] = cv.batchRemaining;
  out['CVCS.DIVERT'] = cv.diverting;
  out['CVCS.HOLDUP.MASS'] = cv.holdupMass;

  out['RHR.IN_SERVICE'] = s.rhrInService;
  out['RHR.HEAT'] = rcs.rhrHeat;
  out['RPS.TRIPPED'] = c.tripped;
  out['RPS.TRIP_CAUSE'] = s.tripCause || '—';
}


// ---------------------------------------------------------------- Model

export function createUnit1Model(): PlantModel<Unit1State> {
  return {
    id: 'unit1-pwr',
    name: 'Unit 1 PWR (M2: core + primary; SG stand-in)',
    dt: 0.05,
    tags: TAGS,
    inputs: INPUTS,
    init: (ic) => structuredClone(plantInit(ic).state),
    initInputs: (ic) => ({ ...plantInit(ic).inputs }),
    step: stepPlant,
    read: readPlant,
  };
}

/** Reactivity breakdown for the current state. */
export function unit1Reactivity(s: Unit1State) {
  return computeReactivity(s.core, { boronPpm: s.boron, modTemp: coreModTemp(s.rcs), flowFrac: coreFlowFrac(s.rcs) });
}

