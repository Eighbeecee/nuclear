/** Unit 3 (C6): the fusion plant's model — tags, controls, starting states. */
import type { InitialCondition, InputDef, InputValues, PlantModel, StepContext, TagDef, TagValues } from '../../../engine/types';
import { B0, E_FUSION, HE_MCP, T_EXTRACT_TAU, T_PROCESS_TAU, T_STORE_MIN, ECRH_EFFICIENCY, IMP_INTRINSIC, IMP_SEED_MAX, FLUX_MAX, GYRO_MW, GYROTRONS, NBI_EFFICIENCY, NBI_MW, IP_RATED, NBI_UNITS, PFUS_RATED, TF_COILS } from './params';
import { breedingRatio, newBalance, stepBalance } from './balance';
import { coilTcs, fieldEnergy, newMachine, stepMachineAfter, stepMachineBefore } from './machine';
import { DENS_AUTO, DENS_BURN, DENS_MANUAL, noPlasma, stepPlasma, tritiumFeed, type FusionState } from './plasma';
import { storedEnergy } from './physics';
import { alarmCommand, alarmExtras, annunciatorTagDefs, initAnnunciator, readAnnunciator, stepAnnunciator } from '../../../control/annunciator';
import { GAME_INPUTS, gameCommand, gameExtras, gameTagDefs, newGameState, readGame, stepGame } from '../../../sim/game/game';
import { autoDispatchSetpoint } from '../../../sim/game/grid';
import type { GameDefs } from '../../../sim/game/types';
import { newProcState, PROC_TAG, procedureCommand, procSummary } from '../../../sim/procedures/runtime';
import { PROCEDURES } from '../procedures';
import { activeAlarms, ALARM_CONFIG, ALARMS, expectedAlarms } from './alarms';
import { ADVISOR_RULES } from './advisor';
import { effectiveInputs, fault, FAULTS, measuredDensity, oneShotFault } from './faults';
import { FUSION_PER_MWE, GRID } from './grid';
import { SCENARIOS } from './scenarios';
import { TUTORIALS } from './tutorials';

/** Unit 3's game content: scenarios, tutorials, faults, advisor and grid mode (stage 4). */
export const GAME: GameDefs<FusionState> = {
  game: (s) => (s.game ??= newGameState()),
  read: (s, out) => readFusion(s, out),
  init: (ic) => ({ state: fusionInit(ic), inputs: defaultInputs(ic) }),
  // After a disruption, until a new plasma is made.
  tripped: (s) => s.mode === 'none' && s.disruptions > 0,
  oneShotFault,
  scenarios: SCENARIOS,
  tutorials: TUTORIALS,
  advisor: ADVISOR_RULES,
  faults: FAULTS,
  grid: GRID,
};

