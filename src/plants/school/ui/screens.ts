/** Reactor school's screens (C5): the course overview, then one per written chapter. */
import { CHAPTERS } from '../../../school/chapters';
import type { Chapter } from '../../../school/types';
import type { Panel, Screen, Widget } from '../../../ui/layout/types';

/** The bench beside a chapter: the shell's own controls and readouts on the school model. */
const BENCH: Record<string, { title: string; widgets: Widget[] }> = {
  chain: {
    title: 'Bench: a chain of neutrons',
    widgets: [
      { kind: 'slider', input: 'CHAIN.K.SET' },
      { kind: 'switch', input: 'CHAIN.SOURCE' },
      { kind: 'button', input: 'CHAIN.RESET', style: 'primary' },
      { kind: 'value', tag: 'CHAIN.N', big: true },
      { kind: 'value', tag: 'CHAIN.GEN' },
      { kind: 'value', tag: 'CHAIN.RHO' },
      { kind: 'value', tag: 'CHAIN.SETTLE' },
      { kind: 'trend', title: 'Neutrons per generation', pens: [{ tag: 'CHAIN.N' }], log: true, height: 170 },
    ],
  },
  moderation: {
    title: 'Bench: boil the coolant',
    widgets: [
      { kind: 'slider', input: 'MOD.VOID.SET' },
      { kind: 'school', part: 'modCurve' },
      { kind: 'value', tag: 'MOD.RHO.PWR' },
      { kind: 'value', tag: 'MOD.BETA.PWR' },
      { kind: 'value', tag: 'MOD.RHO.RBMK86' },
      { kind: 'value', tag: 'MOD.BETA.RBMK86' },
      { kind: 'value', tag: 'MOD.RHO.RBMKUP' },
      { kind: 'value', tag: 'MOD.BETA.RBMKUP' },
    ],
  },
  kinetics: {
    title: 'Bench: point kinetics',
    widgets: [
      { kind: 'slider', input: 'KIN.RHO.SET' },
      { kind: 'select', input: 'KIN.FUEL' },
      { kind: 'switch', input: 'KIN.DELAYED' },
      { kind: 'button', input: 'KIN.RESET', style: 'primary' },
      { kind: 'value', tag: 'KIN.N', big: true },
      { kind: 'value', tag: 'KIN.PERIOD' },
      { kind: 'value', tag: 'KIN.SUR' },
      { kind: 'value', tag: 'KIN.DOLLARS' },
      { kind: 'value', tag: 'KIN.BETA' },
      { kind: 'lamp', tag: 'KIN.PROMPT', bad: true },
      { kind: 'lamp', tag: 'KIN.RUNAWAY', bad: true },
      { kind: 'trend', title: 'Relative power', pens: [{ tag: 'KIN.N' }], log: true, height: 170 },
    ],
  },
  rods: {
    title: 'Bench: rods and boron',
    widgets: [
      { kind: 'slider', input: 'RODS.INSERT.SET' },
      { kind: 'slider', input: 'RODS.BORON.SET' },
      { kind: 'school', part: 'rodCurve' },
      { kind: 'value', tag: 'RODS.WORTH' },
      { kind: 'value', tag: 'RODS.DIFF' },
      { kind: 'value', tag: 'RODS.BORONW' },
      { kind: 'value', tag: 'RODS.NET', big: true, warn: [-25, 25] },
      { kind: 'lamp', tag: 'RODS.CRIT' },
      { kind: 'value', tag: 'RODS.SDM' },
    ],
  },
  feedback: {
    title: 'Bench: three cores, one step',
    widgets: [
      { kind: 'select', input: 'FB.POWER' },
      { kind: 'slider', input: 'FB.STEP.SET' },
      { kind: 'button', input: 'FB.ADD', style: 'primary' },
      { kind: 'button', input: 'FB.RESET' },
      { kind: 'value', tag: 'FB.U1.P' },
      { kind: 'value', tag: 'FB.U2UP.P' },
      { kind: 'value', tag: 'FB.U286.P' },
      { kind: 'lamp', tag: 'FB.U286.TRIP', bad: true },
      { kind: 'trend', title: 'Power, % of rated', pens: [{ tag: 'FB.U1.P', label: 'Unit 1' }, { tag: 'FB.U2UP.P', label: 'Unit 2 upgraded' }, { tag: 'FB.U286.P', label: 'Unit 2 1986' }], unit: '%', min: 0, height: 190 },
      { kind: 'value', tag: 'FB.U1.RHO' },
      { kind: 'value', tag: 'FB.U2UP.RHO' },
      { kind: 'value', tag: 'FB.U286.RHO' },
    ],
  },
  channel: {
    title: 'Bench: one fuel channel',
    widgets: [
      { kind: 'select', input: 'CH.TYPE' },
      { kind: 'slider', input: 'CH.POWER.SET' },
      { kind: 'slider', input: 'CH.FLOW.SET' },
      { kind: 'bar', tag: 'CH.MARGIN', min: 0, max: 4, marks: [{ value: 1, label: 'Crisis' }] },
      { kind: 'lamp', tag: 'CH.CRISIS', bad: true },
      { kind: 'value', tag: 'CH.TIN' },
      { kind: 'value', tag: 'CH.TOUT' },
      { kind: 'value', tag: 'CH.TSAT' },
      { kind: 'value', tag: 'CH.SUBCOOL' },
      { kind: 'value', tag: 'CH.QUALITY' },
      { kind: 'bar', tag: 'CH.CLAD', min: 250, max: 1200 },
      { kind: 'bar', tag: 'CH.FUEL', min: 250, max: 2800, marks: [{ value: 2800, label: 'Melts' }] },
    ],
  },
};

function chapterScreen(ch: Chapter, key: string): Screen {
  const bench = ch.bench ? BENCH[ch.bench] : undefined;
  const panels: Panel[] = [
    { title: `${ch.number}. ${ch.title}`, span: 2, widgets: [{ kind: 'school', part: 'cards', chapter: ch.id }] },
    ...(bench ? [{ title: bench.title, widgets: bench.widgets }] : []),
    { title: 'Two answers', widgets: [{ kind: 'school', part: 'compare', chapter: ch.id }] },
    { title: 'Check', span: 2, widgets: [{ kind: 'school', part: 'checks', chapter: ch.id }] },
    { title: 'Try it on the plant', span: 3, widgets: [{ kind: 'school', part: 'bridges', chapter: ch.id }] },
  ];
  return { id: ch.id, title: `${ch.number} ${ch.short ?? ch.title}`, key, panels };
}

export const SCREENS: Screen[] = [
  { id: 'course', title: 'Course', key: '0', panels: [{ title: 'Reactor school', span: 3, widgets: [{ kind: 'school', part: 'overview' }] }] },
  ...CHAPTERS.filter((c) => !c.coming).map((c) => chapterScreen(c, String(c.number % 10))),
];
