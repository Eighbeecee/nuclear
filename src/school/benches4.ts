/**
 * Reactor school bench for chapter 12 (C6 stage 5): `burn`, a zero-dimensional
 * D–T plasma in Unit 3's vessel. Heat it, and see whether the alphas can
 * keep it hot on their own.
 *
 *   dW/dt = P_alpha + P_heat − P_brems − W / τE
 *
 * with Unit 3's own reactivity (Bosch–Hale), volume and profile peaking.
 * The confinement time falls as the heating rises (τE ∝ P^−0.69, as in the
 * IPB98 scaling): that is what lets an ignited plasma settle instead of
 * running away. Density and fuel mix are held; no helium ash.
 */
import type { InputDef, InputValues, TagDef, TagValues } from '../engine/types';
import { ALPHA_FRACTION, E_FUSION, PEAKING, VOLUME } from '../plants/fusion/sim/params';
import { bremsstrahlung, sigmaV, storedEnergy, temperature } from '../plants/fusion/sim/physics';

const B = (group: string) => `Bench: burn · ${group}`;

/** The bench's plasma starts (and is held no colder than) these, keV. */
export const BURN_T0 = 1;
const BURN_TMIN = 0.5;
/** Effective charge for bremsstrahlung (a little impurity). */
const ZEFF = 1.5;
/** Confinement degrades with heating: τE = τ₀ (P_REF / P)^0.69, P no lower than P_FLOOR. */
const P_REF = 100;
const P_FLOOR = 30;
const TAU_EXP = 0.69;

export interface School4State {
  burn: { W: number; n: number; prevReset: boolean };
  ctl4: { heat: number; n: number; tau0: number };
}

export function newSchool4(): School4State {
  return { burn: { W: storedEnergy(BURN_T0, 1), n: 1, prevReset: false }, ctl4: { heat: 0, n: 1, tau0: 1 } };
}

export const SCHOOL4_INPUTS: InputDef[] = [
  { id: 'FB.HEAT.SET', label: 'External heating', group: 'Burn bench', kind: 'analog', unit: 'MW', min: 0, max: 150, step: 5, default: 0 },
  { id: 'FB.DENS.SET', label: 'Density', group: 'Burn bench', kind: 'analog', unit: '10²⁰/m³', min: 0.4, max: 1.6, step: 0.05, precision: 2, default: 1 },
  { id: 'FB.TAU.SET', label: 'Confinement time at 100 MW (the machine)', group: 'Burn bench', kind: 'analog', unit: 's', min: 0.3, max: 3, step: 0.1, precision: 1, default: 1 },
  { id: 'FB.RESET', label: 'Start again (cold, 1 keV)', group: 'Burn bench', kind: 'button', default: false },
];

export const SCHOOL4_TAGS: TagDef[] = [
  { id: 'FB.T', label: 'Temperature', group: B('plasma'), unit: 'keV', precision: 1, min: 0, max: 50 },
  { id: 'FB.W', label: 'Stored energy', group: B('plasma'), unit: 'MJ', precision: 0 },
  { id: 'FB.TAU', label: 'Confinement time now', group: B('plasma'), unit: 's', precision: 2 },
  { id: 'FB.TRIPLE', label: 'Triple product n·T·τE', group: B('plasma'), unit: '10²⁰ keV·s/m³', precision: 1, min: 0, max: 60 },
  { id: 'FB.PFUS', label: 'Fusion power', group: B('power'), unit: 'MW', precision: 0, min: 0, max: 3000 },
  { id: 'FB.PALPHA', label: 'Alpha heating (a fifth of it)', group: B('power'), unit: 'MW', precision: 0, min: 0, max: 600 },
  { id: 'FB.PHEAT', label: 'External heating', group: B('power'), unit: 'MW', precision: 0, min: 0, max: 150 },
  { id: 'FB.PCOND', label: 'Lost by conduction (W / τE)', group: B('power'), unit: 'MW', precision: 0 },
  { id: 'FB.PBREM', label: 'Lost as X-rays (bremsstrahlung)', group: B('power'), unit: 'MW', precision: 0 },
  { id: 'FB.Q', label: 'Gain Q (fusion / heating)', group: B('power'), precision: 1 },
  { id: 'FB.IGNITED', label: 'Ignited: the alphas alone hold it hot', group: B('power') },
];

/** D–T fusion power at density n (10²⁰/m³, a 50:50 mix) and temperature T (keV), MW. */
export const burnPower = (n: number, T: number): number => ((n * 1e20) ** 2 * 0.25 * sigmaV(T) * PEAKING * VOLUME * E_FUSION) / 1e6;

/** Confinement time for a total heating power (alpha + external), s. */
export const burnTau = (tau0: number, pIn: number): number => tau0 * (P_REF / Math.max(P_FLOOR, pIn)) ** TAU_EXP;

function balance(s: School4State) {
  const { n, W } = s.burn;
  const T = temperature(W, n);
  const pfus = burnPower(n, T);
  const palpha = pfus * ALPHA_FRACTION;
  const tau = burnTau(s.ctl4.tau0, palpha + s.ctl4.heat);
  return { T, pfus, palpha, tau, pcond: W / tau, pbrem: bremsstrahlung(n, T, ZEFF) };
}

export function stepSchool4(s: School4State, inputs: Readonly<InputValues>, dt: number): void {
  s.ctl4 = { heat: Number(inputs['FB.HEAT.SET']) || 0, n: Number(inputs['FB.DENS.SET']) || 1, tau0: Number(inputs['FB.TAU.SET']) || 1 };
  const reset = Boolean(inputs['FB.RESET']);
  if (reset && !s.burn.prevReset) s.burn.W = storedEnergy(BURN_T0, s.ctl4.n);
  s.burn.prevReset = reset;
  // A density change keeps the temperature (fuel puffed in at the plasma's temperature).
  if (s.ctl4.n !== s.burn.n) {
    s.burn.W = storedEnergy(temperature(s.burn.W, s.burn.n), s.ctl4.n);
    s.burn.n = s.ctl4.n;
  }
  const b = balance(s);
  s.burn.W = Math.max(storedEnergy(BURN_TMIN, s.burn.n), s.burn.W + (b.palpha + s.ctl4.heat - b.pbrem - b.pcond) * dt);
}

export function readSchool4(s: School4State, out: TagValues): void {
  const b = balance(s);
  out['FB.T'] = b.T;
  out['FB.W'] = s.burn.W;
  out['FB.TAU'] = b.tau;
  out['FB.TRIPLE'] = s.burn.n * b.T * b.tau;
  out['FB.PFUS'] = b.pfus;
  out['FB.PALPHA'] = b.palpha;
  out['FB.PHEAT'] = s.ctl4.heat;
  out['FB.PCOND'] = b.pcond;
  out['FB.PBREM'] = b.pbrem;
  out['FB.Q'] = s.ctl4.heat > 0 ? b.pfus / s.ctl4.heat : b.pfus > 1 ? Infinity : 0;
  // Within 2 %: a burn settled with the heating off sits exactly on the balance.
  out['FB.IGNITED'] = b.T > 5 && b.palpha >= 0.98 * (b.pcond + b.pbrem);
}