const PL = 'Plasma';
const FU = 'Fusion';
const CD = 'Current drive';
const PR = 'Protection';
const MG = 'Magnets';
const HT = 'Heating';
const DV = 'Divertor';
const FC = 'Fuel cycle';
const BL = 'Blanket';
const TG = 'Turbine';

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
  ...annunciatorTagDefs(ALARMS),
  PROC_TAG,
  ...gameTagDefs(GAME),
  { id: 'PROT.LAST', label: 'Last protective action', group: PR },
  // Magnets and cryoplant (stage 2)
  { id: 'MAG.B', label: 'Toroidal field', group: MG, unit: 'T', precision: 3, min: 0, max: 6.5 },
  { id: 'MAG.STATE', label: 'Field', group: MG },
  { id: 'MAG.ENERGY', label: 'Stored field energy', group: MG, unit: 'GJ', precision: 1, min: 0, max: 45 },
  { id: 'MAG.DUMPING', label: 'Fast discharge in progress', group: MG },
  { id: 'MAG.QUENCH', label: 'Quench', group: MG },
  { id: 'MAG.T.MAX', label: 'Hottest coil', group: MG, unit: 'K', precision: 2, min: 15, max: 40 },
  { id: 'MAG.T.HOTTEST', label: 'Hottest coil number', group: MG, precision: 0 },
  { id: 'MAG.TCS', label: 'Current-sharing temperature', group: MG, unit: 'K', precision: 1, min: 15, max: 60 },
  { id: 'MAG.MARGIN', label: 'Temperature margin', group: MG, unit: 'K', precision: 2, min: 0, max: 15 },
  ...Array.from({ length: TF_COILS }, (_, i) => ({ id: `MAG.T.${i + 1}`, label: `TF coil ${i + 1} temperature`, group: MG, unit: 'K', precision: 2, min: 15, max: 40 })),
  { id: 'CRYO.HE.T', label: 'Helium supply', group: MG, unit: 'K', precision: 2, min: 15, max: 30 },
  { id: 'CRYO.LOAD', label: 'Heat load at 20 K', group: MG, unit: 'kW', precision: 1, min: 0, max: 40 },
  { id: 'CRYO.CAPACITY', label: 'Cryoplant capacity', group: MG, unit: 'kW', precision: 0, min: 0, max: 30 },
  // Heating units (stage 2)
  { id: 'HEAT.ECRH.ACT', label: 'ECRH delivered', group: HT, unit: 'MW', precision: 1, min: 0, max: 40 },
  { id: 'HEAT.NBI.ACT', label: 'Beams delivered', group: HT, unit: 'MW', precision: 1, min: 0, max: 20 },
  { id: 'HEAT.ECRH.AVAIL', label: 'ECRH available', group: HT, unit: 'MW', precision: 0, min: 0, max: 40 },
  { id: 'HEAT.NBI.AVAIL', label: 'Beams available', group: HT, unit: 'MW', precision: 0, min: 0, max: 20 },
  { id: 'HEAT.WALLPLUG', label: 'Heating wall-plug power', group: HT, unit: 'MW', precision: 0, min: 0, max: 150 },
  { id: 'HEAT.TRIPPED', label: 'Heating units tripped', group: HT, precision: 0 },
  ...Array.from({ length: GYROTRONS }, (_, i) => [
    { id: `GYRO.${i + 1}.P`, label: `Gyrotron ${i + 1} power`, group: HT, unit: 'MW', precision: 2, min: 0, max: 5 },
    { id: `GYRO.${i + 1}.STATE`, label: `Gyrotron ${i + 1}`, group: HT },
  ]).flat(),
  ...Array.from({ length: NBI_UNITS }, (_, i) => [
    { id: `NBI.${i + 1}.P`, label: `Beam ${i + 1} power`, group: HT, unit: 'MW', precision: 2, min: 0, max: 10 },
    { id: `NBI.${i + 1}.STATE`, label: `Beam ${i + 1}`, group: HT },
  ]).flat(),
  // Divertor (stage 2)
  { id: 'DIV.Q', label: 'Target heat flux', group: DV, unit: 'MW/m²', precision: 1, min: 0, max: 30 },
  { id: 'DIV.FRAD', label: 'Radiated before the targets', group: DV, unit: '%', precision: 1, min: 0, max: 100 },
  { id: 'DIV.DETACHED', label: 'Detached', group: DV },
  { id: 'DIV.T', label: 'Target temperature', group: DV, unit: '°C', precision: 0, min: 0, max: 2000 },
  { id: 'DIV.TPEAK', label: 'Target peak (with ELMs)', group: DV, unit: '°C', precision: 0, min: 0, max: 2000 },
  { id: 'ELM.FREQ', label: 'ELM frequency', group: DV, unit: 'Hz', precision: 1, min: 0, max: 30 },
  { id: 'ELM.SPIKE', label: 'ELM surface spike', group: DV, unit: 'K', precision: 0, min: 0, max: 1000 },
  { id: 'DIV.LIFE', label: 'Divertor life left', group: DV, unit: '%', precision: 2, min: 0, max: 100 },
  // Fuel cycle (stage 3)
  { id: 'FUEL.T.STORE', label: 'Tritium in store', group: FC, unit: 'g', precision: 0, min: 0, max: 2000 },
  { id: 'FUEL.T.PROCESS', label: 'Tritium in processing', group: FC, unit: 'g', precision: 1, min: 0, max: 200 },
  { id: 'FUEL.T.BLANKET', label: 'Tritium in the blanket', group: FC, unit: 'g', precision: 1, min: 0, max: 200 },
  { id: 'FUEL.T.BURN', label: 'Tritium burned', group: FC, unit: 'g/h', precision: 1, min: 0, max: 20 },
  { id: 'FUEL.T.BRED', label: 'Tritium bred', group: FC, unit: 'g/h', precision: 1, min: 0, max: 20 },
  { id: 'FUEL.T.INJECT', label: 'Tritium fuelled', group: FC, unit: 'g/h', precision: 0, min: 0, max: 200 },
  { id: 'FUEL.T.GAIN', label: 'Net breeding gain', group: FC, unit: 'g/day', precision: 1, min: -50, max: 50 },
  { id: 'FUEL.TBR', label: 'Breeding ratio', group: FC, precision: 3, min: 0.9, max: 1.2 },
  { id: 'FUEL.T.DAYS', label: 'Store would last (no breeding)', group: FC, unit: 'days', precision: 1, min: 0, max: 99 },
  { id: 'FUEL.T.SHORT', label: 'Tritium short: fuelling with deuterium only', group: FC },
  { id: 'FUEL.T.PLANT', label: 'Tritium plant running', group: FC },
  { id: 'PROT.SPI.ARMED', label: 'Disruption mitigation armed', group: PR },
  // Blanket and helium (stage 3)
  { id: 'BLK.Q', label: 'Heat into the blanket', group: BL, unit: 'MW', precision: 0, min: 0, max: 2800 },
  { id: 'BLK.DECAY', label: 'Activation decay heat', group: BL, unit: 'MW', precision: 1, min: 0, max: 40 },
  { id: 'BLK.T', label: 'Blanket structure', group: BL, unit: '°C', precision: 0, min: 250, max: 800 },
  { id: 'HE.T.OUT', label: 'Helium outlet', group: BL, unit: '°C', precision: 0, min: 250, max: 750 },
  { id: 'HE.T.IN', label: 'Helium inlet', group: BL, unit: '°C', precision: 0, min: 200, max: 700 },
  { id: 'HE.FLOW', label: 'Helium flow', group: BL, unit: '%', precision: 0, min: 0, max: 100 },
  { id: 'HE.Q', label: 'Heat to the helium', group: BL, unit: 'MW', precision: 0, min: 0, max: 2800 },
  { id: 'DUMP.POS.ACT', label: 'Dump valve', group: BL, unit: '%', precision: 0, min: 0, max: 100 },
  { id: 'DUMP.Q', label: 'Dumped past the turbine', group: BL, unit: 'MW', precision: 0, min: 0, max: 2800 },
  // Turbine-generator and house load (stage 3)
  { id: 'TG.RPM', label: 'Turbine speed', group: TG, unit: 'rpm', precision: 0, min: 0, max: 3300 },
  { id: 'TG.BREAKER', label: 'Generator breaker closed', group: TG },
  { id: 'TG.TRIPPED', label: 'Turbine tripped', group: TG },
  { id: 'TG.EFF', label: 'Cycle efficiency', group: TG, unit: '%', precision: 1, min: 0, max: 50 },
  { id: 'GEN.MWE', label: 'Gross output', group: TG, unit: 'MWe', precision: 0, min: 0, max: 1150 },
  { id: 'PLANT.HOUSE', label: 'House load', group: TG, unit: 'MWe', precision: 0, min: 0, max: 400 },
  { id: 'PLANT.NET', label: 'Net output', group: TG, unit: 'MWe', precision: 0, min: -400, max: 1000 },
  { id: 'PLANT.QENG', label: 'Engineering gain', group: TG, precision: 2, min: 0, max: 6 },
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
  // Magnets, cryoplant, heating units, divertor (stage 2)
  { id: 'TF.ON', label: 'Energise the field coils', group: MG, kind: 'switch', default: true },
  { id: 'TF.DUMP', label: 'TF fast discharge', group: MG, kind: 'button', default: false },
  { id: 'QP.ARMED', label: 'Quench protection armed', group: MG, kind: 'switch', default: true },
  { id: 'CRYO.A.RUN', label: 'Refrigerator train A', group: MG, kind: 'switch', default: true },
  { id: 'CRYO.B.RUN', label: 'Refrigerator train B', group: MG, kind: 'switch', default: true },
  ...Array.from({ length: GYROTRONS }, (_, i): InputDef => ({ id: `GYRO.${i + 1}.ON`, label: `Gyrotron ${i + 1} on`, group: HT, kind: 'switch', default: true })),
  ...Array.from({ length: NBI_UNITS }, (_, i): InputDef => ({ id: `NBI.${i + 1}.ON`, label: `Beam ${i + 1} on`, group: HT, kind: 'switch', default: true })),
  { id: 'HEAT.RESET', label: 'Reset tripped heating', group: HT, kind: 'button', default: false },
  { id: 'ELM.RMP', label: 'ELM suppression (RMP coils)', group: DV, kind: 'switch', default: true },
  // Fuel cycle, blanket, turbine (stage 3)
  { id: 'TPLANT.RUN', label: 'Tritium plant running', group: FC, kind: 'switch', default: true },
  { id: 'LI6.ENRICH', label: 'Lithium-6 enrichment', group: FC, kind: 'analog', unit: '%', min: 30, max: 90, step: 1, default: 60, precision: 0 },
  { id: 'CIRC.1.RUN', label: 'Helium circulator 1', group: BL, kind: 'switch', default: true },
  { id: 'CIRC.2.RUN', label: 'Helium circulator 2', group: BL, kind: 'switch', default: true },
  { id: 'DUMP.AUTO', label: 'Dump valve in automatic', group: BL, kind: 'switch', default: true },
  { id: 'DUMP.POS', label: 'Dump valve (manual)', group: BL, kind: 'analog', unit: '%', min: 0, max: 100, step: 1, default: 0, precision: 0 },
  { id: 'TG.RUN', label: 'Turbine run', group: TG, kind: 'switch', default: false },
  { id: 'GEN.SYNC', label: 'Synchronise the generator', group: TG, kind: 'switch', default: false },
  { id: 'TG.LOAD', label: 'Load limit', group: TG, kind: 'analog', unit: 'MWe', min: 0, max: 1100, step: 10, default: 1100, precision: 0 },
  { id: 'TG.TRIP', label: 'Trip the turbine', group: TG, kind: 'button', default: false },
  { id: 'ALARM.ACK', label: 'Acknowledge alarms', group: PR, kind: 'button', default: false },
  ...GAME_INPUTS,
];

