/**
 * Unit 3's plasma (C6 stage 1): a zero-dimensional burning plasma with its
 * operating limits, disruptions and mitigation, the current-drive budget and
 * vertical position control. Steps at the plant's 0.05 s, with 5 ms sub-steps
 * for the vertical instability.
 */
import type { InputValues, StepContext } from '../../../engine/types';
import type { AnnunciatorState } from '../../../control/annunciator';
import { newGameState } from '../../../sim/game/game';
import type { GameState } from '../../../sim/game/types';
import type { ProcState } from '../../../sim/procedures/runtime';
import { newBalance, type BalanceState } from './balance';
import { newMachine, type MachineState } from './machine';
import * as P from './params';
import { approach, betaN, nextRandom, randomValue, bootstrap, bremsstrahlung, greenwald, lhThreshold, lineRadiation, q95, sigmaV, storedEnergy, tauE98, temperature } from './physics';

export type Mode = 'none' | 'L' | 'H';

export interface Disruption {
  /** Plant time, s, the plasma current at the time (MA), and whether it was mitigated. */
  time: number;
  ip: number;
  mitigated: boolean;
  cause: string;
}

export interface FusionState {
  time: number;
  mode: Mode;
  /** Stored energy, MJ; electron density, 10²⁰ m⁻³; plasma current, MA. */
  W: number;
  n: number;
  ip: number;
  /** Tritium fraction of the fuel ions, helium ash and impurity fractions of the electrons. */
  fT: number;
  fHe: number;
  fImp: number;
  /** Vertical position, m. */
  z: number;
  /** Solenoid flux left, Wb. */
  flux: number;
  /** Highest current this plasma has reached, MA (a soft landing needs a plasma that was ramped up). */
  peakIp: number;
  /** Controller states: density (fuelling, 10²² /s) and burn (density setpoint). */
  ctl: { fuel: number; densInt: number; burnInt: number };
  /** Disruptivity index smoothed over a second (the predictor). */
  disruptivity: number;
  /** Seconds the radiated power has exceeded the heating (radiative collapse). */
  collapse: number;
  /** First-wall life used, %. */
  wallUsed: number;
  lastDisruption: Disruption | null;
  disruptions: number;
  /** The machine is wrecked: the run ends (the end-of-run screen). */
  damaged: string;
  /** The machine around the plasma: magnets, cryoplant, heating units, divertor, protection. */
  m: MachineState;
  /** The balance of plant: fuel cycle, blanket and helium, turbine-generator (stage 3). */
  b: BalanceState;
  /** The game layer (scenarios, tutorials, faults, grid mode, advisor), the annunciator, procedure placekeeping (stage 4). */
  game: GameState;
  ann?: AnnunciatorState;
  procs?: ProcState;
  /** Which protections are armed, from the last step's switches (for the alarms). */
  armed?: { spi: boolean; qp: boolean; vs: boolean };
  /** Grid auto-dispatch's trim on the burn setpoint, MW of fusion. */
  dispatchTrim?: number;
  /** Pseudo-random state for vertical disturbances (deterministic). */
  rng: number;
  notices: Record<string, boolean>;
  /** Derived each step, for the readouts. */
  d: Derived;
}

export interface Derived {
  T: number;
  pfus: number;
  palpha: number;
  paux: number;
  pohm: number;
  prad: number;
  ploss: number;
  pthr: number;
  tauE: number;
  q95: number;
  betaN: number;
  greenwald: number;
  ibs: number;
  icd: number;
  vloop: number;
  zeff: number;
  q: number;
  limits: { density: number; beta: number; q: number; radiation: number; vertical: number };
}

const emptyDerived = (): Derived => ({
  T: 0, pfus: 0, palpha: 0, paux: 0, pohm: 0, prad: 0, ploss: 0, pthr: 0, tauE: 0, q95: 99, betaN: 0, greenwald: 0, ibs: 0, icd: 0, vloop: 0, zeff: 1, q: 0,
  limits: { density: 0, beta: 0, q: 0, radiation: 0, vertical: 0 },
});

