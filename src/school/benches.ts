/**
 * Reactor school benches (C5): small simulations, each showing one idea,
 * run in the worker like a plant so the shell's controls and trends work on
 * them. They use the plants' own physics where it applies:
 *
 * - `chain`: a neutron population, generation by generation, with a
 *   multiplication factor k and an optional source (subcritical
 *   multiplication).
 * - `moderation`: how k answers losing coolant to steam in Unit 1's
 *   water-moderated lattice and in Unit 2's graphite one (both cores), from
 *   the plants' void effects.
 * - `kinetics`: point kinetics with six delayed groups (the plants' solver
 *   and data, Unit 1's or Unit 2's β), with the delayed neutrons switchable
 *   off to show why a reactor can be controlled at all.
 *
 * All benches step together; the reading view shows the one its chapter uses.
 */
import { newSchool4, readSchool4, SCHOOL4_INPUTS, SCHOOL4_TAGS, stepSchool4, type School4State } from './benches4';
import type { InputDef, InputValues, PlantModel, TagDef, TagValues } from '../engine/types';
import { DEFAULT_KINETICS, inhourOmega, kineticsEquilibrium, stepKinetics, type KineticsParams, type KineticsState } from '../plants/pwr/sim/core/kinetics';
import { BETA_EFF as RBMK_BETA, BETA_I as RBMK_BETA_I, DELAYED_LAMBDA as RBMK_LAMBDA, LAMBDA_PROMPT as RBMK_GEN_TIME } from '../plants/rbmk/sim/params';
import { DESIGNS } from '../plants/rbmk/sim/params';
import { newSchool2, readSchool2, SCHOOL2_INPUTS, SCHOOL2_TAGS, stepSchool2, type School2State } from './benches2';
import { newSchool3, readSchool3, SCHOOL3_INPUTS, SCHOOL3_TAGS, stepSchool3, type School3State } from './benches3';

export const SCHOOL_MODEL_ID = 'school-benches';

/** Seconds of simulated time per neutron generation on the chain bench (slowed down so it can be watched). */
export const CHAIN_GENERATION = 1;
/** Neutrons the chain bench's source adds each generation. */
export const CHAIN_SOURCE = 100;
const CHAIN_START = 1000;
const CHAIN_MAX = 1e12;

/** Unit 1's full-voiding reactivity in this course (Δk): water is its moderator. */
export const PWR_VOID_DK = -0.15;

const UNIT2_KINETICS: KineticsParams = { beta: RBMK_BETA, betaI: RBMK_BETA_I, lambdaI: RBMK_LAMBDA, genTime: RBMK_GEN_TIME };
const kineticsFor = (fuel: number): KineticsParams => (fuel === 1 ? UNIT2_KINETICS : DEFAULT_KINETICS);
/** Above this relative power the kinetics bench stops: the point of the lesson has been made. */
const KIN_MAX = 1e6;

export interface SchoolState extends Partial<School2State>, Partial<School3State>, Partial<School4State> {
  /** The controls as of the last step (`read` has no inputs of its own). */
  ctl: { k: number; void: number; rho: number };
  chain: { n: number; gen: number; timer: number; prevReset: boolean };
  kin: { k: KineticsState; fuel: number; delayed: boolean; runaway: boolean; prevReset: boolean };
}

const B = (bench: string, group: string) => `Bench: ${bench} · ${group}`;

