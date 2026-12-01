/**
 * Reactor school benches for chapters 4–6 (C5 stage 2):
 *
 * - `rods`: a control bank's worth against its insertion (the S-curve), soluble
 *   boron, and a core's excess reactivity: critical, net reactivity and
 *   shutdown margin. Unit 1's own worths (bank D 1000 pcm, −10 pcm/ppm).
 * - `feedback`: three cores from the same power and the same step of
 *   reactivity: Unit 1, Unit 2 upgraded, Unit 2 with the 1986 core. Each runs
 *   its own point kinetics with a fast Doppler term and a slower
 *   moderator/void term, with the power coefficients the plants show.
 * - `channel`: one fuel channel of either unit at its own pressure, with
 *   power and flow: outlet temperature or steam quality from the water
 *   tables, cladding and fuel temperatures, and an illustrative margin to the
 *   boiling crisis.
 */
import type { InputDef, InputValues, TagDef, TagValues } from '../engine/types';
import { DEFAULT_KINETICS, kineticsEquilibrium, stepKinetics, type KineticsParams, type KineticsState } from '../plants/pwr/sim/core/kinetics';
import { BANKS, BORON_WORTH_PCM_PER_PPM } from '../plants/pwr/sim/params';
import { BETA_EFF as RBMK_BETA, BETA_I as RBMK_BETA_I, DELAYED_LAMBDA as RBMK_LAMBDA, LAMBDA_PROMPT as RBMK_GEN_TIME } from '../plants/rbmk/sim/params';
import { hL, satP, tFromHL } from '../sim/water/water';

const B = (bench: string, group: string) => `Bench: ${bench} · ${group}`;

// ---------------------------------------------------------------- rods and boron

/** The bench's bank: Unit 1's control bank D. */
export const BANK_WORTH = BANKS.find((b) => b.id === 'CD')!.worthPcm;
/** Every rod in Unit 1 (shutdown and control banks), for the shutdown margin. */
export const ALL_RODS_WORTH = BANKS.reduce((a, b) => a + b.worthPcm, 0);
export const BORON_PCM_PER_PPM = -BORON_WORTH_PCM_PER_PPM;
/** The bench core's excess reactivity with no boron and the bank withdrawn (hot, no xenon), pcm. */
export const EXCESS = 4000;

/** Integral worth of a bank inserted a fraction f of the core (cosine flux: the S-curve), pcm. */
export const rodWorth = (f: number, total = BANK_WORTH) => total * (f - Math.sin(2 * Math.PI * f) / (2 * Math.PI));
/** Differential worth, pcm per % of insertion. */
export const rodDiff = (f: number, total = BANK_WORTH) => (total * (1 - Math.cos(2 * Math.PI * f))) / 100;

// ---------------------------------------------------------------- feedback

export interface FeedbackCore {
  id: 'u1' | 'u2up' | 'u286';
  label: string;
  /** Doppler (fast) and moderator/void (slower) feedback, pcm per % power, at low and at full power. */
  doppler: number;
  slow: { low: number; full: number };
  params: KineticsParams;
}

const UNIT2: KineticsParams = { beta: RBMK_BETA, betaI: RBMK_BETA_I, lambdaI: RBMK_LAMBDA, genTime: RBMK_GEN_TIME };

/**
 * The cores' power coefficients (pcm per % power): Unit 1 strongly negative;
 * Unit 2 upgraded −6 or so; Unit 2's 1986 core about +2 at low power and −2
 * at full power, as the operator guide gives them.
 */
export const FEEDBACK_CORES: FeedbackCore[] = [
  { id: 'u1', label: 'Unit 1', doppler: -1.5, slow: { low: -13, full: -13 }, params: DEFAULT_KINETICS },
  { id: 'u2up', label: 'Unit 2, upgraded core', doppler: -1, slow: { low: -5, full: -5 }, params: UNIT2 },
  { id: 'u286', label: 'Unit 2, 1986 core', doppler: -1, slow: { low: 3, full: -1 }, params: UNIT2 },
];
const TAU_DOPPLER = 1;
const TAU_SLOW = 4;
/** Above this power the core's protection trips it, % of rated. */
const TRIP_PCT = 130;
/** Reactivity a trip inserts, pcm. */
const TRIP_RHO = -5000;

interface CoreRun {
  k: KineticsState;
  /** Lagged powers for the two feedback terms, % of rated. */
  pd: number;
  ps: number;
  inserted: number;
  tripped: boolean;
}

