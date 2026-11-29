/**
 * Unit 2 screens, described as data (panels of widgets bound to tags and
 * inputs) so both themes and every window share them. R1 screens: the core
 * and its rods; the full set (including the rod selection panel and the
 * axial and zone power maps) arrives in R5.
 */
import type { Screen, Widget } from './types';

const zone = (z: number): Widget => ({ kind: 'value', tag: `CORE.ZONE.${z}` });

/** One circulation loop: drum, flows, then its four pumps (pumps 1–4 on loop 1, 5–8 on loop 2). */
function loopPanels(n: 1 | 2) {
  const first = (n - 1) * 4 + 1;
  return [
    {
      title: `Loop ${n} (${n === 1 ? 'left' : 'right'} half)`,
      widgets: [
        { kind: 'value', tag: `DRUM.${n}.PRESS`, big: true, warn: [0, 7.2], alarm: [0, 7.5] },
        { kind: 'bar', tag: `DRUM.${n}.LEVEL`, min: 0, max: 100, marks: [{ input: `FW.${n}.SP`, label: 'Setpoint' }, { value: 35, label: 'Low' }, { value: 65, label: 'High' }] },
        { kind: 'value', tag: `DRUM.${n}.TEMP` },
        { kind: 'value', tag: `LOOP.${n}.FLOW` },
        { kind: 'value', tag: `LOOP.${n}.HEAT` },
        { kind: 'value', tag: `LOOP.${n}.QUALITY` },
        { kind: 'value', tag: `LOOP.${n}.INLET` },
        { kind: 'value', tag: `LOOP.${n}.CAV`, warn: [1, 100], alarm: [0, 100] },
        { kind: 'value', tag: `STEAM.${n}.FLOW` },
        { kind: 'value', tag: `FW.${n}.FLOW` },
      ],
    },
    {
      title: `Loop ${n} pumps`,
      widgets: [0, 1, 2, 3].flatMap((k) => [
        { kind: 'switch', input: `MCP.${first + k}.RUN` },
        { kind: 'value', tag: `MCP.${first + k}.SPEED` },
        { kind: 'value', tag: `MCP.${first + k}.FLOW` },
        { kind: 'slider', input: `MCP.${first + k}.VALVE` },
      ]),
    },
  ] as Screen['panels'];
}

function turbinePanel(n: 1 | 2): Screen['panels'][number] {
  return {
    title: `Turbine-generator ${n}`,
    widgets: [
      { kind: 'value', tag: `TG.${n}.STATE`, big: true },
      { kind: 'value', tag: `TG.${n}.MWE`, big: true },
      { kind: 'value', tag: `TG.${n}.SPEED` },
      { kind: 'value', tag: `TG.${n}.GV` },
      { kind: 'value', tag: `TG.${n}.STEAM` },
      { kind: 'button', input: `TG.${n}.LATCH`, label: 'Latch / roll', style: 'primary' },
      { kind: 'button', input: `TG.${n}.SYNC`, label: 'Synchronise', style: 'primary' },
      { kind: 'button', input: `TG.${n}.TRIP`, label: 'Trip', style: 'danger' },
      { kind: 'slider', input: `TG.${n}.LOAD`, readback: `TG.${n}.MWE` },
    ],
  };
}

