/** Unit 3's screens (C6): overview, plasma, magnets, heating, fuel cycle, blanket and power, divertor and protection, trends. */
import type { Screen } from '../../../ui/layout/types';

export const SCREENS: Screen[] = [
  {
    id: 'overview',
    title: 'Overview',
    key: '1',
    panels: [
      { title: 'Unit status', span: 3, widgets: [{ kind: 'unitStatus' }] },
      { title: 'Plasma', span: 2, widgets: [{ kind: 'plasmaSection' }] },
      {
        title: 'Burn',
        widgets: [
          { kind: 'value', tag: 'FUS.P', big: true },
          { kind: 'value', tag: 'FUS.Q', big: true },
          { kind: 'value', tag: 'PLASMA.MODE' },
          { kind: 'select', input: 'DENS.MODE' },
          { kind: 'slider', input: 'BURN.SP', readback: 'FUS.P' },
          { kind: 'slider', input: 'FUEL.TFRAC', readback: 'PLASMA.FT' },
          { kind: 'value', tag: 'PLASMA.T' },
          { kind: 'value', tag: 'PLASMA.W' },
        ],
      },
      {
        title: 'Current and heating',
        widgets: [
          { kind: 'button', input: 'PLASMA.BREAKDOWN', style: 'primary' },
          { kind: 'slider', input: 'IP.SP', readback: 'PLASMA.IP' },
          { kind: 'slider', input: 'IP.RATE' },
          { kind: 'slider', input: 'ECRH.P' },
          { kind: 'slider', input: 'NBI.P' },
          { kind: 'bar', tag: 'CS.FLUX', marks: [{ value: 150, label: 'Breakdown' }] },
          { kind: 'value', tag: 'CS.MINUTES', warn: [20, 1000] },
          { kind: 'value', tag: 'CD.FNI' },
        ],
      },
      {
        title: 'Limits',
        widgets: [
          { kind: 'bar', tag: 'DISRUPT.INDEX', min: 0, max: 1, marks: [{ value: 0.5, label: 'Warn' }, { value: 0.9, label: 'Mitigate' }] },
          { kind: 'bar', tag: 'PLASMA.NGFRAC', min: 0, max: 1.1, marks: [{ value: 0.85, label: 'Guard' }, { value: 1, label: 'Limit' }] },
          { kind: 'bar', tag: 'PLASMA.BETAN', min: 0, max: 5, marks: [{ value: 4.2, label: 'Warn' }, { value: 4.8, label: 'Limit' }] },
          { kind: 'value', tag: 'PLASMA.Q95', warn: [3, 99], alarm: [2.2, 99] },
          { kind: 'value', tag: 'PLASMA.Z', warn: [-3, 3], alarm: [-10, 10] },
        ],
      },
      {
        title: 'Protection',
        widgets: [
          { kind: 'switch', input: 'SPI.ARMED' },
          { kind: 'switch', input: 'VS.AUTO' },
          { kind: 'button', input: 'SPI.FIRE', style: 'danger' },
          { kind: 'value', tag: 'DISRUPT.LAST' },
          { kind: 'value', tag: 'WALL.LIFE', warn: [80, 101], alarm: [50, 101] },
        ],
      },
      {
        title: 'Power',
        span: 2,
        widgets: [{ kind: 'trend', title: 'Fusion and heating power', pens: [{ tag: 'FUS.P', label: 'Fusion' }, { tag: 'FUS.PALPHA', label: 'Alpha' }, { tag: 'HEAT.PAUX', label: 'External' }, { tag: 'PLASMA.PRAD', label: 'Radiated' }], unit: 'MW', min: 0, height: 180 }],
      },
    ],
  },
  {
    id: 'plasma',
    title: 'Plasma',
    key: '2',
    panels: [
      { title: 'Operating envelope', span: 2, widgets: [{ kind: 'envelope' }] },
      { title: 'Cross-section', widgets: [{ kind: 'plasmaSection' }] },
      {
        title: 'Fuelling and exhaust',
        widgets: [
          { kind: 'select', input: 'DENS.MODE' },
          { kind: 'slider', input: 'DENS.SP', readback: 'PLASMA.N' },
          { kind: 'slider', input: 'FUEL.RATE', readback: 'FUEL.RATE.ACT' },
          { kind: 'slider', input: 'FUEL.TFRAC', readback: 'PLASMA.FT' },
          { kind: 'slider', input: 'SEED.RATE' },
          { kind: 'slider', input: 'PUMP.SPEED' },
          { kind: 'value', tag: 'PLASMA.N' },
          { kind: 'value', tag: 'PLASMA.NG' },
          { kind: 'value', tag: 'PLASMA.FHE', warn: [0, 6] },
          { kind: 'value', tag: 'PLASMA.FIMP' },
          { kind: 'value', tag: 'PLASMA.ZEFF' },
        ],
      },
      {
        title: 'Power balance',
        widgets: [
          { kind: 'value', tag: 'FUS.PALPHA' },
          { kind: 'value', tag: 'HEAT.PAUX' },
          { kind: 'value', tag: 'HEAT.POHM' },
          { kind: 'value', tag: 'PLASMA.PRAD' },
          { kind: 'value', tag: 'PLASMA.PLOSS' },
          { kind: 'value', tag: 'PLASMA.PLH' },
          { kind: 'value', tag: 'PLASMA.LHMARGIN', warn: [1.3, 99] },
          { kind: 'value', tag: 'PLASMA.TAUE' },
          { kind: 'value', tag: 'FUS.PNEUT' },
        ],
      },
      {
        title: 'Current',
        widgets: [
          { kind: 'value', tag: 'PLASMA.IP', big: true },
          { kind: 'value', tag: 'CD.IBS' },
          { kind: 'value', tag: 'CD.ICD' },
          { kind: 'value', tag: 'CD.FNI' },
          { kind: 'value', tag: 'CD.VLOOP' },
          { kind: 'bar', tag: 'CS.FLUX' },
          { kind: 'value', tag: 'CS.MINUTES', warn: [20, 1000] },
        ],
      },
      {
        title: 'Limits',
        widgets: [
          { kind: 'bar', tag: 'LIMIT.DENSITY', min: 0, max: 1 },
          { kind: 'bar', tag: 'LIMIT.BETA', min: 0, max: 1 },
          { kind: 'bar', tag: 'LIMIT.Q', min: 0, max: 1 },
          { kind: 'bar', tag: 'LIMIT.RAD', min: 0, max: 1 },
          { kind: 'bar', tag: 'LIMIT.VERT', min: 0, max: 1 },
          { kind: 'switch', input: 'VS.AUTO' },
        ],
      },
      {
        title: 'Trends',
        span: 3,
        widgets: [
          { kind: 'trend', title: 'Temperature and density', pens: [{ tag: 'PLASMA.T', label: 'T (keV)' }, { tag: 'PLASMA.N', label: 'n (10²⁰/m³) × 10', scale: 10 }], min: 0, height: 160 },
          { kind: 'trend', title: 'Stability', pens: [{ tag: 'PLASMA.BETAN', label: 'βN' }, { tag: 'PLASMA.NGFRAC', label: 'n / nG × 4', scale: 4 }, { tag: 'DISRUPT.INDEX', label: 'Disruptivity × 4', scale: 4 }], min: 0, max: 5, height: 160 },
        ],
      },
    ],
  },
  {
    id: 'magnets',
    title: 'Magnets & cryo',
    key: '3',
    panels: [
      { title: 'Toroidal field coils', widgets: [{ kind: 'magnetRing' }] },
      {
        title: 'Field',
        widgets: [
          { kind: 'value', tag: 'MAG.STATE' },
          { kind: 'value', tag: 'MAG.B', big: true },
          { kind: 'value', tag: 'MAG.ENERGY' },
          { kind: 'switch', input: 'TF.ON' },
          { kind: 'switch', input: 'QP.ARMED' },
          { kind: 'button', input: 'TF.DUMP', style: 'danger' },
          { kind: 'lamp', tag: 'MAG.DUMPING', on: 'Fast discharge in progress', off: 'No discharge', bad: true },
          { kind: 'lamp', tag: 'MAG.QUENCH', on: 'QUENCH', off: 'No quench', bad: true },
        ],
      },
      {
        title: 'Cryoplant',
        widgets: [
          { kind: 'switch', input: 'CRYO.A.RUN' },
          { kind: 'switch', input: 'CRYO.B.RUN' },
          { kind: 'bar', tag: 'CRYO.LOAD', min: 0, max: 35, marks: [{ tag: 'CRYO.CAPACITY', label: 'Capacity' }] },
          { kind: 'value', tag: 'CRYO.CAPACITY' },
          { kind: 'value', tag: 'CRYO.HE.T', warn: [0, 19] },
          { kind: 'value', tag: 'MAG.T.MAX', warn: [0, 26], alarm: [0, 29] },
          { kind: 'value', tag: 'MAG.TCS' },
          { kind: 'bar', tag: 'MAG.MARGIN', min: 0, max: 15, marks: [{ value: 3, label: 'Alarm' }, { value: 6, label: 'Warn' }] },
        ],
      },
      {
        title: 'Coil temperatures',
        span: 3,
        widgets: [
          { kind: 'trend', title: 'Coils and helium', pens: [{ tag: 'MAG.T.MAX', label: 'Hottest coil' }, { tag: 'MAG.TCS', label: 'Current sharing' }, { tag: 'CRYO.HE.T', label: 'Helium supply' }], unit: 'K', min: 15, height: 170 },
          { kind: 'trend', title: 'Field', pens: [{ tag: 'MAG.B' }], unit: 'T', min: 0, max: 6.5, height: 120 },
        ],
      },
    ],
  },
  {
    id: 'heating',
    title: 'Heating & CD',
    key: '4',
    panels: [
      { title: 'Heating units', span: 2, widgets: [{ kind: 'heatingBank' }] },
      {
        title: 'Setpoints',
        widgets: [
          { kind: 'slider', input: 'ECRH.P', readback: 'HEAT.ECRH.ACT' },
          { kind: 'value', tag: 'HEAT.ECRH.AVAIL' },
          { kind: 'slider', input: 'NBI.P', readback: 'HEAT.NBI.ACT' },
          { kind: 'value', tag: 'HEAT.NBI.AVAIL' },
          { kind: 'button', input: 'HEAT.RESET', style: 'primary' },
          { kind: 'value', tag: 'HEAT.TRIPPED', warn: [0, 0.5] },
          { kind: 'value', tag: 'HEAT.WALLPLUG' },
        ],
      },
      {
        title: 'Current drive',
        widgets: [
          { kind: 'value', tag: 'PLASMA.IP', big: true },
          { kind: 'value', tag: 'CD.ICD' },
          { kind: 'value', tag: 'CD.IBS' },
          { kind: 'value', tag: 'CD.FNI' },
          { kind: 'value', tag: 'CD.VLOOP' },
          { kind: 'bar', tag: 'CS.FLUX', marks: [{ value: 150, label: 'Breakdown' }] },
          { kind: 'value', tag: 'CS.MINUTES', warn: [20, 1000] },
        ],
      },
      {
        title: 'Power',
        span: 2,
        widgets: [{ kind: 'trend', title: 'Heating', pens: [{ tag: 'HEAT.ECRH.ACT', label: 'ECRH' }, { tag: 'HEAT.NBI.ACT', label: 'Beams' }, { tag: 'FUS.PALPHA', label: 'Alpha ÷ 10', scale: 0.1 }], unit: 'MW', min: 0, height: 170 }],
      },
    ],
  },
  {
    id: 'fuel',
    title: 'Fuel cycle',
    key: '5',
    panels: [
      { title: 'Tritium ledger', span: 2, widgets: [{ kind: 'tritiumLedger' }] },
      {
        title: 'Fuel',
        widgets: [
          { kind: 'slider', input: 'FUEL.TFRAC', readback: 'PLASMA.FT' },
          { kind: 'switch', input: 'TPLANT.RUN' },
          { kind: 'slider', input: 'LI6.ENRICH' },
          { kind: 'value', tag: 'FUEL.TBR' },
          { kind: 'value', tag: 'FUEL.T.GAIN', warn: [0, 1e9] },
          { kind: 'value', tag: 'FUEL.T.DAYS' },
          { kind: 'lamp', tag: 'FUEL.T.SHORT', on: 'Tritium short: deuterium only', off: 'Tritium available', bad: true },
          { kind: 'value', tag: 'PLASMA.FHE' },
        ],
      },
      {
        title: 'Inventories',
        span: 3,
        widgets: [
          { kind: 'trend', title: 'Tritium in store', pens: [{ tag: 'FUEL.T.STORE' }], unit: 'g', height: 150 },
          { kind: 'trend', title: 'In processing and in the blanket', pens: [{ tag: 'FUEL.T.PROCESS', label: 'Processing' }, { tag: 'FUEL.T.BLANKET', label: 'Blanket' }], unit: 'g', min: 0, height: 150 },
        ],
      },
    ],
  },
  {
    id: 'plant',
    title: 'Blanket & power',
    key: '6',
    panels: [
      { title: 'Power flow', span: 3, widgets: [{ kind: 'powerFlow' }] },
      {
        title: 'Blanket and helium',
        widgets: [
          { kind: 'switch', input: 'CIRC.1.RUN' },
          { kind: 'switch', input: 'CIRC.2.RUN' },
          { kind: 'value', tag: 'HE.FLOW' },
          { kind: 'bar', tag: 'BLK.T', min: 250, max: 800, marks: [{ value: 680, label: 'Alarm' }, { value: 720, label: 'Trip' }] },
          { kind: 'value', tag: 'HE.T.OUT', warn: [560, 630] },
          { kind: 'value', tag: 'HE.T.IN' },
          { kind: 'value', tag: 'BLK.Q' },
          { kind: 'value', tag: 'BLK.DECAY' },
        ],
      },
      {
        title: 'Turbine-generator',
        widgets: [
          { kind: 'switch', input: 'TG.RUN' },
          { kind: 'switch', input: 'GEN.SYNC' },
          { kind: 'slider', input: 'TG.LOAD', readback: 'GEN.MWE' },
          { kind: 'bar', tag: 'TG.RPM', min: 0, max: 3300, marks: [{ value: 3000, label: 'Sync' }] },
          { kind: 'lamp', tag: 'TG.BREAKER', on: 'Breaker closed', off: 'Breaker open' },
          { kind: 'lamp', tag: 'TG.TRIPPED', on: 'TRIPPED', off: 'Not tripped', bad: true },
          { kind: 'value', tag: 'TG.EFF' },
          { kind: 'button', input: 'TG.TRIP', style: 'danger' },
        ],
      },
      {
        title: 'Heat rejection and output',
        widgets: [
          { kind: 'switch', input: 'DUMP.AUTO' },
          { kind: 'slider', input: 'DUMP.POS', readback: 'DUMP.POS.ACT' },
          { kind: 'value', tag: 'DUMP.Q' },
          { kind: 'value', tag: 'GEN.MWE' },
          { kind: 'value', tag: 'PLANT.HOUSE' },
          { kind: 'value', tag: 'PLANT.NET', big: true },
          { kind: 'value', tag: 'PLANT.QENG' },
        ],
      },
      {
        title: 'Trends',
        span: 3,
        widgets: [
          { kind: 'trend', title: 'Output', pens: [{ tag: 'GEN.MWE', label: 'Gross' }, { tag: 'PLANT.NET', label: 'Net' }, { tag: 'PLANT.HOUSE', label: 'House load' }], unit: 'MWe', height: 160 },
          { kind: 'trend', title: 'Temperatures', pens: [{ tag: 'BLK.T', label: 'Blanket structure' }, { tag: 'HE.T.OUT', label: 'Helium out' }, { tag: 'HE.T.IN', label: 'Helium in' }], unit: '°C', height: 160 },
        ],
      },
    ],
  },
  {
    id: 'protection',
    title: 'Divertor & protection',
    key: '7',
    panels: [
      {
        title: 'Divertor',
        widgets: [
          { kind: 'bar', tag: 'DIV.TPEAK', min: 0, max: 2000, marks: [{ value: 1000, label: 'Alarm' }, { value: 1200, label: 'Damage' }, { value: 1500, label: 'Trip' }] },
          { kind: 'value', tag: 'DIV.T' },
          { kind: 'value', tag: 'DIV.Q', warn: [0, 10], alarm: [0, 15] },
          { kind: 'value', tag: 'DIV.FRAD' },
          { kind: 'lamp', tag: 'DIV.DETACHED', on: 'Detached', off: 'Attached' },
          { kind: 'slider', input: 'SEED.RATE' },
          { kind: 'value', tag: 'DIV.LIFE', warn: [90, 101], alarm: [50, 101] },
        ],
      },
      {
        title: 'ELMs',
        widgets: [
          { kind: 'switch', input: 'ELM.RMP' },
          { kind: 'value', tag: 'ELM.FREQ' },
          { kind: 'value', tag: 'ELM.SPIKE', warn: [0, 300] },
          { kind: 'value', tag: 'PLASMA.MODE' },
        ],
      },
      {
        title: 'Protection',
        widgets: [
          { kind: 'switch', input: 'SPI.ARMED' },
          { kind: 'switch', input: 'QP.ARMED' },
          { kind: 'switch', input: 'VS.AUTO' },
          { kind: 'button', input: 'SPI.FIRE', style: 'danger' },
          { kind: 'value', tag: 'PROT.LAST' },
          { kind: 'value', tag: 'DISRUPT.LAST' },
          { kind: 'value', tag: 'DISRUPT.COUNT' },
          { kind: 'value', tag: 'WALL.LIFE', warn: [80, 101], alarm: [50, 101] },
        ],
      },
      {
        title: 'Divertor temperature',
        span: 3,
        widgets: [{ kind: 'trend', title: 'Target surface', pens: [{ tag: 'DIV.TPEAK', label: 'Peak (with ELMs)' }, { tag: 'DIV.T', label: 'Steady' }], unit: '°C', min: 0, height: 170 }],
      },
    ],
  },
  {
    id: 'trends',
    title: 'Trends',
    key: '8',
    panels: [
      {
        title: 'Trends',
        span: 3,
        widgets: [
          { kind: 'trend', title: 'Fusion power', pens: [{ tag: 'FUS.P' }, { tag: 'FUS.PALPHA', label: 'Alpha heating' }], unit: 'MW', min: 0, height: 180 },
          { kind: 'trend', title: 'Plasma current and solenoid flux', pens: [{ tag: 'PLASMA.IP', label: 'Ip (MA)' }, { tag: 'CS.FLUX', label: 'Flux (Wb) ÷ 20', scale: 0.05 }], min: 0, height: 180 },
          { kind: 'trend', title: 'Vertical position', pens: [{ tag: 'PLASMA.Z' }], unit: 'cm', height: 140 },
          { kind: 'trend', title: 'Ash and impurities', pens: [{ tag: 'PLASMA.FHE', label: 'Helium %' }, { tag: 'PLASMA.ZEFF', label: 'Zeff' }], min: 0, height: 140 },
        ],
      },
    ],
  },
];
