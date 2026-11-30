/** Annunciator windows for Unit 1 and the conditions that light them. */
import type { AlarmConfig, AlarmDef, AlarmPriority } from '../../../../control/annunciator';
import type { InputValues } from '../../../../engine/types';
import { AFW_RUN as AFW_MODE_RUN } from '../../control/secondaryControl';
import { levelProgram } from '../../control/pzrControl';
import { opdtSetpoint, otdtSetpoint } from '../../control/rps';
import { powerRangePct } from '../core/instruments';
import { overlapCounter } from '../core/rods';
import { CST_CAPACITY, PZR_HEATER_CUTOFF_LEVEL, ROD_STOP_PR_PCT, SG_LEVEL_LOW_LOW } from '../params';
import { MAKEUP_HOLD } from '../primary/cvcs';
import { CORE, coreFlowFrac, loopTavg } from '../primary/rcs';
import { sgLevels, trefFor, turbineLoad } from '../secondary/secondary';
import { tsat } from '../../../../sim/water/water';
import { fault } from './faults';
import { loopDtPct, plantAfd } from './protection';
import { AFD_BAND, AFD_TARGET } from '../params';
import type { Unit1State } from './state';

const R = 'Reactor';
const P = 'Primary';
const S = 'Secondary';
const E = 'Safety systems';

const WINDOWS: AlarmDef[] = [
  { id: 'RX_TRIP', label: 'Reactor trip', group: R },
  { id: 'PR_HIGH', label: 'Power range high (> 103 %)', group: R },
  { id: 'SUR_HIGH', label: 'Startup rate high (> 1 DPM)', group: R, log: true },
  { id: 'ROD_STOP', label: 'Rod withdrawal blocked', group: R },
  { id: 'RIL', label: 'Rod insertion limit', group: R },
  { id: 'TAVG_DEV', label: 'Tavg–Tref deviation', group: R },
  { id: 'DT_MARGIN', label: 'ΔT trip margin low', group: R, log: true },
  { id: 'AFD', label: 'Axial flux difference outside band', group: R, log: true },
  { id: 'BORON_CHG', label: 'Boron change in progress', group: R },
  { id: 'PZR_P_HIGH', label: 'Pressurizer pressure high', group: P },
  { id: 'PZR_P_LOW', label: 'Pressurizer pressure low', group: P },
  { id: 'PZR_L_HIGH', label: 'Pressurizer level high', group: P },
  { id: 'PZR_L_LOW', label: 'Pressurizer level low', group: P },
  { id: 'PZR_HTR_CUT', label: 'Heaters off: level low-low', group: P, log: true },
  { id: 'PORV_OPEN', label: 'PORV open', group: P, log: true },
  { id: 'PZR_SAFETY', label: 'Pressurizer safety valve open', group: P, log: true },
  { id: 'RCP_OFF', label: 'RCP stopped', group: P },
  { id: 'FLOW_LOW', label: 'RCS flow low', group: P },
  { id: 'SUBCOOL_LOW', label: 'Subcooling margin low', group: P, log: true },
  { id: 'CET_HIGH', label: 'Core exit temperature high', group: P },
  { id: 'LETDOWN_ISOL', label: 'Letdown isolated', group: P },
  { id: 'TURB_TRIP', label: 'Turbine trip', group: S },
  { id: 'GEN_OFF', label: 'Generator off line at power', group: S },
  { id: 'SG1_LEVEL', label: 'SG 1 level abnormal', group: S },
  { id: 'SG2_LEVEL', label: 'SG 2 level abnormal', group: S },
  { id: 'SG_LOW_LOW', label: 'SG level low-low', group: S, log: true },
  { id: 'DUMPS_OPEN', label: 'Steam dumps open (on line)', group: S },
  { id: 'ARV_OPEN', label: 'SG relief valve open', group: S },
  { id: 'SG_SAFETY', label: 'SG safety valve open', group: S, log: true },
  { id: 'MSIV_SHUT', label: 'MSIV closed', group: S },
  { id: 'MFW_OFF', label: 'Main feedwater off at power', group: S },
  { id: 'CST_LOW', label: 'Condensate storage tank low', group: S },
  { id: 'SG1_RAD', label: 'SG 1 steam line radiation high', group: S, log: true },
  { id: 'COND_LOST', label: 'Condenser unavailable', group: S, log: true },
  { id: 'SUMP', label: 'Containment sump level rising', group: P, log: true },
  { id: 'TAVG_CH', label: 'Tavg channel deviation', group: R },
  { id: 'PZR_P_CH', label: 'Pressurizer pressure channel deviation', group: P },
  { id: 'OFFSITE', label: 'Offsite power lost', group: E, log: true },
  { id: 'SI', label: 'Safety injection actuated', group: E },
  { id: 'SI_BLOCKED', label: 'Low-pressure SI blocked', group: E },
  { id: 'FW_ISOL', label: 'Feedwater isolation', group: E },
  { id: 'AFW_RUN', label: 'AFW pumps running', group: E },
];

