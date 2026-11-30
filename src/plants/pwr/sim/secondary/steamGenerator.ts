/**
 * Steam generator secondary side (one per loop).
 *
 * The shell side is a fixed volume of saturated water and steam in equilibrium
 * (mass and internal energy → pressure, via the same solver as the pressurizer).
 *
 * Indicated narrow-range level adds riser voids to the liquid volume. Voids grow
 * with heat load and with falling pressure. So a load increase first SWELLS
 * the level even though inventory falls, and a trip or load cut SHRINKS it.
 * The tube bundle uncovers, cutting heat transfer, as the liquid inventory boils away.
 */
import {
  ARV_CAPACITY,
  ARV_SETPOINT,
  SG_LEVEL_REF_VOLUME,
  SG_NR_SPAN,
  SG_SAFETY_CAPACITY,
  SG_SAFETY_CLOSE_P,
  SG_SAFETY_OPEN_P,
  SG_TUBES_BARE,
  SG_TUBES_COVERED,
  SG_VOID_FULL,
  SG_VOID_TAU,
  SG_VOLUME,
} from '../params';
import { satP, saturatedContents, solveTwoPhase } from '../../../../sim/water/water';

export interface SgState {
  /** Secondary mass, kg, and internal energy, kJ. */
  m: number;
  u: number;
  /** Pressure, MPa, and saturation temperature, °C. */
  p: number;
  t: number;
  /** Liquid volume (no voids), m³. */
  liquidVol: number;
  /** Riser void volume (lagged), m³. */
  voidVol: number;
  /** Atmospheric relief valve position (0–1) and safety valve state. */
  arvPos: number;
  safetyOpen: boolean;
  /** Last-step flows for display, kg/s. */
  steamToHeader: number;
  arvFlow: number;
  safetyFlow: number;
  feedFlow: number;
  afwFlow: number;
  /** Last-step heat from the primary, MW. */
  heat: number;
}

export function voidTarget(heatMW: number, p: number): number {
  return SG_VOID_FULL * (Math.max(0, heatMW) / 1500) * Math.sqrt(6.8 / Math.max(p, 0.3));
}

/** SG secondary in steady state at pressure `p` with heat load `heatMW` and level at the reference. */
export function initSg(p: number, heatMW: number): SgState {
  const voidVol = voidTarget(heatMW, p);
  const liquidVol = SG_LEVEL_REF_VOLUME - voidVol;
  const { m, u } = saturatedContents(p, liquidVol / SG_VOLUME, SG_VOLUME);
  return {
    m,
    u,
    p,
    t: satP(p).t,
    liquidVol,
    voidVol,
    arvPos: 0,
    safetyOpen: false,
    steamToHeader: 0,
    arvFlow: 0,
    safetyFlow: 0,
    feedFlow: 0,
    afwFlow: 0,
    heat: heatMW,
  };
}

/** Narrow-range level, % (can read outside 0–100 when off-scale). */
export const nrLevel = (s: SgState) => 50 + ((s.liquidVol + s.voidVol - SG_LEVEL_REF_VOLUME) / SG_NR_SPAN) * 100;

/** Wide-range level, % of the mixture volume at the top of the narrow range. */
export const wrLevel = (s: SgState) =>
  Math.min(100, ((s.liquidVol + s.voidVol) / (SG_LEVEL_REF_VOLUME + SG_NR_SPAN / 2)) * 100);

/** Fraction of the tube bundle wetted (scales primary-to-secondary UA). */
export function tubeCoverage(s: SgState): number {
  return Math.min(1, Math.max(0, (s.liquidVol - SG_TUBES_BARE) / (SG_TUBES_COVERED - SG_TUBES_BARE)));
}

/** Relief flows at the current pressure (ARV position set by its controller), kg/s. */
export function reliefFlows(s: SgState): { arv: number; safety: number } {
  if (s.p >= SG_SAFETY_OPEN_P) s.safetyOpen = true;
  else if (s.p <= SG_SAFETY_CLOSE_P) s.safetyOpen = false;
  return {
    arv: (s.arvPos * ARV_CAPACITY * s.p) / ARV_SETPOINT,
    safety: s.safetyOpen ? (SG_SAFETY_CAPACITY * s.p) / SG_SAFETY_OPEN_P : 0,
  };
}

export interface SgFlows {
  heatMW: number;
  feed: number;
  hFeed: number;
  afw: number;
  hAfw: number;
  /** Steam to the header through the MSIV, kg/s. */
  steamToHeader: number;
  /** Primary coolant leaking in through a ruptured tube, kg/s and kJ/kg. */
  tubeLeak?: number;
  hTubeLeak?: number;
}

export function stepSg(s: SgState, f: SgFlows, dt: number): void {
  const { arv, safety } = reliefFlows(s);
  const hg = satP(s.p).hg;
  const steamOut = Math.min(f.steamToHeader + arv + safety, s.m / dt / 5);
  const leak = f.tubeLeak ?? 0;
  s.m += dt * (f.feed + f.afw + leak - steamOut);
  s.u += dt * (f.feed * f.hFeed + f.afw * f.hAfw + leak * (f.hTubeLeak ?? 0) - steamOut * hg + f.heatMW * 1000);
  const r = solveTwoPhase(s.m, s.u, SG_VOLUME, s.p);
  s.p = r.p;
  s.t = r.t;
  s.liquidVol = r.liquidFrac * SG_VOLUME;
  s.voidVol += (voidTarget(f.heatMW, s.p) - s.voidVol) * (1 - Math.exp(-dt / SG_VOID_TAU));
  s.steamToHeader = f.steamToHeader;
  s.arvFlow = arv;
  s.safetyFlow = safety;
  s.feedFlow = f.feed;
  s.afwFlow = f.afw;
  s.heat = f.heatMW;
}

/** Steam density for the steam line flow equation, kg/m³. */
export const steamDensity = (s: SgState) => 1 / satP(s.p).vg;