/** Starting states: inputs, and the plasma (settled by running the model) for those with one. */
const START: Partial<Record<InitialCondition, { inputs: InputValues; plasma?: { ip: number; n: number; T: number; fT: number }; flux: number }>> = {
  'cold-shutdown': { inputs: { 'TF.ON': false }, flux: FLUX_MAX },
  'hot-standby': { inputs: {}, flux: FLUX_MAX },
  'low-power': { inputs: { 'IP.SP': 6, 'DENS.SP': 0.5, 'ECRH.P': 10 }, plasma: { ip: 6, n: 0.5, T: 2, fT: 0 }, flux: 170 },
  'power-50': {
    inputs: { 'TG.RUN': true, 'GEN.SYNC': true, 'IP.SP': IP_RATED, 'DENS.MODE': DENS_BURN, 'BURN.SP': PFUS_RATED / 2, 'DENS.SP': 1.4, 'FUEL.TFRAC': 50, 'SEED.RATE': 20, 'ECRH.P': 40, 'NBI.P': 20 },
    plasma: { ip: IP_RATED, n: 1.2, T: 13, fT: 0.5 },
    flux: 120,
  },
  'power-100': {
    inputs: { 'TG.RUN': true, 'GEN.SYNC': true, 'IP.SP': IP_RATED, 'DENS.MODE': DENS_BURN, 'BURN.SP': PFUS_RATED, 'DENS.SP': 1.6, 'FUEL.TFRAC': 50, 'SEED.RATE': 20, 'ECRH.P': 40, 'NBI.P': 20 },
    plasma: { ip: IP_RATED, n: 1.6, T: 15, fT: 0.5 },
    flux: 120,
  },
};

