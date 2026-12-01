/**
 * Reactor school benches for chapters 7–9 (C5 stage 3):
 *
 * - `droop`: both units on a small grid of their own. A load step pulls the
 *   frequency down; the turbine governors' droop (off, 5 % or 4 %) answers it;
 *   each unit's extra output needs its reactor's extra heat (efficiency).
 * - `xenon`: iodine, xenon, promethium and samarium after power changes, with
 *   the plants' own poison equations (Unit 1's data), run fast: one bench
 *   second is ten minutes. A reserve of reactivity shows when a restart is
 *   possible, and the iodine pit when it is not.
 * - `decay`: decay heat after a shutdown from long operation at full power
 *   (the plants' own decay-heat groups), as % and as MW for each unit, and
 *   what it would do to a body of water.
 */
import type { InputDef, InputValues, TagDef, TagValues } from '../engine/types';
import { decayHeatAfterShutdown, totalDecayHeat } from '../plants/pwr/sim/core/decayHeat';
import { equilibriumPoisons, samariumReactivity, stepPoisons, xenonReactivity, type PoisonState } from '../plants/pwr/sim/core/poisons';

const B = (bench: string, group: string) => `Bench: ${bench} · ${group}`;

// ---------------------------------------------------------------- droop

/** The two units on the bench grid: rating, efficiency (heat to electricity), output at the start. */
export const DROOP_UNITS = [
  { id: 'U1', label: 'Unit 1', rated: 1000, efficiency: 0.332, start: 800 },
  { id: 'U2', label: 'Unit 2', rated: 971, efficiency: 0.303, start: 780 },
] as const;
export const DROOP_F0 = 50;
/** Rotating energy of both units, MW·s (H × MVA). */
const EK = 4 * 1100 + 2 * 4 * 588;
/** Load damping: % load change per % frequency change. */
const DROOP_DAMPING = 1.5;
const GOV_TAU = 5;
const LOAD0 = DROOP_UNITS.reduce((a, u) => a + u.start, 0);

/** Steady frequency deviation (Hz) after a load step with a droop R (fraction; 0 = no governor action). */
export function droopSettle(stepMW: number, r: number): number {
  const governors = r > 0 ? DROOP_UNITS.reduce((a, u) => a + u.rated / r, 0) : 0;
  const damping = DROOP_DAMPING * LOAD0;
  return (-stepMW / (governors + damping)) * DROOP_F0;
}

// ---------------------------------------------------------------- xenon

/** Bench seconds to plant seconds: one bench second is ten minutes. */
export const XE_SPEED = 600;
/** Reactivity in hand for a restart in this bench (pcm): late in a fuel cycle. */
export const XE_RESERVE = 2000;

// ---------------------------------------------------------------- decay heat

export const DECAY_UNITS = [
  { label: 'Unit 1', mw: 3000 },
  { label: 'Unit 2', mw: 3200 },
] as const;
/** Water the bench heats: about a reactor coolant system's worth, t; and from what temperature to boiling. */
export const DECAY_WATER_T = 250;
const WATER_FROM = 60;
const CP = 4.2; // kJ/(kg·K)
const H_FG = 2257; // kJ/kg at 1 atm
/** The bench's decay-heat clock stops at 30 days. */
export const DECAY_MAX_S = 30 * 86400;

// ---------------------------------------------------------------- state

export interface School3State {
  droop: { f: number; out: number[]; prevReset: boolean };
  xenon: { p: PoisonState; hours: number; prevReset: boolean };
  decay: { seconds: number; prevReset: boolean };
  ctl3: { step: number; droop: number; xePower: number; xeRun: boolean; dhSpeed: number };
}

export function newSchool3(): School3State {
  return {
    droop: newDroop(),
    xenon: { p: equilibriumPoisons(1), hours: 0, prevReset: false },
    decay: { seconds: 0, prevReset: false },
    ctl3: { step: 0, droop: 5, xePower: 100, xeRun: true, dhSpeed: 60 },
  };
}

const newDroop = (): School3State['droop'] => ({ f: 1, out: DROOP_UNITS.map((u) => u.start), prevReset: false });