// ---------------------------------------------------------------- channel

export interface ChannelDef {
  label: string;
  /** Pressure, MPa; inlet temperature, °C. */
  p: number;
  tin: number;
  /** Nominal outlet quality (boiling channel) or outlet temperature (pressurised). */
  outQuality?: number;
  outTemp?: number;
  /** Temperature drops at nominal power: cladding film (single phase), and fuel (pellet centre to cladding), K. */
  film: number;
  fuel: number;
  /** Margin to the boiling crisis at nominal power and flow, and the quality where it vanishes. */
  margin: number;
  xCrit: number;
}

export const CHANNELS: ChannelDef[] = [
  { label: 'Unit 1 fuel assembly (15.5 MPa)', p: 15.5, tin: 291.7, outTemp: 324.3, film: 25, fuel: 760, margin: 1.9, xCrit: 0.3 },
  { label: 'Unit 2 fuel channel (7 MPa)', p: 7.0, tin: 270, outQuality: 0.145, film: 20, fuel: 650, margin: 1.5, xCrit: 0.6 },
];

export interface ChannelResult {
  tout: number;
  tsat: number;
  subcool: number;
  quality: number;
  clad: number;
  fuel: number;
  margin: number;
  crisis: boolean;
}

/** One channel in steady state at a power and flow (fractions of nominal). */
export function channelState(def: ChannelDef, power: number, flow: number): ChannelResult {
  const sat = satP(def.p);
  const hin = hL(def.tin, def.p);
  const hNomOut = def.outTemp !== undefined ? hL(def.outTemp, def.p) : sat.hf + (def.outQuality ?? 0) * (sat.hg - sat.hf);
  const rise = hNomOut - hin;
  const f = Math.max(0.02, flow);
  const hout = hin + (rise * power) / f;
  const quality = Math.max(0, (hout - sat.hf) / (sat.hg - sat.hf));
  const tout = hout < sat.hf ? tFromHL(hout, def.p) : sat.t;
  const subcool = Math.max(0, sat.t - tout);
  // Nominal subcooling and quality, so the margin is exactly the nominal one at nominal conditions.
  const nomSub = def.outTemp !== undefined ? sat.t - def.outTemp : 0;
  const nomX = def.outQuality ?? 0;
  const s = (1 + subcool / 40) / (1 + nomSub / 40);
  const x = Math.max(0, 1 - quality / def.xCrit) / Math.max(1e-6, 1 - nomX / def.xCrit);
  const margin = power > 1e-6 ? (def.margin * Math.sqrt(f) * s * x) / power : 99;
  const crisis = margin < 1;
  const tcool = (def.tin + tout) / 2;
  // Single-phase film, capped by nucleate boiling just above saturation; past the crisis, a vapour film.
  let clad = Math.min(tcool + (def.film * power) / f ** 0.8, sat.t + 8 * power ** 0.3);
  if (crisis) clad = tcool + 600 * power;
  return { tout, tsat: sat.t, subcool, quality, clad, fuel: clad + def.fuel * power, margin, crisis };
}

// ---------------------------------------------------------------- state, controls, tags

export interface School2State {
  feedback: { p0: number; cores: CoreRun[]; prevAdd: boolean; prevReset: boolean; start: number };
  ctl2: { insert: number; boron: number; type: number; power: number; flow: number; step: number };
}

export function newSchool2(): School2State {
  return { feedback: newFeedback(20), ctl2: { insert: 0.5, boron: 300, type: 0, power: 1, flow: 1, step: 20 } };
}

function newFeedback(p0: number): School2State['feedback'] {
  return { p0, start: p0, prevAdd: false, prevReset: false, cores: FEEDBACK_CORES.map((c) => ({ k: kineticsEquilibrium(1, c.params), pd: p0, ps: p0, inserted: 0, tripped: false })) };
}