export function noPlasma(): FusionState {
  return {
    time: 0, mode: 'none', W: 0, n: 0, ip: 0, fT: 0, fHe: 0, fImp: P.IMP_INTRINSIC, z: 0, flux: P.FLUX_MAX, peakIp: 0,
    ctl: { fuel: 0, densInt: 0, burnInt: 0 }, disruptivity: 0, collapse: 0, wallUsed: 0, lastDisruption: null, disruptions: 0, damaged: '', rng: 12345, notices: {}, d: emptyDerived(), m: newMachine(true), b: newBalance(false), game: newGameState(),
  };
}

// ---------------------------------------------------------------- inputs

export const DENS_MANUAL = 0;
export const DENS_AUTO = 1;
export const DENS_BURN = 2;

const num = (inputs: Readonly<InputValues>, id: string) => Number(inputs[id] ?? 0);

/** Mean ion mass of the fuel. */
const ionMass = (fT: number) => 2 + fT;

/** The tritium fraction fed to the plasma: what is asked for, while the store can supply it. */
export function tritiumFeed(s: FusionState, inputs: Readonly<InputValues>): number {
  const asked = Math.max(0, Math.min(0.6, num(inputs, 'FUEL.TFRAC') / 100));
  return !s.b || s.b.fuel.store > P.T_STORE_MIN ? asked : 0;
}

// ---------------------------------------------------------------- step