export const SCHOOL3_INPUTS: InputDef[] = [
  { id: 'CY.STEP.SET', label: 'Load change', group: 'Grid bench', kind: 'analog', unit: 'MW', min: -200, max: 200, step: 10, default: 0 },
  {
    id: 'CY.DROOP',
    label: 'Governor droop',
    group: 'Grid bench',
    kind: 'select',
    options: [
      { value: 0, label: 'Off' },
      { value: 5, label: '5 %' },
      { value: 4, label: '4 %' },
    ],
    default: 5,
  },
  { id: 'CY.RESET', label: 'Start again', group: 'Grid bench', kind: 'button', default: false },
  { id: 'XE.POWER.SET', label: 'Reactor power', group: 'Xenon bench', kind: 'analog', unit: '%', min: 0, max: 100, step: 5, default: 100 },
  { id: 'XE.RUN', label: 'Clock running (1 s = 10 min)', group: 'Xenon bench', kind: 'switch', default: true },
  { id: 'XE.RESET', label: 'Start again (steady at full power)', group: 'Xenon bench', kind: 'button', default: false },
  {
    id: 'DH.SPEED',
    label: 'Clock',
    group: 'Decay heat bench',
    kind: 'select',
    options: [
      { value: 1, label: '1 s = 1 s' },
      { value: 60, label: '1 s = 1 min' },
      { value: 3600, label: '1 s = 1 h' },
      { value: 86400, label: '1 s = 1 day' },
    ],
    default: 60,
  },
  { id: 'DH.RESET', label: 'Back to the moment of shutdown', group: 'Decay heat bench', kind: 'button', default: false },
];

export const SCHOOL3_TAGS: TagDef[] = [
  { id: 'CY.FREQ', label: 'Grid frequency', group: B('grid', 'frequency'), unit: 'Hz', precision: 3, min: 48, max: 52 },
  { id: 'CY.DEV', label: 'Frequency deviation', group: B('grid', 'frequency'), unit: 'Hz', precision: 3 },
  { id: 'CY.SETTLE', label: 'Where it will settle', group: B('grid', 'frequency'), unit: 'Hz', precision: 3 },
  { id: 'CY.LOAD', label: 'Load', group: B('grid', 'frequency'), unit: 'MW', precision: 0 },
  { id: 'CY.DROOPV', label: 'Droop', group: B('grid', 'frequency'), unit: '%', precision: 0 },
  ...DROOP_UNITS.flatMap((u) => [
    { id: `CY.${u.id}.MWE`, label: `${u.label}: electrical output`, group: B('grid', u.label), unit: 'MWe', precision: 1, min: 600, max: 1000 },
    { id: `CY.${u.id}.MWT`, label: `${u.label}: reactor heat needed`, group: B('grid', u.label), unit: 'MWt', precision: 0 },
  ]),
  { id: 'XE.HOURS', label: 'Bench time', group: B('xenon', 'clock'), unit: 'h', precision: 1 },
  { id: 'XE.POWER', label: 'Reactor power', group: B('xenon', 'clock'), unit: '%', precision: 0 },
  { id: 'XE.WORTH', label: 'Xenon', group: B('xenon', 'poisons'), unit: 'pcm', precision: 0, min: -6000, max: 0 },
  { id: 'XE.SM', label: 'Samarium', group: B('xenon', 'poisons'), unit: 'pcm', precision: 0, min: -1500, max: 0 },
  { id: 'XE.IODINE', label: 'Iodine (1 = full-power equilibrium)', group: B('xenon', 'poisons'), precision: 2, min: 0, max: 1.2 },
  { id: 'XE.RESERVE', label: 'Reactivity in hand for a restart', group: B('xenon', 'restart'), unit: 'pcm', precision: 0 },
  { id: 'XE.CANSTART', label: 'A restart is possible', group: B('xenon', 'restart') },
  { id: 'DH.TIME', label: 'Time since shutdown', group: B('decay', 'clock') },
  { id: 'DH.HOURS', label: 'Hours since shutdown', group: B('decay', 'clock'), unit: 'h', precision: 2 },
  { id: 'DH.PCT', label: 'Decay heat', group: B('decay', 'heat'), unit: '%', precision: 2, min: 0, max: 7 },
  ...DECAY_UNITS.map((u, i) => ({ id: `DH.MW${i + 1}`, label: `${u.label} (${u.mw} MW of heat at full power)`, group: B('decay', 'heat'), unit: 'MW', precision: 1 })),
  { id: 'DH.HEATUP', label: `Time to bring ${DECAY_WATER_T} t of water from ${WATER_FROM} °C to boiling (Unit 1)`, group: B('decay', 'water'), unit: 'min', precision: 0 },
  { id: 'DH.BOILOFF', label: `Time to boil it all away (Unit 1)`, group: B('decay', 'water'), unit: 'h', precision: 1 },
];

// ---------------------------------------------------------------- step and read