/** Priority 1: act now. Priority 3: for awareness. Everything else is 2. */
const PRIORITY: Record<string, AlarmPriority> = {
  RX_TRIP: 1, PR_HIGH: 1, SUR_HIGH: 1, DT_MARGIN: 1, FLOW_LOW: 1, SUBCOOL_LOW: 1, CET_HIGH: 1, PZR_SAFETY: 1,
  SG_LOW_LOW: 1, SG_SAFETY: 1, SG1_RAD: 1, SUMP: 1, SI: 1, OFFSITE: 1,
  ROD_STOP: 3, BORON_CHG: 3, DUMPS_OPEN: 3, SI_BLOCKED: 3, AFW_RUN: 3,
};

export const ALARMS: AlarmDef[] = WINDOWS.map((a) => ({ ...a, priority: PRIORITY[a.id] ?? 2 }));

/**
 * Alarm-flood handling: first-out groups (which window came in first before
 * a trip) and consequential alarms (what a trip or a loss of power brings
 * with it). Members are listed roots first, for windows that come in together.
 */
export const ALARM_CONFIG: AlarmConfig = {
  defs: ALARMS,
  firstOut: [
    {
      id: 'reactor',
      label: 'Reactor trip',
      trigger: 'RX_TRIP',
      members: ['OFFSITE', 'SUMP', 'SG1_RAD', 'COND_LOST', 'MFW_OFF', 'RCP_OFF', 'TURB_TRIP', 'PORV_OPEN', 'SI', 'PR_HIGH', 'SUR_HIGH', 'DT_MARGIN', 'PZR_P_LOW', 'PZR_P_HIGH', 'FLOW_LOW', 'SG_LOW_LOW', 'SUBCOOL_LOW'],
    },
    // A reactor trip is the turbine's first out only if it came first (they often trip together).
    { id: 'turbine', label: 'Turbine trip', trigger: 'TURB_TRIP', members: ['OFFSITE', 'COND_LOST', 'RX_TRIP'], strictlyBefore: ['RX_TRIP'] },
  ],
  // Roots first: an arrival is filed under the first cause that explains it.
  consequences: {
    OFFSITE: ['RCP_OFF', 'FLOW_LOW', 'MFW_OFF', 'COND_LOST', 'AFW_RUN', 'LETDOWN_ISOL', 'TURB_TRIP', 'GEN_OFF', 'ARV_OPEN', 'SG_SAFETY', 'RX_TRIP'],
    SI: ['FW_ISOL', 'AFW_RUN', 'LETDOWN_ISOL', 'MSIV_SHUT', 'TURB_TRIP', 'MFW_OFF', 'PZR_L_HIGH', 'BORON_CHG', 'RX_TRIP'],
    MFW_OFF: ['AFW_RUN', 'SG1_LEVEL', 'SG2_LEVEL', 'SG_LOW_LOW'],
    RX_TRIP: ['TURB_TRIP', 'GEN_OFF', 'AFD', 'PZR_P_LOW', 'PZR_L_LOW', 'PZR_HTR_CUT', 'LETDOWN_ISOL', 'TAVG_DEV', 'SG1_LEVEL', 'SG2_LEVEL', 'SG_LOW_LOW', 'DUMPS_OPEN', 'ARV_OPEN', 'SG_SAFETY', 'MFW_OFF', 'FW_ISOL', 'AFW_RUN', 'ROD_STOP'],
    TURB_TRIP: ['GEN_OFF', 'DUMPS_OPEN', 'ARV_OPEN', 'SG1_LEVEL', 'SG2_LEVEL', 'TAVG_DEV', 'PZR_P_HIGH', 'PZR_L_HIGH', 'SG_SAFETY'],
  },
};

/**
 * Present windows the plant's mode explains: the operator did it on purpose.
 * Each rule checks the operator's own control, so the same window from a
 * failure (a pump tripped, valves shut by protection) still alerts.
 */
