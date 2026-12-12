/** The grid control centre's screens (C4). */
import type { Screen } from '../../../ui/layout/types';

export const SCREENS: Screen[] = [
  {
    id: 'dispatch',
    title: 'Dispatch',
    key: '1',
    panels: [
      { title: 'Frequency', widgets: [{ kind: 'freqMeter' }] },
      {
        title: 'Frequency recorder',
        span: 2,
        widgets: [{ kind: 'trend', title: 'Frequency', pens: [{ tag: 'SYS.FREQ' }], unit: 'Hz', height: 200 }],
      },
      { title: 'Area controls', widgets: [{ kind: 'gridControls' }] },
      {
        title: 'Area',
        span: 2,
        widgets: [
          { kind: 'value', tag: 'SYS.CLOCK', big: true },
          { kind: 'value', tag: 'SYS.ACE', big: true, warn: [-100, 100], alarm: [-300, 300] },
          { kind: 'value', tag: 'SYS.TIE' },
          { kind: 'value', tag: 'SYS.TIE.SCHED' },
          { kind: 'value', tag: 'SYS.RESERVE', warn: [600, 99999], alarm: [300, 99999] },
          { kind: 'value', tag: 'SYS.LOAD' },
          { kind: 'value', tag: 'SYS.GEN' },
          { kind: 'value', tag: 'SYS.COST.RATE' },
        ],
      },
      { title: 'Generation', span: 3, widgets: [{ kind: 'gridUnits' }] },
      { title: 'Orders to the units', span: 2, widgets: [{ kind: 'gridOrders' }] },
    ],
  },
  {
    id: 'oneline',
    title: 'One-line',
    key: '2',
    panels: [
      { title: 'The area', span: 3, widgets: [{ kind: 'gridOneLine' }] },
      {
        title: 'Recorders',
        span: 3,
        widgets: [
          { kind: 'trend', title: 'Area control error and tie-line', pens: [{ tag: 'SYS.ACE' }, { tag: 'SYS.TIE' }, { tag: 'SYS.TIE.SCHED' }], unit: 'MW' },
          { kind: 'trend', title: 'Units', pens: [{ tag: 'SYS.U1.MWE' }, { tag: 'SYS.U2.MWE' }, { tag: 'SYS.U3.MWE' }], unit: 'MW', min: 0, max: 1100 },
        ],
      },
    ],
  },
  {
    id: 'forecast',
    title: 'Forecast',
    key: '3',
    panels: [
      { title: 'Next six hours', span: 2, widgets: [{ kind: 'loadForecast' }] },
      {
        title: 'Weather and water',
        widgets: [
          { kind: 'value', tag: 'SYS.WIND', big: true },
          { kind: 'value', tag: 'SYS.SOLAR', big: true },
          { kind: 'bar', tag: 'SYS.WATER', min: 0, max: 6000 },
          { kind: 'value', tag: 'SYS.DEMAND' },
        ],
      },
      {
        title: 'Load and renewables',
        span: 3,
        widgets: [{ kind: 'trend', title: 'Load, wind and solar', pens: [{ tag: 'SYS.LOAD' }, { tag: 'SYS.WIND' }, { tag: 'SYS.SOLAR' }, { tag: 'SYS.RESERVE' }], unit: 'MW', min: 0 }],
      },
    ],
  },
  {
    id: 'scenarios',
    title: 'Learn & scenarios',
    key: '4',
    panels: [
      { title: 'Tutorial', span: 3, widgets: [{ kind: 'tutorials' }] },
      { title: 'Grid scenarios', span: 3, widgets: [{ kind: 'gridScenarios' }] },
    ],
  },
];