export function stepSchool3(s: School3State, inputs: Readonly<InputValues>, dt: number): void {
  s.ctl3 = {
    step: Number(inputs['CY.STEP.SET']),
    droop: Number(inputs['CY.DROOP']),
    xePower: Number(inputs['XE.POWER.SET']),
    xeRun: Boolean(inputs['XE.RUN']),
    dhSpeed: Number(inputs['DH.SPEED']) || 60,
  };
  // Grid: swing equation on both units' rotating energy, governors with a lag.
  const cy = s.droop;
  const reset = Boolean(inputs['CY.RESET']);
  if (reset && !cy.prevReset) s.droop = newDroop();
  s.droop.prevReset = reset;
  const d = s.droop;
  const r = s.ctl3.droop / 100;
  const load = (LOAD0 + s.ctl3.step) * (1 + DROOP_DAMPING * (d.f - 1));
  DROOP_UNITS.forEach((u, i) => {
    const target = Math.max(0, Math.min(u.rated, u.start + (r > 0 ? (-(d.f - 1) / r) * u.rated : 0)));
    d.out[i]! += ((target - d.out[i]!) * dt) / GOV_TAU;
  });
  const gen = d.out.reduce((a, x) => a + x, 0);
  d.f += ((gen - load) / (2 * EK)) * dt;

  // Xenon.
  const xe = s.xenon;
  const xr = Boolean(inputs['XE.RESET']);
  if (xr && !xe.prevReset) s.xenon = { p: equilibriumPoisons(1), hours: 0, prevReset: false };
  s.xenon.prevReset = xr;
  if (s.ctl3.xeRun) {
    stepPoisons(s.xenon.p, s.ctl3.xePower / 100, dt * XE_SPEED);
    s.xenon.hours += (dt * XE_SPEED) / 3600;
  }

  // Decay heat.
  const dh = s.decay;
  const dr = Boolean(inputs['DH.RESET']);
  if (dr && !dh.prevReset) dh.seconds = 0;
  dh.prevReset = dr;
  // The decay groups are good to about a month; the bench clock stops there.
  dh.seconds = Math.min(DECAY_MAX_S, dh.seconds + dt * s.ctl3.dhSpeed);
}

/** Decay heat as a fraction of full power, `seconds` after shutdown from long operation at full power. */
export const decayFraction = (seconds: number) => totalDecayHeat(decayHeatAfterShutdown(1, seconds));

function duration(s: number): string {
  if (s < 120) return `${Math.round(s)} s`;
  if (s < 7200) return `${Math.round(s / 60)} min`;
  if (s < 3 * 86400) return `${(s / 3600).toFixed(1)} h`;
  return `${(s / 86400).toFixed(1)} days`;
}

export function readSchool3(s: School3State, out: TagValues): void {
  const d = s.droop;
  const r = s.ctl3.droop / 100;
  out['CY.FREQ'] = d.f * DROOP_F0;
  out['CY.DEV'] = (d.f - 1) * DROOP_F0;
  out['CY.SETTLE'] = DROOP_F0 + droopSettle(s.ctl3.step, r);
  out['CY.LOAD'] = LOAD0 + s.ctl3.step;
  out['CY.DROOPV'] = s.ctl3.droop;
  DROOP_UNITS.forEach((u, i) => {
    out[`CY.${u.id}.MWE`] = d.out[i]!;
    out[`CY.${u.id}.MWT`] = d.out[i]! / u.efficiency;
  });
  const xe = s.xenon;
  const xw = xenonReactivity(xe.p);
  const sm = samariumReactivity(xe.p);
  out['XE.HOURS'] = xe.hours;
  out['XE.POWER'] = s.ctl3.xePower;
  out['XE.WORTH'] = xw;
  out['XE.SM'] = sm;
  out['XE.IODINE'] = xe.p.iodine / equilibriumPoisons(1).iodine;
  // What is left in hand once xenon above its full-power level is paid for.
  const reserve = XE_RESERVE + xw - xenonReactivity(equilibriumPoisons(1));
  out['XE.RESERVE'] = reserve;
  out['XE.CANSTART'] = reserve > 0;
  const t = s.decay.seconds;
  const frac = decayFraction(t);
  out['DH.TIME'] = duration(t);
  out['DH.HOURS'] = t / 3600;
  out['DH.PCT'] = frac * 100;
  DECAY_UNITS.forEach((u, i) => (out[`DH.MW${i + 1}`] = frac * u.mw));
  const p = frac * DECAY_UNITS[0].mw * 1000; // kW
  const m = DECAY_WATER_T * 1000;
  out['DH.HEATUP'] = (m * CP * (100 - WATER_FROM)) / p / 60;
  out['DH.BOILOFF'] = (m * H_FG) / p / 3600;
}
