/** Unit 3 (C6): the fusion plant's model — tags, controls, starting states. */
import type { InitialCondition, InputDef, InputValues, PlantModel, StepContext, TagDef, TagValues } from '../../../engine/types';
import { FLUX_MAX, IP_RATED, PFUS_RATED } from './params';
import { DENS_AUTO, DENS_BURN, DENS_MANUAL, noPlasma, stepPlasma, type FusionState } from './plasma';
import { storedEnergy } from './physics';

const PL = 'Plasma';
const FU = 'Fusion';
const CD = 'Current drive';
const PR = 'Protection';

export const TAGS: TagDef[] = [
  { id: 'PLASMA.ON', label: 'Plasma present', group: PL },
  { id: 'PLASMA.MODE', label: 'Confinement mode', group: PL },
  { id: 'PLASMA.IP', label: 'Plasma current', group: PL, unit: 'MA', precision: 2, min: 0, max: 14 },
  { id: 'PLASMA.T', label: 'Temperature', group: PL, unit: 'keV', precision: 2, min: 0, max: 25 },
  { id: 'PLASMA.N', label: 'Electron density', group: PL, unit: '10²⁰/m³', precision: 3, min: 0, max: 2.5 },
  { id: 'PLASMA.NG', label: 'Greenwald limit', group: PL, unit: '10²⁰/m³', precision: 3, min: 0, max: 2.5 },
  { id: 'PLASMA.NGFRAC', label: 'Density / Greenwald', group: PL, precision: 3, min: 0, max: 1.1 },
  { id: 'PLASMA.W', label: 'Stored energy', group: PL, unit: 'MJ', precision: 0, min: 0, max: 400 },
  { id: 'PLASMA.TAUE', label: 'Energy confinement time', group: PL, unit: 's', precision: 3, min: 0, max: 2 },
  { id: 'PLASMA.BETAN', label: 'Normalised beta βN', group: PL, precision: 2, min: 0, max: 5 },
  { id: 'PLASMA.Q95', label: 'Edge safety factor q95', group: PL, precision: 2, min: 0, max: 10 },
  { id: 'PLASMA.Z', label: 'Vertical position', group: PL, unit: 'cm', precision: 2, min: -15, max: 15 },
  { id: 'PLASMA.ZEFF', label: 'Zeff', group: PL, precision: 2, min: 1, max: 4 },
  { id: 'PLASMA.FT', label: 'Tritium fraction of the fuel', group: PL, unit: '%', precision: 1, min: 0, max: 60 },
  { id: 'PLASMA.FHE', label: 'Helium ash', group: PL, unit: '%', precision: 2, min: 0, max: 15 },
  { id: 'PLASMA.FIMP', label: 'Neon (seeded impurity)', group: PL, unit: '%', precision: 3, min: 0, max: 1 },
  { id: 'PLASMA.PRAD', label: 'Radiated power', group: PL, unit: 'MW', precision: 0, min: 0, max: 400 },
  { id: 'PLASMA.PLOSS', label: 'Power across the edge', group: PL, unit: 'MW', precision: 0, min: 0, max: 600 },
  { id: 'PLASMA.PLH', label: 'L–H threshold', group: PL, unit: 'MW', precision: 0, min: 0, max: 200 },
  { id: 'PLASMA.LHMARGIN', label: 'Edge power / L–H threshold', group: PL, precision: 2, min: 0, max: 10 },
  { id: 'FUS.P', label: 'Fusion power', group: FU, unit: 'MW', precision: 0, min: 0, max: 2600 },
  { id: 'FUS.PALPHA', label: 'Alpha heating', group: FU, unit: 'MW', precision: 0, min: 0, max: 520 },
  { id: 'FUS.PNEUT', label: 'Neutron power', group: FU, unit: 'MW', precision: 0, min: 0, max: 2100 },
  { id: 'FUS.Q', label: 'Gain Q', group: FU, precision: 1, min: 0, max: 50 },
  { id: 'HEAT.PAUX', label: 'External heating', group: FU, unit: 'MW', precision: 1, min: 0, max: 60 },
  { id: 'HEAT.POHM', label: 'Ohmic heating', group: FU, unit: 'MW', precision: 2, min: 0, max: 10 },
  { id: 'FUEL.RATE.ACT', label: 'Fuelling rate', group: FU, unit: '10²²/s', precision: 2, min: 0, max: 4 },
  { id: 'CD.IBS', label: 'Bootstrap current', group: CD, unit: 'MA', precision: 2, min: 0, max: 14 },
  { id: 'CD.ICD', label: 'Driven current', group: CD, unit: 'MA', precision: 2, min: 0, max: 14 },
  { id: 'CD.FNI', label: 'Non-inductive fraction', group: CD, unit: '%', precision: 0, min: 0, max: 120 },
  { id: 'CD.VLOOP', label: 'Loop voltage', group: CD, unit: 'mV', precision: 1, min: -50, max: 500 },
  { id: 'CS.FLUX', label: 'Solenoid flux left', group: CD, unit: 'Wb', precision: 0, min: 0, max: FLUX_MAX },
  { id: 'CS.MINUTES', label: 'Flux lasts', group: CD, unit: 'min', precision: 0, min: 0, max: 999 },
  { id: 'DISRUPT.INDEX', label: 'Disruptivity', group: PR, precision: 2, min: 0, max: 1 },
  { id: 'LIMIT.DENSITY', label: 'Density limit approach', group: PR, precision: 2, min: 0, max: 1 },
  { id: 'LIMIT.BETA', label: 'Beta limit approach', group: PR, precision: 2, min: 0, max: 1 },
  { id: 'LIMIT.Q', label: 'Kink limit approach', group: PR, precision: 2, min: 0, max: 1 },
  { id: 'LIMIT.RAD', label: 'Radiation limit approach', group: PR, precision: 2, min: 0, max: 1 },
  { id: 'LIMIT.VERT', label: 'Vertical limit approach', group: PR, precision: 2, min: 0, max: 1 },
  { id: 'DISRUPT.RECENT', label: 'Disruption in the last minute', group: PR },
  { id: 'DISRUPT.COUNT', label: 'Disruptions', group: PR, precision: 0 },
  { id: 'DISRUPT.LAST', label: 'Last disruption', group: PR },
  { id: 'WALL.LIFE', label: 'First-wall life left', group: PR, unit: '%', precision: 1, min: 0, max: 100 },
  { id: 'MACHINE.DAMAGED', label: 'Machine damaged', group: PR },
  { id: 'MACHINE.DAMAGE', label: 'Damage', group: PR },
];