export const FUSION_INITIAL_CONDITIONS = ['cold-shutdown', 'hot-standby', 'low-power', 'power-50', 'power-100'] as const satisfies readonly InitialCondition[];

function defaultInputs(ic: InitialCondition): InputValues {
  const base = Object.fromEntries(INPUTS.map((d) => [d.id, d.default]));
  return { ...base, ...(START[ic]?.inputs ?? {}) };
}

const quiet: StepContext = { simTime: 0, emit: () => {} };

/** A plant at a starting state: with a plasma, settled for ten minutes on its controls. */
export function fusionInit(ic: InitialCondition): FusionState {
  const st = START[ic] ?? START['hot-standby']!;
  const s = noPlasma();
  s.m = newMachine(ic !== 'cold-shutdown');
  if (st.plasma) {
    const p = st.plasma;
    // Start with the seeded neon already in, as a plasma at power would be.
    const seed = Number(st.inputs['SEED.RATE'] ?? 0) / 100;
    Object.assign(s, { mode: 'H', ip: p.ip, peakIp: p.ip, n: p.n, fT: p.fT, W: storedEnergy(p.T, p.n), fImp: IMP_INTRINSIC + IMP_SEED_MAX * seed });
    s.ctl.densInt = 0;
    s.ctl.burnInt = p.n;
    // The plant at its rough output, so ten minutes settle it (the generator ramps at 1 MW/s).
    s.b = newBalance(ic === 'power-50' || ic === 'power-100', ic === 'power-100' ? 1050 : ic === 'power-50' ? 520 : 0);
    const inputs = defaultInputs(ic);
    for (let t = 0; t < 600; t += 0.05) {
      s.flux = FLUX_MAX;
      stepFusion(s, inputs, 0.05, quiet);
      if (s.mode === 'none') throw new Error(`Starting state ${ic} did not settle: the plasma ended`);
    }
    // Start with every heating unit healthy, whatever happened while settling.
    const { ecrh, nbiP } = s.m.heat;
    s.m.heat = { ...newMachine(true).heat, ecrh, nbiP };
    s.m.prot.last = '';
    // Fuel-cycle inventories as in steady operation, with a store of one kilogram.
    const f = s.b.fuel;
    Object.assign(f, { store: 1.0, process: Math.max(0, f.injected - f.burn) * T_PROCESS_TAU, blanket: f.bred * T_EXTRACT_TAU });
  }
  s.flux = st.flux;
  s.time = 0;
  s.game = newGameState();
  s.ann = initAnnunciator(ALARMS, activeAlarms(s));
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
  // What the interferometer reads (a fault can make it read low).
  out['PLASMA.N'] = measuredDensity(s);
  out['PLASMA.NG'] = d.greenwald;
  out['PLASMA.NGFRAC'] = d.greenwald > 0 ? measuredDensity(s) / d.greenwald : 0;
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
  readMachine(s, out);
  if (s.ann) readAnnunciator(s.ann, ALARMS, activeAlarms(s), out, s.time);
  out['PROC.STATE'] = procSummary(s.procs);
  readGame(GAME, s, out);
}