export const SCHOOL_TAGS: TagDef[] = [
  { id: 'CHAIN.N', label: 'Neutrons in this generation', group: B('chain', 'population'), precision: 0, min: 0, max: 1e5 },
  { id: 'CHAIN.GEN', label: 'Generation', group: B('chain', 'population'), precision: 0 },
  { id: 'CHAIN.K', label: 'Multiplication factor k', group: B('chain', 'population'), precision: 3, min: 0.8, max: 1.2 },
  { id: 'CHAIN.RHO', label: 'Reactivity ρ = (k − 1)/k', group: B('chain', 'population'), unit: 'pcm', precision: 0, min: -20000, max: 20000 },
  { id: 'CHAIN.SETTLE', label: 'Where a source would hold it (S / (1 − k))', group: B('chain', 'population'), precision: 0 },
  { id: 'MOD.VOID', label: 'Steam in the coolant (void)', group: B('moderation', 'coolant'), unit: '%', precision: 0, min: 0, max: 100 },
  { id: 'MOD.RHO.PWR', label: 'Unit 1: reactivity from the steam', group: B('moderation', 'Unit 1'), unit: 'pcm', precision: 0, min: -15000, max: 3000 },
  { id: 'MOD.RHO.RBMK86', label: 'Unit 2, 1986 core: reactivity from the steam', group: B('moderation', 'Unit 2'), unit: 'pcm', precision: 0, min: -15000, max: 3000 },
  { id: 'MOD.RHO.RBMKUP', label: 'Unit 2, upgraded core: reactivity from the steam', group: B('moderation', 'Unit 2'), unit: 'pcm', precision: 0, min: -15000, max: 3000 },
  { id: 'MOD.BETA.PWR', label: 'Unit 1: in units of β', group: B('moderation', 'Unit 1'), unit: 'β', precision: 1 },
  { id: 'MOD.BETA.RBMK86', label: 'Unit 2, 1986 core: in units of β', group: B('moderation', 'Unit 2'), unit: 'β', precision: 1 },
  { id: 'MOD.BETA.RBMKUP', label: 'Unit 2, upgraded core: in units of β', group: B('moderation', 'Unit 2'), unit: 'β', precision: 1 },
  { id: 'KIN.N', label: 'Relative power', group: B('kinetics', 'power'), precision: 3, min: 1e-3, max: 1e6, log: true },
  { id: 'KIN.RHO', label: 'Reactivity', group: B('kinetics', 'power'), unit: 'pcm', precision: 0, min: -1000, max: 1000 },
  { id: 'KIN.DOLLARS', label: 'Reactivity in dollars (ρ / β)', group: B('kinetics', 'power'), unit: '$', precision: 2, min: -2, max: 2 },
  { id: 'KIN.BETA', label: 'Delayed-neutron fraction β', group: B('kinetics', 'power'), unit: 'pcm', precision: 0 },
  { id: 'KIN.PERIOD', label: 'Stable period', group: B('kinetics', 'power'), unit: 's', precision: 1 },
  { id: 'KIN.SUR', label: 'Startup rate', group: B('kinetics', 'power'), unit: 'DPM', precision: 2, min: -1, max: 5 },
  { id: 'KIN.PROMPT', label: 'Prompt critical (ρ ≥ β)', group: B('kinetics', 'power') },
  { id: 'KIN.RUNAWAY', label: 'Runaway: the bench stopped', group: B('kinetics', 'power') },
];

export const SCHOOL_INPUTS: InputDef[] = [
  { id: 'CHAIN.K.SET', label: 'Multiplication factor k', group: 'Chain bench', kind: 'analog', min: 0.8, max: 1.2, step: 0.005, precision: 3, default: 1 },
  { id: 'CHAIN.SOURCE', label: 'Neutron source', group: 'Chain bench', kind: 'switch', default: false },
  { id: 'CHAIN.RESET', label: 'Start again (1000 neutrons)', group: 'Chain bench', kind: 'button', default: false },
  { id: 'MOD.VOID.SET', label: 'Steam in the coolant', group: 'Moderation bench', kind: 'analog', unit: '%', min: 0, max: 100, step: 1, default: 0 },
  { id: 'KIN.RHO.SET', label: 'Reactivity', group: 'Kinetics bench', kind: 'analog', unit: 'pcm', min: -1000, max: 1000, step: 5, default: 0 },
  {
    id: 'KIN.FUEL',
    label: 'Fuel',
    group: 'Kinetics bench',
    kind: 'select',
    options: [
      { value: 0, label: 'Unit 1 (β 650 pcm)', short: '1' },
      { value: 1, label: 'Unit 2 (β 480 pcm)', short: '2' },
    ],
    default: 0,
  },
  { id: 'KIN.DELAYED', label: 'Delayed neutrons', group: 'Kinetics bench', kind: 'switch', default: true },
  { id: 'KIN.RESET', label: 'Start again at 100 %', group: 'Kinetics bench', kind: 'button', default: false },
];