export const INPUTS: InputDef[] = [
  { id: 'PLASMA.BREAKDOWN', label: 'Breakdown', group: PL, kind: 'button', default: false },
  { id: 'IP.SP', label: 'Plasma current setpoint', group: PL, kind: 'analog', unit: 'MA', min: 0, max: 13, step: 0.1, default: 0, precision: 1 },
  { id: 'IP.RATE', label: 'Current ramp rate', group: PL, kind: 'analog', unit: 'MA/s', min: 0.02, max: 0.5, step: 0.01, default: 0.2, precision: 2 },
  {
    id: 'DENS.MODE', label: 'Fuelling control', group: FU, kind: 'select', default: DENS_AUTO,
    options: [{ value: DENS_MANUAL, label: 'Manual fuelling', short: 'MAN' }, { value: DENS_AUTO, label: 'Density control', short: 'DENS' }, { value: DENS_BURN, label: 'Burn control', short: 'BURN' }],
  },
  { id: 'DENS.SP', label: 'Density setpoint', group: FU, kind: 'analog', unit: '10²⁰/m³', min: 0, max: 2.4, step: 0.01, default: 0.5, precision: 2 },
  { id: 'BURN.SP', label: 'Fusion power setpoint', group: FU, kind: 'analog', unit: 'MW', min: 0, max: 2500, step: 10, default: 0, precision: 0 },
  { id: 'FUEL.RATE', label: 'Manual fuelling rate', group: FU, kind: 'analog', unit: '10²²/s', min: 0, max: 4, step: 0.05, default: 0, precision: 2 },
  { id: 'FUEL.TFRAC', label: 'Tritium in the fuel', group: FU, kind: 'analog', unit: '%', min: 0, max: 60, step: 1, default: 0, precision: 0 },
  { id: 'SEED.RATE', label: 'Neon seeding', group: FU, kind: 'analog', unit: '%', min: 0, max: 100, step: 1, default: 0, precision: 0 },
  { id: 'PUMP.SPEED', label: 'Divertor pumping', group: FU, kind: 'analog', unit: '%', min: 20, max: 100, step: 1, default: 100, precision: 0 },
  { id: 'ECRH.P', label: 'Electron-cyclotron heating', group: CD, kind: 'analog', unit: 'MW', min: 0, max: 40, step: 0.5, default: 0, precision: 1 },
  { id: 'NBI.P', label: 'Neutral beams', group: CD, kind: 'analog', unit: 'MW', min: 0, max: 20, step: 0.5, default: 0, precision: 1 },
  { id: 'VS.AUTO', label: 'Vertical position control', group: PR, kind: 'switch', default: true },
  { id: 'SPI.ARMED', label: 'Disruption mitigation armed', group: PR, kind: 'switch', default: true },
  { id: 'SPI.FIRE', label: 'Fire shattered pellets', group: PR, kind: 'button', default: false },
];