function readMachine(s: FusionState, out: TagValues): void {
  const m = s.m ?? newMachine(true);
  const mag = m.mag;
  out['PROT.LAST'] = m.prot.last || '—';
  out['MAG.B'] = mag.B;
  out['MAG.STATE'] = mag.dumping ? 'Fast discharge' : mag.quench >= 0 ? 'Quench' : mag.B >= 0.999 * B0 ? 'At field' : mag.B < 0.01 ? 'Off' : 'Ramping';
  out['MAG.ENERGY'] = fieldEnergy(mag.B);
  out['MAG.DUMPING'] = mag.dumping;
  out['MAG.QUENCH'] = mag.quench >= 0;
  const tmax = Math.max(...mag.coilT);
  out['MAG.T.MAX'] = tmax;
  out['MAG.T.HOTTEST'] = mag.coilT.indexOf(tmax) + 1;
  out['MAG.TCS'] = coilTcs(mag.B);
  out['MAG.MARGIN'] = coilTcs(mag.B) - tmax;
  mag.coilT.forEach((t, i) => (out[`MAG.T.${i + 1}`] = t));
  out['CRYO.HE.T'] = mag.heT;
  out['CRYO.LOAD'] = mag.load;
  out['CRYO.CAPACITY'] = mag.capacity;
  const h = m.heat;
  out['HEAT.ECRH.ACT'] = h.ecrh;
  out['HEAT.NBI.ACT'] = h.nbiP;
  out['HEAT.ECRH.AVAIL'] = h.gyro.filter((u) => u.state === 'on').length * GYRO_MW;
  out['HEAT.NBI.AVAIL'] = h.nbi.filter((u) => u.state === 'on').length * NBI_MW;
  out['HEAT.WALLPLUG'] = h.ecrh / ECRH_EFFICIENCY + h.nbiP / NBI_EFFICIENCY;
  out['HEAT.TRIPPED'] = [...h.gyro, ...h.nbi].filter((u) => u.state === 'trip').length;
  const label = { off: 'OFF', on: 'ON', trip: 'TRIP', restart: 'RESTART' } as const;
  h.gyro.forEach((u, i) => {
    out[`GYRO.${i + 1}.P`] = u.p;
    out[`GYRO.${i + 1}.STATE`] = label[u.state];
  });
  h.nbi.forEach((u, i) => {
    out[`NBI.${i + 1}.P`] = u.p;
    out[`NBI.${i + 1}.STATE`] = label[u.state];
  });
  const d = m.div;
  out['DIV.Q'] = d.q;
  out['DIV.FRAD'] = d.frad * 100;
  out['DIV.DETACHED'] = s.mode !== 'none' && d.frad > 0.97;
  out['DIV.T'] = d.T;
  out['DIV.TPEAK'] = d.peak;
  out['ELM.FREQ'] = d.elmFreq;
  out['ELM.SPIKE'] = d.elmSpike;
  out['DIV.LIFE'] = Math.max(0, 100 - d.used);
  readBalance(s, out);
}