/** Reactivity of a multiplication factor, pcm. */
export const rhoPcm = (k: number) => ((k - 1) / k) * 1e5;

/** Reactivity from a void fraction (0–1) in each lattice, Δk. */
export function voidReactivity(v: number): { pwr: number; rbmk86: number; rbmkUp: number } {
  return { pwr: PWR_VOID_DK * v, rbmk86: DESIGNS['1986'].voidCoeff * v, rbmkUp: DESIGNS.upgrade.voidCoeff * v };
}

/** The stable period for a reactivity (Δk/k), s; Infinity at or near zero. */
export function stablePeriod(rho: number, p: KineticsParams): number {
  if (Math.abs(rho) < 1e-7) return Infinity;
  const w = inhourOmega(rho, p);
  return w === 0 ? Infinity : 1 / w;
}

function newState(): SchoolState {
  return {
    ctl: { k: 1, void: 0, rho: 0 },
    chain: { n: CHAIN_START, gen: 0, timer: 0, prevReset: false },
    kin: { k: kineticsEquilibrium(1), fuel: 0, delayed: true, runaway: false, prevReset: false },
    ...newSchool2(),
    ...newSchool3(),
    ...newSchool4(),
  };
}

export function createSchoolModel(): PlantModel<SchoolState> {
  return {
    id: SCHOOL_MODEL_ID,
    name: 'Reactor school',
    dt: 0.05,
    tags: [...SCHOOL_TAGS, ...SCHOOL2_TAGS, ...SCHOOL3_TAGS, ...SCHOOL4_TAGS],
    inputs: [...SCHOOL_INPUTS, ...SCHOOL2_INPUTS, ...SCHOOL3_INPUTS, ...SCHOOL4_INPUTS],
    initialConditions: ['cold-shutdown'],
    defaultInitialCondition: 'cold-shutdown',
    init: () => newState(),
    step(s, inputs, dt) {
      s.ctl = { k: Number(inputs['CHAIN.K.SET']), void: Number(inputs['MOD.VOID.SET']) / 100, rho: Number(inputs['KIN.RHO.SET']) / 1e5 };
      stepChain(s, inputs, dt);
      stepKin(s, inputs, dt);
      // Saves from before stage 2 lack these benches.
      if (!s.feedback || !s.ctl2) Object.assign(s, newSchool2());
      stepSchool2(s as SchoolState & School2State, inputs, dt);
      if (!s.droop || !s.xenon || !s.decay || !s.ctl3) Object.assign(s, newSchool3());
      stepSchool3(s as SchoolState & School3State, inputs, dt);
      if (!s.burn || !s.ctl4) Object.assign(s, newSchool4());
      stepSchool4(s as SchoolState & School4State, inputs, dt);
    },
    read(s, out) {
      readSchool(s, out);
      readSchool2((s.feedback && s.ctl2 ? s : { ...s, ...newSchool2() }) as School2State, out);
      readSchool3((s.droop && s.xenon && s.decay && s.ctl3 ? s : { ...s, ...newSchool3() }) as School3State, out);
      readSchool4((s.burn && s.ctl4 ? s : { ...s, ...newSchool4() }) as School4State, out);
    },
    command(s, _inputs, name) {
      if (name === 'chain.reset') return void (s.chain = newState().chain);
      if (name === 'kin.reset') return void (s.kin = { ...newState().kin, fuel: s.kin.fuel });
      throw new Error(`Unknown command: ${name}`);
    },
    extras: () => ({ benches: ['chain', 'moderation', 'kinetics', 'rods', 'feedback', 'channel', 'droop', 'xenon', 'decay', 'burn'] }),
  };
}