export function stepPlasma(s: FusionState, inputs: Readonly<InputValues>, dt: number, ctx: StepContext): void {
  s.time += dt;
  const say = (text: string) => ctx.emit({ kind: 'message', text });
  const notice = (key: string, active: boolean, text: string) => {
    if (active && !s.notices[key]) say(text);
    s.notices[key] = active;
  };
  if (s.damaged) return;

  // What the heating units actually deliver (stage 2: units trip, or are switched off).
  const ecrh = s.m.heat.ecrh;
  const paux = ecrh + s.m.heat.nbiP;
  const fieldReady = s.m.mag.B >= P.FIELD_READY * P.B0;

  // ---- No plasma: the solenoid recharges; breakdown when asked and ready.
  if (s.mode === 'none') {
    s.flux = Math.min(P.FLUX_MAX, s.flux + P.FLUX_RECHARGE * dt);
    s.d = emptyDerived();
    if (inputs['PLASMA.BREAKDOWN']) {
      const ready = fieldReady && ecrh >= P.BREAKDOWN_ECRH && s.flux >= P.BREAKDOWN_FLUX;
      notice('breakdown', !ready, `Breakdown refused: needs the toroidal field at ${P.B0} T, ${P.BREAKDOWN_ECRH} MW of ECRH delivered and ${P.BREAKDOWN_FLUX} Wb of solenoid flux`);
      if (ready) {
        Object.assign(s, { mode: 'L' as Mode, ip: 0.5, peakIp: 0.5, n: P.BREAKDOWN_DENSITY, fT: 0, fHe: 0, z: 0, collapse: 0, disruptivity: 0 });
        s.W = storedEnergy(0.3, s.n);
        s.ctl = { fuel: 0, densInt: 0, burnInt: 0 };
        s.flux -= P.L_PLASMA * 0.5e6;
        say('Breakdown: plasma formed at 0.5 MA');
      }
    }
    return;
  }

  // ---- Current: ramps toward its setpoint while the solenoid has flux to drive it.
  const T = temperature(s.W, s.n);
  const zeff = 1 + s.fImp * (P.IMP_Z ** 2 - P.IMP_Z) + 2 * s.fHe;
  const ibs = bootstrap(s.W, s.ip);
  const icd = (P.CD_EFFICIENCY * paux) / (Math.max(s.n, 0.1) * P.R0);
  const iNi = Math.min(ibs + icd, s.ip * 1.2);
  const rp = (P.R_PLASMA_10KEV * zeff * 10) / Math.max(T, 0.05);
  const iInd = s.ip - iNi;
  const vRes = rp * iInd * 1e6;
  const ipSet = Math.max(0, num(inputs, 'IP.SP'));
  const rate = Math.max(0.01, num(inputs, 'IP.RATE'));
  let dIp: number;
  if (s.flux > 0 || iInd < 0) dIp = Math.max(-rate * dt, Math.min(rate * dt, ipSet - s.ip));
  else dIp = (-(s.ip - iNi) / P.TAU_LR) * dt; // no flux left: the current relaxes to what the plasma drives itself
  const dFlux = P.L_PLASMA * dIp * 1e6 + (s.flux > 0 || iInd < 0 ? vRes * dt : 0);
  s.flux = Math.min(P.FLUX_MAX, s.flux - dFlux);
  s.ip = Math.max(0, s.ip + dIp);
  s.peakIp = Math.max(s.peakIp, s.ip);
  notice('flux', s.flux <= 0, 'Solenoid flux exhausted: the plasma current can no longer be held; it falls to the non-inductive current');
  const pohm = Math.max(0, rp * iInd * iInd * 1e12) / 1e6;

  // ---- Particles: fuelling (by hand, density or burn control), pumping, helium ash and impurities.
  const pump = Math.max(0.2, num(inputs, 'PUMP.SPEED') / 100);
  const tauP = (s.mode === 'H' ? P.TAU_P_H : P.TAU_P_L) / pump;
  const nG = greenwald(s.ip);
  const mode = num(inputs, 'DENS.MODE');
  // Ramping down, the controllers guard against the limit where the current will be one particle time from now:
  // the pumps cannot take the density out faster than that.
  const ipAhead = ipSet < s.ip ? Math.max(ipSet, s.ip - rate * tauP) : s.ip;
  const nGAhead = greenwald(ipAhead);
  const pfusNow = s.d.pfus;
  // The controllers see the interferometer's density (a fault can make it read low).
  const nMeas = s.n * (s.game?.faults['DENS_LOW'] ? 0.85 : 1);
  let nSet = num(inputs, 'DENS.SP');
  if (mode === DENS_BURN) {
    // Burn control: an outer loop sets the density to hold fusion power, within a guard below the Greenwald limit.
    const guard = P.BURN_DENSITY_GUARD * nGAhead;
    const err = (num(inputs, 'BURN.SP') - pfusNow) / P.PFUS_RATED;
    // Slow on purpose: pushing density faster than the plasma heats cools it, and below about 10 keV more density burns less.
    s.ctl.burnInt = Math.max(0, Math.min(guard, s.ctl.burnInt + 0.015 * err * dt));
    nSet = Math.max(0, Math.min(guard, s.ctl.burnInt + 0.1 * err));
  } else {
    s.ctl.burnInt = nMeas;
    // Density control keeps clear of the limit, which moves with the current (it follows the current up and down).
    nSet = Math.min(nSet, P.DENSITY_GUARD * nGAhead);
  }
  if (mode === DENS_MANUAL) s.ctl.fuel = Math.max(0, num(inputs, 'FUEL.RATE'));
  else {
    const err = nSet - nMeas;
    s.ctl.densInt = Math.max(0, Math.min(4, s.ctl.densInt + 0.5 * err * dt));
    s.ctl.fuel = Math.max(0, Math.min(4, s.ctl.densInt + 2 * err + (s.n * P.VOLUME * 1e20) / tauP / 1e22));
  }
  const N = s.n * 1e20 * P.VOLUME;
  const dN = (s.ctl.fuel * 1e22 - N / tauP) * dt;
  s.n = Math.max(0.01, (N + dN) / (1e20 * P.VOLUME));
  // Fuel mix follows the injected mix.
  s.fT += ((tritiumFeed(s, inputs) - s.fT) * dt) / Math.max(tauP, 1);
  // Seeding.
  const seed = Math.max(0, Math.min(1, num(inputs, 'SEED.RATE') / 100));
  s.fImp += ((P.IMP_INTRINSIC + P.IMP_SEED_MAX * seed - s.fImp) * dt) / P.IMP_TAU;

  // ---- Fusion and the power balance.
  const fuelFrac = Math.max(0, 1 - 2 * s.fHe - P.IMP_Z * s.fImp);
  const nFuel = s.n * fuelFrac;
  const rate1 = (nFuel * 1e20) ** 2 * s.fT * (1 - s.fT) * sigmaV(T) * P.PEAKING * P.VOLUME; // reactions /s
  const pfus = (rate1 * P.E_FUSION) / 1e6;
  const palpha = pfus * P.ALPHA_FRACTION;
  const prad = bremsstrahlung(s.n, T, zeff) + lineRadiation(s.n, T, s.fImp);
  const pheat = palpha + paux + pohm;
  const ploss = Math.max(0.5, pheat - prad);
  const M = ionMass(s.fT);
  const pthr = lhThreshold(s.n, M);
  if (s.mode === 'L' && ploss > pthr) {
    s.mode = 'H';
    say(`L–H transition: H-mode at ${ploss.toFixed(0)} MW across the edge (threshold ${pthr.toFixed(0)} MW)`);
  } else if (s.mode === 'H' && ploss < P.HL_FRACTION * pthr) {
    s.mode = 'L';
    say('H–L back-transition: confinement falls back to L-mode');
  }
  const rmp = inputs['ELM.RMP'] ? P.RMP_CONFINEMENT : 1;
  const tauE = tauE98(s.ip, s.n, ploss, M) * (s.mode === 'H' ? P.H_FACTOR_H * rmp : P.H_FACTOR_L);
  s.W = Math.max(0.01, s.W + (pheat - prad - s.W / tauE) * dt);
  // Helium ash: one per reaction, pumped with the helium confinement time.
  const tauHe = (P.TAU_HE_RATIO * tauE) / pump;
  s.fHe = Math.max(0, s.fHe + (rate1 / N - s.fHe / tauHe) * dt);
  s.collapse = prad > pheat ? s.collapse + dt : Math.max(0, s.collapse - dt);

  // ---- Vertical position: unstable, held by the position controller (5 ms sub-steps).
  const vsAuto = Boolean(inputs['VS.AUTO']);
  for (let k = 0; k < 10; k++) {
    s.rng = nextRandom(s.rng);
    const kick = ((randomValue(s.rng) - 0.5) * 0.02 * (s.mode === 'H' ? 2 : 1)) / 10;
    const u = vsAuto ? Math.max(-P.VS_MAX_RATE, Math.min(P.VS_MAX_RATE, -P.VS_GAIN * s.z)) : 0;
    s.z += (P.VS_GROWTH * s.z + u) * (dt / 10) + kick * 0.05;
  }

  // ---- Limits and the disruption predictor.
  const q = q95(s.ip);
  const bN = betaN(s.W, s.ip);
  const limits = {
    // Below 1 MA the plasma is ending: its density falls only as fast as it is pumped, behind the falling limit.
    density: s.ip > 1 ? approach(s.n / nG, P.DENSITY_WARN, P.GREENWALD_LIMIT) : 0,
    beta: approach(bN, P.BETA_N_WARN, P.BETA_N_LIMIT),
    q: s.ip > 1 ? approach(-q, -P.Q95_WARN, -P.Q95_LIMIT) : 0,
    radiation: approach(prad / Math.max(pheat, 0.1), 0.75, 1),
    vertical: approach(Math.abs(s.z), 0.03, P.VDE_LIMIT),
  };
  const worst = Math.max(...Object.values(limits));
  s.disruptivity += ((worst - s.disruptivity) * dt) / 0.5;
  s.d = { T, pfus, palpha, paux, pohm, prad, ploss, pthr, tauE, q95: q, betaN: bN, greenwald: nG, ibs, icd, vloop: vRes, zeff, q: paux > 0 ? pfus / paux : 0, limits };

  // ---- Mitigation and disruptions.
  const armed = Boolean(inputs['SPI.ARMED']);
  let cause = '';
  if (Math.abs(s.z) > P.VDE_LIMIT) cause = 'vertical displacement event: the plasma hit the wall';
  else if (s.ip > 1 && s.n > P.GREENWALD_LIMIT * nG) cause = `density limit (${(s.n / nG).toFixed(2)} × Greenwald)`;
  else if (bN > P.BETA_N_LIMIT) cause = `beta limit (βN ${bN.toFixed(2)})`;
  else if (s.ip > 1 && q < P.Q95_LIMIT) cause = `kink: q95 ${q.toFixed(2)}`;
  else if (s.collapse > 1.5) cause = 'radiative collapse: radiation exceeded the heating';
  else if (s.m.prot.request) {
    // The protection system ends the plasma through the mitigation system, if it is armed.
    s.m.prot.last = `Plasma terminated: ${s.m.prot.request}`;
    return disrupt(s, ctx, `protection: ${s.m.prot.request}`, armed);
  }
  const predicted = armed && s.disruptivity > 0.9 && s.ip > 2;
  if (inputs['SPI.FIRE']) return disrupt(s, ctx, 'plasma terminated by shattered-pellet injection', true);
  if (predicted && !cause) return disrupt(s, ctx, 'disruption predicted: shattered-pellet injection fired', true);
  if (cause) return disrupt(s, ctx, cause, armed);

  // ---- Soft landing.
  const landing = s.peakIp > 2 * P.SOFT_LANDING_IP && s.ip < P.SOFT_LANDING_IP && ipSet < P.SOFT_LANDING_IP;
  // A start-up whose current falls away instead of rising simply fades out.
  const faded = s.ip < 0.1;
  if (landing || faded) {
    s.mode = 'none';
    s.W = 0;
    s.n = 0;
    s.ip = 0;
    say(landing ? 'Soft landing: the plasma has been ramped down and ended cleanly' : 'The plasma faded away: its current fell to nothing (raise the current setpoint after breakdown)');
  }
}

