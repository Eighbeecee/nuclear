/** Unit 3's annunciator windows and the conditions that light them (C6 stage 4). */
import type { AlarmConfig, AlarmDef, AlarmPriority } from '../../../control/annunciator';
import type { InputValues } from '../../../engine/types';
import { coilTcs } from './machine';
import { BLANKET_T_ALARM, DIV_T_ALARM, DIV_T_DAMAGE } from './params';
import type { FusionState } from './plasma';
import { fault, measuredDensity } from './faults';

const WINDOWS: AlarmDef[] = [
  { id: 'TERMINATION', label: 'Plasma terminated (disruption)', group: 'Plasma', log: true },
  { id: 'DISRUPTIVITY', label: 'Disruptivity high (> 0.5)', group: 'Plasma', log: true },
  { id: 'DENSITY_HIGH', label: 'Density near the limit (> 0.9 nG)', group: 'Plasma', log: true },
  { id: 'BETA_HIGH', label: 'βN above 4.2', group: 'Plasma', log: true },
  { id: 'Q95_LOW', label: 'q95 below 3', group: 'Plasma', log: true },
  { id: 'RAD_HIGH', label: 'Radiation above 75 % of heating', group: 'Plasma', log: true },
  { id: 'VERT_POS', label: 'Vertical position beyond 3 cm', group: 'Plasma', log: true },
  { id: 'L_MODE', label: 'L-mode at high current', group: 'Plasma', log: true },
  { id: 'FLUX_LOW', label: 'Solenoid flux under 20 minutes', group: 'Plasma', log: true },
  { id: 'ASH_HIGH', label: 'Helium ash above 6 %', group: 'Plasma' },
  { id: 'SPI_DISARMED', label: 'Disruption mitigation disarmed', group: 'Protection', log: true },
  { id: 'VS_OFF', label: 'Vertical control off', group: 'Protection', log: true },
  { id: 'QP_DISARMED', label: 'Quench protection disarmed', group: 'Protection', log: true },
  { id: 'QUENCH', label: 'TF coil quench', group: 'Magnets', log: true },
  { id: 'TF_DUMP', label: 'TF fast discharge', group: 'Magnets', log: true },
  { id: 'MARGIN_CRIT', label: 'Coil margin below 3 K', group: 'Magnets', log: true },
  { id: 'MARGIN_LOW', label: 'Coil margin below 6 K', group: 'Magnets', log: true },
  { id: 'CRYO_TRAIN', label: 'Refrigerator train stopped', group: 'Magnets', log: true },
  { id: 'HEAT_TRIP', label: 'Heating unit tripped', group: 'Heating', log: true },
  { id: 'DIV_DAMAGE', label: 'Divertor above 1200 °C (erosion)', group: 'Divertor', log: true },
  { id: 'DIV_HOT', label: 'Divertor above 1000 °C', group: 'Divertor', log: true },
  { id: 'ELMS', label: 'ELMs unmitigated', group: 'Divertor' },
  { id: 'BLANKET_HOT', label: 'Blanket structure above 680 °C', group: 'Blanket', log: true },
  { id: 'CIRC_TRIP', label: 'Helium circulator stopped', group: 'Blanket', log: true },
  { id: 'DUMP_OPEN', label: 'Dump valve open at power', group: 'Blanket' },
  { id: 'TG_TRIP', label: 'Turbine-generator tripped', group: 'Turbine', log: true },
  { id: 'TRITIUM_SHORT', label: 'Tritium store empty', group: 'Fuel cycle', log: true },
  { id: 'TRITIUM_LOW', label: 'Tritium store below 200 g', group: 'Fuel cycle', log: true },
  { id: 'TPLANT_OFF', label: 'Tritium plant stopped', group: 'Fuel cycle', log: true },
];

/** Priority 1: act now. Priority 3: for awareness. Everything else is 2. */
const PRIORITY: Record<string, AlarmPriority> = {
  TERMINATION: 1, DISRUPTIVITY: 1, DENSITY_HIGH: 1, BETA_HIGH: 1, VERT_POS: 1, SPI_DISARMED: 1, VS_OFF: 1, QP_DISARMED: 1,
  QUENCH: 1, TF_DUMP: 1, MARGIN_CRIT: 1, DIV_DAMAGE: 1, BLANKET_HOT: 1, TRITIUM_SHORT: 1,
  ASH_HIGH: 3, ELMS: 3, DUMP_OPEN: 3,
};

export const ALARMS: AlarmDef[] = WINDOWS.map((a) => ({ ...a, priority: PRIORITY[a.id] ?? 2 }));

