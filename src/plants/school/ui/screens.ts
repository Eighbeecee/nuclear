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
      { kind: 'trend', title: 'Neutrons per generation', pens: [{ tag: 'CHAIN.N' }], log: true, height: 170, span: 120 },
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
      { kind: 'trend', title: 'Relative power', pens: [{ tag: 'KIN.N' }], log: true, height: 170, span: 300 },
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
      { kind: 'trend', title: 'Power, % of rated', pens: [{ tag: 'FB.U1.P', label: 'Unit 1' }, { tag: 'FB.U2UP.P', label: 'Unit 2 upgraded' }, { tag: 'FB.U286.P', label: 'Unit 2 1986' }], unit: '%', min: 0, height: 190, span: 300 },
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
  droop: {
    title: 'Bench: two units, one grid',
    widgets: [
      { kind: 'select', input: 'CY.DROOP' },
      { kind: 'slider', input: 'CY.STEP.SET' },
      { kind: 'button', input: 'CY.RESET' },
      { kind: 'value', tag: 'CY.FREQ', big: true, warn: [49.8, 50.2] },
      { kind: 'value', tag: 'CY.SETTLE' },
      { kind: 'trend', title: 'Grid frequency', pens: [{ tag: 'CY.FREQ' }], unit: 'Hz', height: 160, span: 120 },
      { kind: 'value', tag: 'CY.U1.MWE' },
      { kind: 'value', tag: 'CY.U1.MWT' },
      { kind: 'value', tag: 'CY.U2.MWE' },
      { kind: 'value', tag: 'CY.U2.MWT' },
      { kind: 'value', tag: 'CY.LOAD' },
    ],
  },
  xenon: {
    title: 'Bench: xenon (1 s = 10 min)',
    widgets: [
      { kind: 'slider', input: 'XE.POWER.SET' },
      { kind: 'switch', input: 'XE.RUN' },
      { kind: 'button', input: 'XE.RESET' },
      { kind: 'value', tag: 'XE.HOURS', big: true },
      { kind: 'value', tag: 'XE.WORTH', big: true },
      { kind: 'trend', title: 'Xenon and samarium, pcm (each real minute is 10 hours)', pens: [{ tag: 'XE.WORTH', label: 'Xenon' }, { tag: 'XE.SM', label: 'Samarium' }], unit: 'pcm', max: 0, height: 170, span: 600 },
      { kind: 'value', tag: 'XE.SM' },
      { kind: 'value', tag: 'XE.IODINE' },
      { kind: 'value', tag: 'XE.RESERVE' },
      { kind: 'lamp', tag: 'XE.CANSTART', on: 'Restart possible', off: 'Iodine pit: no restart' },
    ],
  },
  burn: {
    title: 'Bench: light a burn',
    widgets: [
      { kind: 'slider', input: 'FB.HEAT.SET' },
      { kind: 'slider', input: 'FB.DENS.SET' },
      { kind: 'slider', input: 'FB.TAU.SET' },
      { kind: 'button', input: 'FB.RESET' },
      { kind: 'value', tag: 'FB.T', big: true },
      { kind: 'value', tag: 'FB.PFUS', big: true },
      { kind: 'lamp', tag: 'FB.IGNITED', on: 'Ignited', off: 'Not ignited' },
      { kind: 'value', tag: 'FB.Q' },
      { kind: 'trend', title: 'Alpha heating against the losses', pens: [{ tag: 'FB.PALPHA', label: 'Alpha heating' }, { tag: 'FB.PCOND', label: 'Conduction' }, { tag: 'FB.PBREM', label: 'X-rays' }], unit: 'MW', min: 0, height: 170, span: 180 },
      { kind: 'value', tag: 'FB.PALPHA' },
      { kind: 'value', tag: 'FB.PHEAT' },
      { kind: 'value', tag: 'FB.PCOND' },
      { kind: 'value', tag: 'FB.PBREM' },
      { kind: 'value', tag: 'FB.TAU' },
      { kind: 'value', tag: 'FB.TRIPLE' },
    ],
  },
  decay: {
    title: 'Bench: after the shutdown',
    widgets: [
      { kind: 'select', input: 'DH.SPEED' },
      { kind: 'button', input: 'DH.RESET' },
      { kind: 'value', tag: 'DH.TIME', big: true },
      { kind: 'value', tag: 'DH.PCT', big: true },
      { kind: 'value', tag: 'DH.MW1' },
      { kind: 'value', tag: 'DH.MW2' },
      { kind: 'value', tag: 'DH.HEATUP' },
      { kind: 'value', tag: 'DH.BOILOFF' },
      { kind: 'trend', title: 'Decay heat, % of full power (real time; set the clock above)', pens: [{ tag: 'DH.PCT' }], unit: '%', min: 0, height: 160, span: 600 },
    ],
  },
};

function chapterScreen(ch: Chapter, key: string | undefined): Screen {
  const bench = ch.bench ? BENCH[ch.bench] : undefined;
  const panels: Panel[] = [
    { title: `${ch.number}. ${ch.title}`, span: 2, widgets: [{ kind: 'school', part: 'cards', chapter: ch.id }] },
    ...(bench ? [{ title: bench.title, widgets: bench.widgets }] : []),
    { title: ch.compare.some((r) => r.fusion) ? 'Three answers' : 'Two answers', widgets: [{ kind: 'school', part: 'compare', chapter: ch.id }] },
    { title: 'Check', span: 2, widgets: [{ kind: 'school', part: 'checks', chapter: ch.id }] },
    { title: ch.final ? 'Your first shift' : 'Try it on the plant', span: 3, widgets: [{ kind: 'school', part: 'bridges', chapter: ch.id }] },
  ];
  return { id: ch.id, title: `${ch.number} ${ch.short ?? ch.title}`, key, panels };
}

/** The course's final check, and the certificate it earns. */
function finalScreen(ch: Chapter): Screen {
  return {
    id: 'final',
    title: 'Final check',
    panels: [
      { title: 'Final check', span: 2, widgets: [{ kind: 'school', part: 'final', chapter: ch.id }] },
      { title: 'Certificate', widgets: [{ kind: 'school', part: 'certificate', chapter: ch.id }] },
    ],
  };
}

export const SCREENS: Screen[] = [
  { id: 'course', title: 'Course', key: '0', panels: [{ title: 'Reactor school', span: 3, widgets: [{ kind: 'school', part: 'overview' }] }] },
  // Keys 1–9 for the first nine chapters; the rest and the final check go by their tabs.
  ...CHAPTERS.filter((c) => !c.coming).map((c) => chapterScreen(c, c.number < 10 ? String(c.number) : undefined)),
  ...CHAPTERS.filter((c) => c.final).map(finalScreen),
];