function stepChain(s: SchoolState, inputs: Readonly<InputValues>, dt: number): void {
  const c = s.chain;
  const reset = Boolean(inputs['CHAIN.RESET']);
  if (reset && !c.prevReset) {
    c.n = CHAIN_START;
    c.gen = 0;
    c.timer = 0;
  }
  c.prevReset = reset;
  c.timer += dt;
  if (c.timer + 1e-9 < CHAIN_GENERATION) return;
  c.timer -= CHAIN_GENERATION;
  const k = Number(inputs['CHAIN.K.SET']);
  c.n = Math.min(CHAIN_MAX, k * c.n + (inputs['CHAIN.SOURCE'] ? CHAIN_SOURCE : 0));
  // Whole neutrons: a small population can die out.
  c.n = c.n < 1 ? 0 : c.n;
  c.gen++;
}

function stepKin(s: SchoolState, inputs: Readonly<InputValues>, dt: number): void {
  const st = s.kin;
  const reset = Boolean(inputs['KIN.RESET']);
  const fuel = Number(inputs['KIN.FUEL']) === 1 ? 1 : 0;
  const delayed = Boolean(inputs['KIN.DELAYED']);
  const p = kineticsFor(fuel);
  if ((reset && !st.prevReset) || fuel !== st.fuel || delayed !== st.delayed) {
    st.k = kineticsEquilibrium(1, p);
    st.runaway = false;
  }
  st.prevReset = reset;
  st.fuel = fuel;
  st.delayed = delayed;
  if (st.runaway) return;
  const rho = Number(inputs['KIN.RHO.SET']) / 1e5;
  if (delayed) {
    stepKinetics(st.k, rho, 0, dt, 0.01, p);
  } else {
    // Prompt neutrons only: the population grows on the prompt generation time alone.
    st.k.n *= Math.exp(Math.max(-50, Math.min(50, (rho * dt) / p.genTime)));
  }
  if (st.k.n > KIN_MAX) {
    st.k.n = KIN_MAX;
    st.runaway = true;
  }
}

export function readSchool(s: SchoolState, out: TagValues): void {
  const { k, void: v, rho } = s.ctl;
  out['CHAIN.N'] = s.chain.n;
  out['CHAIN.GEN'] = s.chain.gen;
  out['CHAIN.K'] = k;
  out['CHAIN.RHO'] = rhoPcm(k);
  out['CHAIN.SETTLE'] = k < 1 ? CHAIN_SOURCE / (1 - k) : Infinity;
  const r = voidReactivity(v);
  out['MOD.VOID'] = v * 100;
  out['MOD.RHO.PWR'] = r.pwr * 1e5;
  out['MOD.RHO.RBMK86'] = r.rbmk86 * 1e5;
  out['MOD.RHO.RBMKUP'] = r.rbmkUp * 1e5;
  out['MOD.BETA.PWR'] = r.pwr / DEFAULT_KINETICS.beta;
  out['MOD.BETA.RBMK86'] = r.rbmk86 / RBMK_BETA;
  out['MOD.BETA.RBMKUP'] = r.rbmkUp / RBMK_BETA;
  const kin = s.kin;
  const p = kineticsFor(kin.fuel);
  out['KIN.N'] = kin.k.n;
  out['KIN.RUNAWAY'] = kin.runaway;
  out['KIN.RHO'] = rho * 1e5;
  out['KIN.BETA'] = p.beta * 1e5;
  out['KIN.DOLLARS'] = rho / p.beta;
  const T = kin.delayed ? stablePeriod(rho, p) : rho === 0 ? Infinity : p.genTime / rho;
  out['KIN.PERIOD'] = T;
  out['KIN.SUR'] = Number.isFinite(T) ? 26.06 / T : 0;
  out['KIN.PROMPT'] = rho >= p.beta;
}