export function expectedAlarms(s: Unit1State, inputs: Readonly<InputValues>): Record<string, boolean> {
  const sec = s.sec;
  const pr = powerRangePct(s.core.kinetics.n);
  return {
    // Every stopped pump is switched off (and power has not been lost).
    RCP_OFF: !fault(s, 'LOOP') && s.rcs.pumpRunning.every((r, i) => r || !inputs[`RCP.${i + 1}.RUN`]),
    // The operator closed the MSIVs.
    MSIV_SHUT: !inputs['MSIV.OPEN'] && !s.esf.siActive,
    // AFW run by hand (startup and shutdown); an automatic start still alerts.
    AFW_RUN: Number(inputs['AFW.MODE']) === AFW_MODE_RUN,
    // Main feed not yet started at low power, with AFW feeding.
    MFW_OFF: !inputs['MFW.RUN'] && pr < 15 && sec.afwCtl.running,
    // The operator blocked low-pressure SI below P-11 (cooldown).
    SI_BLOCKED: Boolean(inputs['ESF.SI.BLOCK']),
    // A turbine tripped by hand (shutdown).
    TURB_TRIP: sec.turbine.tripCause === 'Manual trip',
  };
}

/** Rod insertion limit on the overlap counter as a function of power-range %. */
export const rodInsertionLimit = (prPct: number) => 300 + 2.5 * prPct;

export function activeAlarms(s: Unit1State): Record<string, boolean> {
  const pr = powerRangePct(s.core.kinetics.n);
  const tavg = loopTavg(s.rcs);
  const sec = s.sec;
  const online = sec.turbine.breaker;
  const lvl = sgLevels(sec);
  const lvlSp = levelProgram(tavg);
  const dtPct = loopDtPct(s);
  const atPower = pr > 5;
  return {
    RX_TRIP: s.core.tripped,
    PR_HIGH: pr > ROD_STOP_PR_PCT,
    SUR_HIGH: s.core.nis.sur > 1,
    ROD_STOP: pr > ROD_STOP_PR_PCT,
    RIL: !s.core.tripped && pr > 2 && overlapCounter(s.core.rods) < rodInsertionLimit(pr),
    TAVG_DEV: online && Math.abs(tavg - trefFor(turbineLoad(sec))) > 2.8,
    AFD: powerRangePct(s.core.kinetics.n) > 50 && Math.abs(plantAfd(s) - AFD_TARGET * (powerRangePct(s.core.kinetics.n) / 100)) > AFD_BAND,
    DT_MARGIN: atPower && (otdtSetpoint(tavg, s.pzr.p, plantAfd(s)) - dtPct < 5 || opdtSetpoint(tavg) - dtPct < 5),
    BORON_CHG: s.cvcs.makeupMode !== MAKEUP_HOLD,
    PZR_P_HIGH: s.pzr.p > s.pzrSetpoint + 0.35,
    PZR_P_LOW: s.pzr.p < s.pzrSetpoint - 0.35,
    PZR_L_HIGH: s.pzr.level > lvlSp + 7,
    PZR_L_LOW: s.pzr.level < lvlSp - 7,
    PZR_HTR_CUT: s.pzr.level < PZR_HEATER_CUTOFF_LEVEL,
    PORV_OPEN: s.pzr.porvOpen,
    PZR_SAFETY: s.pzr.safetyOpen,
    RCP_OFF: s.rcs.pumpRunning.some((r) => !r),
    FLOW_LOW: atPower && coreFlowFrac(s.rcs) < 0.9,
    SUBCOOL_LOW: tsat(s.pzr.p) - s.rcs.t[CORE]! < 15,
    CET_HIGH: s.rcs.t[CORE]! > 330,
    LETDOWN_ISOL: s.cvcs.letdownIsolated,
    TURB_TRIP: !sec.turbine.latched && sec.turbine.tripCause !== '',
    GEN_OFF: pr > 15 && !online,
    SG1_LEVEL: lvl[0]! < 40 || lvl[0]! > 60,
    SG2_LEVEL: lvl[1]! < 40 || lvl[1]! > 60,
    SG_LOW_LOW: lvl.some((l) => l < SG_LEVEL_LOW_LOW),
    DUMPS_OPEN: online && sec.dumpCtl.demand > 0.01,
    ARV_OPEN: sec.sg.some((g) => g.arvPos > 0.01),
    SG_SAFETY: sec.sg.some((g) => g.safetyOpen),
    MSIV_SHUT: sec.msiv.some((m) => m < 1),
    MFW_OFF: atPower && !sec.mfpRunning.some(Boolean),
    CST_LOW: sec.cstMass < 0.2 * CST_CAPACITY,
    SI: s.esf.siActive,
    SI_BLOCKED: s.esf.siBlocked,
    FW_ISOL: s.esf.fwIsolated,
    AFW_RUN: sec.afwCtl.running,
    SG1_RAD: s.leaks.sgtr > 0.5,
    COND_LOST: !sec.condenserAvailable,
    SUMP: s.leaks.loca > 0.5,
    TAVG_CH: fault(s, 'TAVG_HIGH'),
    PZR_P_CH: fault(s, 'PZR_P_LOW'),
    OFFSITE: fault(s, 'LOOP'),
  };
}