/** Starting states: inputs, and the plasma (settled by running the model) for those with one. */
const START: Partial<Record<InitialCondition, { inputs: InputValues; plasma?: { ip: number; n: number; T: number; fT: number }; flux: number }>> = {
  'hot-standby': { inputs: {}, flux: FLUX_MAX },
  'low-power': { inputs: { 'IP.SP': 6, 'DENS.SP': 0.5, 'ECRH.P': 10 }, plasma: { ip: 6, n: 0.5, T: 2, fT: 0 }, flux: 170 },
  'power-50': {
    inputs: { 'IP.SP': IP_RATED, 'DENS.MODE': DENS_BURN, 'BURN.SP': PFUS_RATED / 2, 'DENS.SP': 1.4, 'FUEL.TFRAC': 50, 'SEED.RATE': 20, 'ECRH.P': 40, 'NBI.P': 20 },
    plasma: { ip: IP_RATED, n: 1.2, T: 13, fT: 0.5 },
    flux: 120,
  },
  'power-100': {
    inputs: { 'IP.SP': IP_RATED, 'DENS.MODE': DENS_BURN, 'BURN.SP': PFUS_RATED, 'DENS.SP': 1.6, 'FUEL.TFRAC': 50, 'SEED.RATE': 20, 'ECRH.P': 40, 'NBI.P': 20 },
    plasma: { ip: IP_RATED, n: 1.6, T: 15, fT: 0.5 },
    flux: 120,
  },
};

export const FUSION_INITIAL_CONDITIONS = ['hot-standby', 'low-power', 'power-50', 'power-100'] as const satisfies readonly InitialCondition[];

function defaultInputs(ic: InitialCondition): InputValues {
  const base = Object.fromEntries(INPUTS.map((d) => [d.id, d.default]));
  return { ...base, ...(START[ic]?.inputs ?? {}) };
}

const quiet: StepContext = { simTime: 0, emit: () => {} };

/** A plant at a starting state: with a plasma, settled for ten minutes on its controls. */
export function fusionInit(ic: InitialCondition): FusionState {
  const st = START[ic] ?? START['hot-standby']!;
  const s = noPlasma();
  if (st.plasma) {
    const p = st.plasma;
    Object.assign(s, { mode: 'H', ip: p.ip, peakIp: p.ip, n: p.n, fT: p.fT, W: storedEnergy(p.T, p.n) });
    s.ctl.densInt = 0;
    s.ctl.burnInt = p.n;
    const inputs = defaultInputs(ic);
    for (let t = 0; t < 600; t += 0.05) {
      s.flux = FLUX_MAX;
      stepPlasma(s, inputs, 0.05, quiet);
      if (s.mode === 'none') throw new Error(`Starting state ${ic} did not settle: the plasma ended`);
    }
  }
  s.flux = st.flux;
  s.time = 0;
  s.notices = {};
  s.disruptions = 0;
  s.lastDisruption = null;
  return s;
}

