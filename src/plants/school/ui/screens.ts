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