/** Alarm floods: what came first before a plasma termination or a fast discharge, and what follows from what. */
export const ALARM_CONFIG: AlarmConfig = {
  defs: ALARMS,
  firstOut: [
    {
      id: 'termination',
      label: 'Plasma termination',
      trigger: 'TERMINATION',
      members: ['QUENCH', 'TF_DUMP', 'BLANKET_HOT', 'CIRC_TRIP', 'DIV_DAMAGE', 'VS_OFF', 'VERT_POS', 'DENSITY_HIGH', 'BETA_HIGH', 'Q95_LOW', 'RAD_HIGH', 'TRITIUM_SHORT', 'DISRUPTIVITY'],
    },
    { id: 'discharge', label: 'TF fast discharge', trigger: 'TF_DUMP', members: ['QUENCH', 'MARGIN_CRIT', 'MARGIN_LOW', 'CRYO_TRAIN'] },
  ],
  consequences: {
    TERMINATION: ['TG_TRIP', 'DUMP_OPEN', 'FLUX_LOW', 'L_MODE'],
    QUENCH: ['TF_DUMP', 'TERMINATION'],
    TF_DUMP: ['TERMINATION'],
    CIRC_TRIP: ['BLANKET_HOT', 'DUMP_OPEN'],
    TG_TRIP: ['DUMP_OPEN'],
    CRYO_TRAIN: ['MARGIN_LOW'],
    VS_OFF: ['VERT_POS'],
  },
};

/** Windows the operator's own switches explain: equipment stopped by hand. */
export function expectedAlarms(s: FusionState, inputs: Readonly<InputValues>): Record<string, boolean> {
  return {
    CRYO_TRAIN: !fault(s, 'CRYO_A_TRIP') && (!inputs['CRYO.A.RUN'] || !inputs['CRYO.B.RUN']),
    CIRC_TRIP: !fault(s, 'CIRC1_TRIP') && (!inputs['CIRC.1.RUN'] || !inputs['CIRC.2.RUN']),
    TG_TRIP: !inputs['TG.RUN'],
    DUMP_OPEN: !inputs['TG.RUN'] || !inputs['GEN.SYNC'],
    TPLANT_OFF: !fault(s, 'TPLANT_FAIL') && !inputs['TPLANT.RUN'],
    ELMS: !fault(s, 'RMP_FAIL') && !inputs['ELM.RMP'],
  };
}

export function activeAlarms(s: FusionState): Record<string, boolean> {
  const on = s.mode !== 'none';
  const d = s.d;
  const m = s.m;
  const b = s.b;
  const armed = s.armed ?? { spi: true, qp: true, vs: true };
  const tmax = m ? Math.max(...m.mag.coilT) : 20;
  const margin = m ? coilTcs(m.mag.B) - tmax : 99;
  const nMeas = measuredDensity(s);
  return {
    TERMINATION: Boolean(s.lastDisruption && s.time - s.lastDisruption.time < 60 && !on),
    DISRUPTIVITY: on && s.disruptivity > 0.5,
    // What the operator sees: the measured density against the limit.
    DENSITY_HIGH: on && s.ip > 1 && nMeas / Math.max(d.greenwald, 1e-6) > 0.9,
    BETA_HIGH: on && d.betaN > 4.2,
    Q95_LOW: on && s.ip > 1 && d.q95 < 3,
    RAD_HIGH: on && d.prad > 0.75 * (d.palpha + d.paux + d.pohm),
    VERT_POS: on && Math.abs(s.z) > 0.03,
    L_MODE: on && s.mode === 'L' && s.ip > 8,
    FLUX_LOW: on && d.vloop > 1e-6 && s.flux / d.vloop / 60 < 20,
    ASH_HIGH: on && s.fHe > 0.06,
    SPI_DISARMED: on && !armed.spi,
    VS_OFF: on && !armed.vs,
    QP_DISARMED: Boolean(m) && m.mag.B > 0.5 && !armed.qp,
    QUENCH: Boolean(m) && m.mag.quench >= 0,
    TF_DUMP: Boolean(m) && m.mag.dumping,
    MARGIN_CRIT: Boolean(m) && m.mag.B > 0.5 && margin < 3,
    MARGIN_LOW: Boolean(m) && m.mag.B > 0.5 && margin < 6,
    CRYO_TRAIN: Boolean(m) && m.mag.capacity < 29,
    HEAT_TRIP: Boolean(m) && [...m.heat.gyro, ...m.heat.nbi].some((u) => u.state === 'trip'),
    DIV_DAMAGE: Boolean(m) && m.div.peak > DIV_T_DAMAGE,
    DIV_HOT: Boolean(m) && m.div.peak > DIV_T_ALARM,
    ELMS: Boolean(m) && m.div.elmFreq > 0,
    BLANKET_HOT: Boolean(b) && b.he.tStruct > BLANKET_T_ALARM,
    CIRC_TRIP: Boolean(b) && b.he.flow < 1,
    DUMP_OPEN: Boolean(b) && on && b.he.dump > 0.05,
    TG_TRIP: Boolean(b) && b.tg.tripped,
    TRITIUM_SHORT: Boolean(b) && b.fuel.store <= 0.05,
    TRITIUM_LOW: Boolean(b) && b.fuel.store < 0.2,
    TPLANT_OFF: Boolean(b) && !b.fuel.plantRunning,
  };
}