function readBalance(s: FusionState, out: TagValues): void {
  const b = s.b ?? newBalance(false);
  const f = b.fuel;
  const perHour = 3600 * 1000;
  out['FUEL.T.STORE'] = f.store * 1000;
  out['FUEL.T.PROCESS'] = f.process * 1000;
  out['FUEL.T.BLANKET'] = f.blanket * 1000;
  out['FUEL.T.BURN'] = f.burn * perHour;
  out['FUEL.T.BRED'] = f.bred * perHour;
  out['FUEL.T.INJECT'] = f.injected * perHour;
  out['FUEL.T.GAIN'] = (f.bred - f.burn) * 86400 * 1000;
  out['FUEL.TBR'] = f.burn > 0 ? f.bred / f.burn : breedingRatio(60);
  out['FUEL.T.DAYS'] = f.burn > 0 ? Math.min(99, f.store / (f.burn * 86400)) : 99;
  out['FUEL.T.SHORT'] = f.store <= T_STORE_MIN;
  out['FUEL.T.PLANT'] = f.plantRunning;
  out['PROT.SPI.ARMED'] = s.armed?.spi ?? true;
  const h = b.he;
  out['BLK.Q'] = h.qBlanket;
  out['BLK.DECAY'] = h.decay;
  out['BLK.T'] = h.tStruct;
  out['HE.T.OUT'] = h.tOut;
  out['HE.T.IN'] = h.flow > 0 ? h.tOut - Math.max(0, h.qToHelium) / (HE_MCP * h.flow) : h.tOut;
  out['HE.FLOW'] = h.flow * 100;
  out['HE.Q'] = h.qToHelium;
  out['DUMP.POS.ACT'] = h.dump * 100;
  out['DUMP.Q'] = h.qDumped;
  const tg = b.tg;
  out['TG.RPM'] = tg.rpm;
  out['TG.BREAKER'] = tg.breaker;
  out['TG.TRIPPED'] = tg.tripped;
  out['TG.EFF'] = tg.eff * 100;
  out['GEN.MWE'] = tg.mwe;
  out['PLANT.HOUSE'] = b.house;
  out['PLANT.NET'] = b.net;
  out['PLANT.QENG'] = b.house > 0 ? tg.mwe / b.house : 0;
}

