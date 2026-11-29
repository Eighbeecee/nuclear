/**
 * Unit 2 screens, described as data (panels of widgets bound to tags and
 * inputs) so both themes and every window share them. R0 skeleton screens;
 * the full set arrives in R5.
 */
import type { Screen } from './types';

export const SCREENS: Screen[] = [
  {
    id: 'reactor',
    title: 'Reactor',
    key: '1',
    panels: [
      {
        title: 'Nuclear instruments',
        widgets: [
          { kind: 'value', tag: 'NI.POWER.PCT', big: true },
          { kind: 'value', tag: 'NI.PERIOD.S' },
          { kind: 'slider', input: 'RX.TEST_RHO' },
        ],
      },
      {
        title: 'Power',
        span: 2,
        widgets: [{ kind: 'trend', title: 'Power', unit: '%', log: true, min: 1e-8, max: 200, pens: [{ tag: 'NI.POWER.PCT' }] }],
      },
    ],
  },
  {
    id: 'protection',
    title: 'Protection',
    key: '2',
    panels: [
      {
        title: 'Emergency protection',
        widgets: [
          { kind: 'lamp', tag: 'AZ5.ACTIVE', on: 'AZ-5 ACTIVE', off: 'AZ-5 clear', bad: true },
          { kind: 'value', tag: 'AZ5.CAUSE' },
          { kind: 'button', input: 'AZ5.MANUAL', label: 'AZ-5', style: 'danger' },
          { kind: 'button', input: 'AZ5.RESET', label: 'AZ-5 reset', style: 'primary' },
        ],
      },
    ],
  },
  {
    id: 'scenarios',
    title: 'Learn & scenarios',
    key: '3',
    panels: [
      { title: 'Tutorials', widgets: [{ kind: 'tutorials' }] },
      { title: 'Current scenario', widgets: [{ kind: 'scenario' }] },
      { title: 'Scenario library', span: 2, widgets: [{ kind: 'scenarioList' }] },
      { title: 'Fault injection (sandbox)', widgets: [{ kind: 'faults' }] },
    ],
  },
];