/** A disruption: the thermal quench dumps the stored energy, the current quench follows. */
function disrupt(s: FusionState, ctx: StepContext, cause: string, mitigated: boolean): void {
  const ip = s.ip;
  const say = (text: string) => ctx.emit({ kind: 'message', text });
  s.disruptions += 1;
  s.lastDisruption = { time: s.time, ip, mitigated, cause };
  s.wallUsed += ip * (mitigated ? P.WALL_DAMAGE_MITIGATED : P.WALL_DAMAGE_UNMITIGATED);
  say(`PLASMA DISRUPTION at ${ip.toFixed(1)} MA: ${cause}${mitigated ? ' (mitigated)' : ' (UNMITIGATED)'}`);
  ctx.emit({ kind: 'slowdown', reason: 'Plasma disruption' });
  if (!mitigated && ip > P.RUNAWAY_BURN_THROUGH_IP) {
    s.damaged = `An unmitigated disruption at ${ip.toFixed(1)} MA (${cause}) made a runaway-electron beam that burned through the first wall. Coolant is flooding the vacuum vessel.`;
    say(`MACHINE DAMAGED: ${s.damaged}`);
  } else if (!mitigated) say(`Runaway electrons struck the first wall: ${(ip * P.WALL_DAMAGE_UNMITIGATED).toFixed(1)} % of its life used`);
  s.mode = 'none';
  s.W = 0;
  s.n = 0;
  s.ip = 0;
  s.z = 0;
  s.fHe = 0;
  s.collapse = 0;
  s.disruptivity = 0;
}