export const SCREENS: Screen[] = [
  {
    id: 'reactor',
    title: 'Reactor',
    key: '1',
    panels: [
      {
        title: 'Nuclear instruments',
        widgets: [
          { kind: 'value', tag: 'NI.POWER.PCT', big: true, warn: [0, 100], alarm: [0, 104] },
          { kind: 'value', tag: 'NI.POWER.WR' },
          { kind: 'value', tag: 'NI.POWER.MW' },
          { kind: 'value', tag: 'NI.PERIOD.S' },
          { kind: 'value', tag: 'CORE.KEFF' },
          { kind: 'value', tag: 'CORE.DESIGN' },
        ],
      },
      {
        title: 'Rod control',
        widgets: [
          { kind: 'value', tag: 'ROD.ORM', big: true, warn: [30, 200], alarm: [15, 200] },
          { kind: 'value', tag: 'ROD.ORM.LIMIT' },
          { kind: 'select', input: 'ROD.GROUP' },
          { kind: 'button', input: 'ROD.OUT', label: '▲ Withdraw' },
          { kind: 'button', input: 'ROD.IN', label: '▼ Insert' },
          { kind: 'value', tag: 'ROD.MOVING' },
        ],
      },
      {
        title: 'Reactivity',
        widgets: [
          { kind: 'value', tag: 'RX.RHO.TOTAL', big: true },
          { kind: 'value', tag: 'RX.RHO.RODS' },
          { kind: 'value', tag: 'RX.RHO.XENON' },
          { kind: 'value', tag: 'RX.RHO.SAMARIUM' },
          { kind: 'value', tag: 'RX.RHO.DOPPLER' },
          { kind: 'value', tag: 'RX.RHO.VOID' },
          { kind: 'value', tag: 'RX.RHO.GRAPHITE' },
          { kind: 'value', tag: 'RX.RHO.COOLANT' },
          { kind: 'value', tag: 'RX.XENON.REL' },
        ],
      },
      {
        title: 'Power shape',
        widgets: [
          { kind: 'value', tag: 'CORE.AO', warn: [-20, 20] },
          { kind: 'value', tag: 'CORE.TILT', warn: [0, 10] },
          { kind: 'value', tag: 'CORE.TILT.LR' },
          { kind: 'value', tag: 'CORE.PEAK' },
          { kind: 'note', text: 'Zone powers, % of rated (inner ring 1–4, outer ring 5–12, counter-clockwise from the east).' },
          ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(zone),
        ],
      },
      {
        title: 'Core temperatures',
        widgets: [
          { kind: 'value', tag: 'CORE.FUEL.AVG' },
          { kind: 'value', tag: 'CORE.FUEL.MAX', warn: [0, 2000], alarm: [0, 2400] },
          { kind: 'value', tag: 'CORE.GRAPHITE.AVG' },
          { kind: 'value', tag: 'CORE.GRAPHITE.MAX', warn: [0, 850] },
          { kind: 'value', tag: 'CORE.COOLANT.AVG' },
          { kind: 'value', tag: 'CORE.VOID.AVG' },
          { kind: 'value', tag: 'CORE.DECAY_HEAT.MW' },
        ],
      },
    ],
  },
  {
    id: 'circulation',
    title: 'Circulation',
    key: '2',
    panels: [
      ...loopPanels(1),
      ...loopPanels(2),
      {
        title: 'Cooldown',
        widgets: [
          { kind: 'switch', input: 'COOLDOWN.RUN' },
          { kind: 'value', tag: 'COOLDOWN.MW' },
          { kind: 'value', tag: 'PUMPS.MW' },
          { kind: 'note', text: 'The cooldown (purification and shutdown cooling) circuit removes heat in proportion to the loop temperature above 40 °C, up to 60 MW. Main circulation pumps add their own heat, about 5.5 MW each.' },
        ],
      },
    ],
  },
  {
    id: 'turbines',
    title: 'Turbines & feed',
    key: '3',
    panels: [
      {
        title: 'Drum pressure control',
        widgets: [
          { kind: 'select', input: 'PRESS.MODE' },
          { kind: 'value', tag: 'PRESS.REG' },
          { kind: 'slider', input: 'PRESS.SP', readback: 'DRUM.1.PRESS' },
          { kind: 'value', tag: 'HDR.PRESS' },
          { kind: 'select', input: 'BRUK.MODE' },
          { kind: 'slider', input: 'BRUK.MAN' },
          { kind: 'value', tag: 'BRUK.POS' },
          { kind: 'value', tag: 'BRUK.FLOW' },
          { kind: 'select', input: 'BRUA.MODE' },
          { kind: 'value', tag: 'BRUA.POS' },
          { kind: 'lamp', tag: 'SAFETY.OPEN', on: 'Main safety valves OPEN', off: 'Main safety valves shut', bad: true },
        ],
      },
      turbinePanel(1),
      turbinePanel(2),
      {
        title: 'Generation',
        widgets: [
          { kind: 'value', tag: 'GEN.MWE', big: true },
          { kind: 'value', tag: 'PLANT.EFFICIENCY' },
          { kind: 'slider', input: 'TG.LOAD.RATE' },
          { kind: 'note', text: 'With the pressure regulator on Turbines, the turbines hold drum pressure and follow the reactor; their load setpoints apply when BRU-K holds pressure.' },
        ],
      },
      {
        title: 'Feedwater',
        widgets: [
          { kind: 'switch', input: 'MFP.RUN' },
          { kind: 'select', input: 'EFW.MODE' },
          { kind: 'lamp', tag: 'EFW.RUNNING', on: 'Emergency feed running', off: 'Emergency feed stopped' },
          ...([1, 2] as const).flatMap((n) => [
            { kind: 'select', input: `FW.${n}.MODE` },
            { kind: 'slider', input: `FW.${n}.SP`, readback: `DRUM.${n}.LEVEL` },
            { kind: 'slider', input: `FW.${n}.MAN` },
            { kind: 'value', tag: `FW.${n}.VALVE` },
          ] as Widget[]),
        ],
      },
    ],
  },
  {
    id: 'protection',
    title: 'Protection',
    key: '4',
    panels: [
      {
        title: 'Emergency protection',
        widgets: [
          { kind: 'lamp', tag: 'AZ5.ACTIVE', on: 'AZ-5 ACTIVE', off: 'AZ-5 clear', bad: true },
          { kind: 'value', tag: 'AZ5.CAUSE' },
          { kind: 'button', input: 'AZ5.MANUAL', label: 'AZ-5', style: 'danger' },
          { kind: 'button', input: 'AZ5.RESET', label: 'AZ-5 reset', style: 'primary' },
          { kind: 'note', text: 'AZ-5 inserts every rod. After a reset, withdraw the emergency (AZ) rods with the rod group selector before restarting.' },
        ],
      },
    ],
  },
  {
    id: 'trends',
    title: 'Trends',
    key: '5',
    panels: [
      { title: 'Power', widgets: [{ kind: 'trend', title: 'Power', unit: '%', log: true, min: 1e-8, max: 200, pens: [{ tag: 'NI.POWER.WR' }] }] },
      {
        title: 'Reactivity',
        widgets: [{ kind: 'trend', title: 'Reactivity', unit: 'pcm', pens: [{ tag: 'RX.RHO.XENON' }, { tag: 'RX.RHO.VOID' }, { tag: 'RX.RHO.DOPPLER' }, { tag: 'RX.RHO.GRAPHITE' }] }],
      },
      { title: 'Margin', widgets: [{ kind: 'trend', title: 'ORM', unit: 'rods', min: 0, pens: [{ tag: 'ROD.ORM' }, { tag: 'ROD.ORM.LIMIT' }] }] },
      { title: 'Shape', widgets: [{ kind: 'trend', title: 'Axial offset and tilt', unit: '%', pens: [{ tag: 'CORE.AO' }, { tag: 'CORE.TILT.LR' }] }] },
      { title: 'Drums', widgets: [{ kind: 'trend', title: 'Drum pressure', unit: 'MPa', pens: [{ tag: 'DRUM.1.PRESS' }, { tag: 'DRUM.2.PRESS' }, { tag: 'HDR.PRESS' }] }] },
      { title: 'Levels', widgets: [{ kind: 'trend', title: 'Drum level', unit: '%', min: 0, max: 100, pens: [{ tag: 'DRUM.1.LEVEL' }, { tag: 'DRUM.2.LEVEL' }] }] },
      {
        title: 'Flows',
        widgets: [{ kind: 'trend', title: 'Loop flow', unit: 'kg/s', min: 0, pens: [{ tag: 'LOOP.1.FLOW' }, { tag: 'LOOP.2.FLOW' }, { tag: 'FW.1.FLOW', label: 'Feed 1 (×5)', scale: 5 }] }],
      },
      { title: 'Generation', widgets: [{ kind: 'trend', title: 'Output', unit: 'MW', min: 0, pens: [{ tag: 'NI.POWER.MW', label: 'Thermal (÷3)', scale: 1 / 3 }, { tag: 'GEN.MWE' }] }] },
    ],
  },
  {
    id: 'scenarios',
    title: 'Learn & scenarios',
    key: '6',
    panels: [
      { title: 'Tutorials', widgets: [{ kind: 'tutorials' }] },
      { title: 'Current scenario', widgets: [{ kind: 'scenario' }] },
      { title: 'Scenario library', span: 2, widgets: [{ kind: 'scenarioList' }] },
      { title: 'Fault injection (sandbox)', widgets: [{ kind: 'faults' }] },
    ],
  },
];