export function readFusion(s: FusionState, out: TagValues): void {
  const d = s.d;
  const on = s.mode !== 'none';
  out['PLASMA.ON'] = on;
  out['PLASMA.MODE'] = s.mode === 'none' ? 'No plasma' : s.mode === 'H' ? 'H-mode' : 'L-mode';
  out['PLASMA.IP'] = s.ip;
  out['PLASMA.T'] = on ? d.T : 0;
  out['PLASMA.N'] = s.n;
  out['PLASMA.NG'] = d.greenwald;
  out['PLASMA.NGFRAC'] = d.greenwald > 0 ? s.n / d.greenwald : 0;
  out['PLASMA.W'] = s.W;
  out['PLASMA.TAUE'] = d.tauE;
  out['PLASMA.BETAN'] = d.betaN;
  out['PLASMA.Q95'] = on ? Math.min(d.q95, 10) : 0;
  out['PLASMA.Z'] = s.z * 100;
  out['PLASMA.ZEFF'] = d.zeff;
  out['PLASMA.FT'] = s.fT * 100;
  out['PLASMA.FHE'] = s.fHe * 100;
  out['PLASMA.FIMP'] = s.fImp * 100;
  out['PLASMA.PRAD'] = d.prad;
  out['PLASMA.PLOSS'] = on ? d.ploss : 0;
  out['PLASMA.PLH'] = d.pthr;
  out['PLASMA.LHMARGIN'] = d.pthr > 0 ? d.ploss / d.pthr : 0;
  out['FUS.P'] = d.pfus;
  out['FUS.PALPHA'] = d.palpha;
  out['FUS.PNEUT'] = d.pfus - d.palpha;
  out['FUS.Q'] = d.q;
  out['HEAT.PAUX'] = d.paux;
  out['HEAT.POHM'] = d.pohm;
  out['FUEL.RATE.ACT'] = s.ctl.fuel;
  out['CD.IBS'] = d.ibs;
  out['CD.ICD'] = d.icd;
  out['CD.FNI'] = s.ip > 0.05 ? (100 * (d.ibs + d.icd)) / s.ip : 0;
  out['CD.VLOOP'] = d.vloop * 1000;
  out['CS.FLUX'] = Math.max(0, s.flux);
  out['CS.MINUTES'] = on && d.vloop > 1e-6 ? Math.min(999, Math.max(0, s.flux) / d.vloop / 60) : 999;
  out['DISRUPT.INDEX'] = on ? Math.min(1, s.disruptivity) : 0;
  out['LIMIT.DENSITY'] = d.limits.density;
  out['LIMIT.BETA'] = d.limits.beta;
  out['LIMIT.Q'] = d.limits.q;
  out['LIMIT.RAD'] = d.limits.radiation;
  out['LIMIT.VERT'] = d.limits.vertical;
  out['DISRUPT.RECENT'] = Boolean(s.lastDisruption && s.time - s.lastDisruption.time < 60);
  out['DISRUPT.COUNT'] = s.disruptions;
  out['DISRUPT.LAST'] = s.lastDisruption ? `${s.lastDisruption.ip.toFixed(1)} MA, ${s.lastDisruption.mitigated ? 'mitigated' : 'unmitigated'}: ${s.lastDisruption.cause}` : '—';
  out['WALL.LIFE'] = Math.max(0, 100 - s.wallUsed);
  out['MACHINE.DAMAGED'] = Boolean(s.damaged);
  out['MACHINE.DAMAGE'] = s.damaged;
}

export function createFusionModel(): PlantModel<FusionState> {
  return {
    id: 'unit3-fusion',
    name: 'Unit 3 fusion',
    dt: 0.05,
    tags: TAGS,
    inputs: INPUTS,
    initialConditions: FUSION_INITIAL_CONDITIONS,
    defaultInitialCondition: 'hot-standby',
    init: (ic) => fusionInit(ic),
    initInputs: (ic) => defaultInputs(ic),
    step: stepPlasma,
    read: readFusion,
  };
}