export const SCHOOL2_INPUTS: InputDef[] = [
  { id: 'RODS.INSERT.SET', label: 'Bank D inserted', group: 'Rods bench', kind: 'analog', unit: '%', min: 0, max: 100, step: 1, default: 50 },
  { id: 'RODS.BORON.SET', label: 'Soluble boron', group: 'Rods bench', kind: 'analog', unit: 'ppm', min: 0, max: 1000, step: 5, default: 300 },
  { id: 'FB.POWER', label: 'Starting power', group: 'Feedback bench', kind: 'select', options: [{ value: 20, label: '20 %' }, { value: 100, label: '100 %' }], default: 20 },
  { id: 'FB.STEP.SET', label: 'Reactivity step', group: 'Feedback bench', kind: 'analog', unit: 'pcm', min: -200, max: 200, step: 5, default: 20 },
  { id: 'FB.ADD', label: 'Add the step to all three', group: 'Feedback bench', kind: 'button', default: false },
  { id: 'FB.RESET', label: 'Start again', group: 'Feedback bench', kind: 'button', default: false },
  {
    id: 'CH.TYPE',
    label: 'Channel',
    group: 'Channel bench',
    kind: 'select',
    options: [
      { value: 0, label: 'Unit 1 (15.5 MPa)', short: '1' },
      { value: 1, label: 'Unit 2 (7 MPa)', short: '2' },
    ],
    default: 0,
  },
  { id: 'CH.POWER.SET', label: 'Channel power', group: 'Channel bench', kind: 'analog', unit: '%', min: 0, max: 160, step: 1, default: 100 },
  { id: 'CH.FLOW.SET', label: 'Coolant flow', group: 'Channel bench', kind: 'analog', unit: '%', min: 5, max: 120, step: 1, default: 100 },
];

export const SCHOOL2_TAGS: TagDef[] = [
  { id: 'RODS.INSERT', label: 'Bank D inserted', group: B('rods', 'bank'), unit: '%', precision: 0, min: 0, max: 100 },
  { id: 'RODS.WORTH', label: 'Bank D worth inserted', group: B('rods', 'bank'), unit: 'pcm', precision: 0, min: 0, max: BANK_WORTH },
  { id: 'RODS.DIFF', label: 'Differential worth here', group: B('rods', 'bank'), unit: 'pcm/%', precision: 1, min: 0, max: 25 },
  { id: 'RODS.BORON', label: 'Boron', group: B('rods', 'boron'), unit: 'ppm', precision: 0 },
  { id: 'RODS.BORONW', label: 'Boron worth', group: B('rods', 'boron'), unit: 'pcm', precision: 0 },
  { id: 'RODS.NET', label: 'Net reactivity', group: B('rods', 'core'), unit: 'pcm', precision: 0, min: -3000, max: 3000 },
  { id: 'RODS.CRIT', label: 'Critical (within ±25 pcm)', group: B('rods', 'core') },
  { id: 'RODS.SDM', label: 'Shutdown margin with every rod in', group: B('rods', 'core'), unit: 'pcm', precision: 0 },
  { id: 'FB.P0', label: 'Starting power', group: B('feedback', 'cores'), unit: '%', precision: 0 },
  ...FEEDBACK_CORES.flatMap((c) => [
    { id: `FB.${c.id.toUpperCase()}.P`, label: `${c.label}: power`, group: B('feedback', 'cores'), unit: '%', precision: 1, min: 0, max: 130 },
    { id: `FB.${c.id.toUpperCase()}.RHO`, label: `${c.label}: reactivity`, group: B('feedback', 'cores'), unit: 'pcm', precision: 0, min: -300, max: 300 },
    { id: `FB.${c.id.toUpperCase()}.TRIP`, label: `${c.label}: tripped`, group: B('feedback', 'cores') },
  ]),
  { id: 'CH.POWER', label: 'Channel power', group: B('channel', 'coolant'), unit: '%', precision: 0 },
  { id: 'CH.FLOW', label: 'Coolant flow', group: B('channel', 'coolant'), unit: '%', precision: 0 },
  { id: 'CH.TIN', label: 'Coolant in', group: B('channel', 'coolant'), unit: '°C', precision: 1 },
  { id: 'CH.TOUT', label: 'Coolant out', group: B('channel', 'coolant'), unit: '°C', precision: 1, min: 250, max: 360 },
  { id: 'CH.TSAT', label: 'Boiling point at this pressure', group: B('channel', 'coolant'), unit: '°C', precision: 1 },
  { id: 'CH.SUBCOOL', label: 'Subcooling at the outlet', group: B('channel', 'coolant'), unit: 'K', precision: 1, min: 0, max: 60 },
  { id: 'CH.QUALITY', label: 'Steam quality at the outlet', group: B('channel', 'coolant'), unit: '%', precision: 1, min: 0, max: 60 },
  { id: 'CH.CLAD', label: 'Cladding surface', group: B('channel', 'fuel'), unit: '°C', precision: 0, min: 250, max: 1200 },
  { id: 'CH.FUEL', label: 'Fuel centre', group: B('channel', 'fuel'), unit: '°C', precision: 0, min: 250, max: 2800 },
  { id: 'CH.MARGIN', label: 'Margin to the boiling crisis', group: B('channel', 'fuel'), precision: 2, min: 0, max: 4 },
  { id: 'CH.CRISIS', label: 'Boiling crisis: the cladding dries out', group: B('channel', 'fuel') },
];