/** One plant step: the machine ahead of the plasma, the plasma, then the machine's response. */
export function stepFusion(s: FusionState, operatorInputs: Readonly<InputValues>, dt: number, ctx: StepContext): void {
  // Saves from earlier stages lack the machine, the plant, or the game: fill them in.
  if (!s.m) s.m = newMachine(true);
  if (!s.b) s.b = newBalance(s.d.pfus > 100, 0);
  if (!s.game) s.game = newGameState();
  if (!s.ann) s.ann = initAnnunciator(ALARMS, activeAlarms(s), s.time);
  // Grid auto-dispatch sets the burn (the turbine follows the heat), trimmed on the output.
  const dispatch = autoDispatchSetpoint(GAME, s, operatorInputs);
  if (dispatch === null) s.dispatchTrim = 0;
  else s.dispatchTrim = Math.max(-300, Math.min(300, (s.dispatchTrim ?? 0) + ((dispatch - s.b.tg.mwe) * dt) / 60));
  const inputs = effectiveInputs(s, operatorInputs, dispatch === null ? null : Math.max(0, dispatch * FUSION_PER_MWE + (s.dispatchTrim ?? 0)));
  s.armed = { spi: Boolean(inputs['SPI.ARMED']), qp: Boolean(inputs['QP.ARMED']), vs: Boolean(inputs['VS.AUTO']) };
  if (s.damaged) s.time += dt;
  else stepPlant(s, inputs, dt, ctx);
  stepAnnunciator(s.ann, ALARM_CONFIG, activeAlarms(s), Boolean(inputs['ALARM.ACK']), ctx.emit, { t: s.time, expected: expectedAlarms(s, inputs) });
  stepGame(GAME, s, inputs, dt, ctx);
}

/** The machine ahead of the plasma, the plasma, then the machine's and the plant's response. */
function stepPlant(s: FusionState, inputs: Readonly<InputValues>, dt: number, ctx: StepContext): void {
  stepMachineBefore(s.m, inputs, dt, ctx);
  stepPlasma(s, inputs, dt, ctx);
  if (s.damaged) return;
  const hotspot = fault(s, 'COIL_HOTSPOT') ? { coil: 6, factor: 4 } : null;
  const damage = stepMachineAfter(s.m, { on: s.mode !== 'none', hmode: s.mode === 'H', pfus: s.d.pfus, ploss: s.d.ploss, W: s.W, fImp: s.fImp }, inputs, dt, ctx, hotspot);
  const trains = (inputs['CRYO.A.RUN'] ? 1 : 0) + (inputs['CRYO.B.RUN'] ? 1 : 0);
  const wallplug = s.m.heat.ecrh / ECRH_EFFICIENCY + s.m.heat.nbiP / NBI_EFFICIENCY;
  const request = stepBalance(
    s.b,
    {
      pfus: s.d.pfus,
      pneut: s.d.pfus - s.d.palpha,
      palpha: s.d.palpha,
      paux: s.d.paux,
      reactions: (s.d.pfus * 1e6) / E_FUSION,
      tFuelling: s.mode === 'none' ? 0 : s.ctl.fuel * 1e22 * tritiumFeed(s, inputs),
      cryoTrains: trains,
      heatingWallplug: wallplug,
    },
    inputs,
    dt,
    ctx,
  );
  if (request && s.mode !== 'none' && !s.m.prot.request) s.m.prot.request = request;
  if (damage) {
    s.damaged = damage;
    ctx.emit({ kind: 'message', text: `MACHINE DAMAGED: ${damage}` });
    ctx.emit({ kind: 'slowdown', reason: 'Machine damaged' });
  }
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
    step: stepFusion,
    read: readFusion,
    command: (s: FusionState, _inputs: InputValues, name: string, args: unknown, ctx: StepContext) => {
      if (alarmCommand((s.ann ??= initAnnunciator(ALARMS, activeAlarms(s), s.time)), ALARMS, name, args, s.time, ctx.emit)) return;
      const readTags = () => {
        const out: TagValues = {};
        readFusion(s, out);
        return out;
      };
      if (procedureCommand((s.procs ??= newProcState()), PROCEDURES, name, args, s.time, ctx.emit, readTags)) return;
      const r = gameCommand(GAME, s, name, args, ctx);
      if (!r.handled) throw new Error(`Unknown command: ${name}`);
      return r.result;
    },
    extras: () => ({ procedures: PROCEDURES, ...gameExtras(GAME), ...alarmExtras(ALARM_CONFIG) }),
  };
}