export function stepSchool2(s: School2State, inputs: Readonly<InputValues>, dt: number): void {
  s.ctl2 = {
    insert: Number(inputs['RODS.INSERT.SET']) / 100,
    boron: Number(inputs['RODS.BORON.SET']),
    type: Number(inputs['CH.TYPE']) === 1 ? 1 : 0,
    power: Number(inputs['CH.POWER.SET']) / 100,
    flow: Number(inputs['CH.FLOW.SET']) / 100,
    step: Number(inputs['FB.STEP.SET']),
  };
  const fb = s.feedback;
  const p0 = Number(inputs['FB.POWER']) === 100 ? 100 : 20;
  const reset = Boolean(inputs['FB.RESET']);
  if ((reset && !fb.prevReset) || p0 !== fb.p0) s.feedback = newFeedback(p0);
  s.feedback.prevReset = reset;
  const f = s.feedback;
  const add = Boolean(inputs['FB.ADD']);
  if (add && !f.prevAdd) for (const c of f.cores) if (!c.tripped) c.inserted += s.ctl2.step;
  f.prevAdd = add;
  f.cores.forEach((run, i) => stepCore(FEEDBACK_CORES[i]!, run, f.p0, dt));
}

/** Power coefficient of the slow term at a power (% of rated), by linear interpolation between low (20 %) and full. */
const slowCoeff = (c: FeedbackCore, p: number) => c.slow.low + ((c.slow.full - c.slow.low) * Math.max(0, Math.min(1, (p - 20) / 80)));

function stepCore(c: FeedbackCore, run: CoreRun, p0: number, dt: number): void {
  const p = run.k.n * p0;
  run.pd += ((p - run.pd) * dt) / TAU_DOPPLER;
  run.ps += ((p - run.ps) * dt) / TAU_SLOW;
  if (!run.tripped && p > TRIP_PCT) run.tripped = true;
  const rho = coreRho(c, run, p0);
  stepKinetics(run.k, rho / 1e5, 0, dt, 0.01, c.params);
}

function coreRho(c: FeedbackCore, run: CoreRun, p0: number): number {
  // The slow term's coefficient is taken at the operating power (it changes sign with power in the 1986 core).
  const fb = c.doppler * (run.pd - p0) + slowCoeff(c, p0) * (run.ps - p0);
  return run.inserted + fb + (run.tripped ? TRIP_RHO : 0);
}

export function readSchool2(s: School2State, out: TagValues): void {
  const { insert, boron, type, power, flow } = s.ctl2;
  const worth = rodWorth(insert);
  const boronW = BORON_PCM_PER_PPM * boron;
  const net = EXCESS - worth - boronW;
  out['RODS.INSERT'] = insert * 100;
  out['RODS.WORTH'] = worth;
  out['RODS.DIFF'] = rodDiff(insert);
  out['RODS.BORON'] = boron;
  out['RODS.BORONW'] = -boronW;
  out['RODS.NET'] = net;
  out['RODS.CRIT'] = Math.abs(net) <= 25;
  out['RODS.SDM'] = ALL_RODS_WORTH + boronW - EXCESS;
  const f = s.feedback;
  out['FB.P0'] = f.p0;
  f.cores.forEach((run, i) => {
    const c = FEEDBACK_CORES[i]!;
    const id = c.id.toUpperCase();
    out[`FB.${id}.P`] = run.k.n * f.p0;
    out[`FB.${id}.RHO`] = coreRho(c, run, f.p0);
    out[`FB.${id}.TRIP`] = run.tripped;
  });
  const ch = CHANNELS[type]!;
  const r = channelState(ch, power, flow);
  out['CH.POWER'] = power * 100;
  out['CH.FLOW'] = flow * 100;
  out['CH.TIN'] = ch.tin;
  out['CH.TOUT'] = r.tout;
  out['CH.TSAT'] = r.tsat;
  out['CH.SUBCOOL'] = r.subcool;
  out['CH.QUALITY'] = r.quality * 100;
  out['CH.CLAD'] = r.clad;
  out['CH.FUEL'] = r.fuel;
  out['CH.MARGIN'] = r.margin;
  out['CH.CRISIS'] = r.crisis;
}
