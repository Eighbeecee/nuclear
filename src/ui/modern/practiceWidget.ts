/**
 * Solo hidden-fault practice (C3): the simulator plays instructor. Something
 * goes wrong at a random time; the player finds it, names it, and gets a
 * graded debrief.
 */
import { clock } from '../../sim/instructor/instructor';
import type { PracticeRun } from '../../sim/instructor/types';
import type { UiContext } from '../context';
import { h } from '../dom';
import { gradeView, instructorCatalog } from './instructorPanels';
import { catalog } from './scenarioWidgets';
import type { Rendered } from './widgets';

export function practiceState(ctx: UiContext): PracticeRun | null {
  try {
    const raw = String(ctx.value('INSTR.STATE') || '');
    return raw ? ((JSON.parse(raw) as { practice?: PracticeRun | null }).practice ?? null) : null;
  } catch {
    return null;
  }
}

export function practiceWidget(ctx: UiContext): Rendered {
  const faults = catalog(ctx).faults.filter((f) => !(f as { oneShot?: boolean }).oneShot);
  const tags = instructorCatalog(ctx).practiceTags.filter((t) => ctx.tags.has(t));

  const window = h(
    'select',
    { className: 'hdr-select' },
    h('option', { value: '60,600' }, 'within 10 minutes'),
    h('option', { value: '60,1800' }, 'within 30 minutes'),
    h('option', { value: '600,3600' }, 'in 10 to 60 minutes'),
  );
  const instruments = h('input', { type: 'checkbox', checked: true });
  const start = h('button', { type: 'button', className: 'w-btn primary' }, 'Start practice');
  start.onclick = () => {
    const [from, to] = window.value.split(',').map(Number);
    ctx.client.command('instr.practice.start', { seed: Math.floor(Math.random() * 2 ** 31), from, to, instruments: instruments.checked });
  };
  const setup = h(
    'div',
    {},
    h('p', { className: 'w-note' }, 'Run the plant normally. At a random time something will go wrong: a plant fault, or (if ticked) an instrument that starts to lie. Find it and name it. You are graded on the diagnosis, how long it took, procedure use and alarm handling.'),
    h('div', { className: 'w-control' }, h('span', { className: 'w-label' }, 'Something goes wrong'), window),
    h('label', { className: 'crew-check' }, instruments, 'Include instrument failures'),
    h('div', { className: 'instr-row' }, start),
  );

  const guess = h(
    'select',
    { className: 'hdr-select' },
    h('optgroup', { label: 'Plant faults' }, ...faults.map((f) => h('option', { value: f.id }, f.label))),
    ...(tags.length ? [h('optgroup', { label: 'An instrument has failed' }, ...tags.map((t) => h('option', { value: `tag:${t}` }, ctx.tags.get(t)?.label ?? t)))] : []),
  );
  const diagnose = h('button', { type: 'button', className: 'w-btn primary' }, 'This is it');
  diagnose.onclick = () => {
    if (confirm(`Your diagnosis: ${guess.selectedOptions[0]?.textContent}? The practice ends.`)) ctx.client.command('instr.practice.diagnose', { guess: guess.value });
  };
  const giveUp = h('button', { type: 'button', className: 'w-btn' }, 'Give up');
  giveUp.onclick = () => confirm('End the practice and see what it was?') && ctx.client.command('instr.practice.end');
  const status = h('p', { className: 'instr-run-head' });
  const running = h('div', {}, status, h('div', { className: 'w-control' }, h('span', { className: 'w-label' }, 'Diagnosis'), guess), h('div', { className: 'instr-row' }, diagnose, giveUp));

  const result = h('div');
  const again = h('button', { type: 'button', className: 'w-btn' }, 'Practise again');
  again.onclick = () => start.click();
  const ended = h('div', {}, result, h('div', { className: 'instr-row' }, again));

  const el = h('div', { className: 'w-practice' }, setup, running, ended);
  let key = '';
  return {
    el,
    update() {
      const p = practiceState(ctx);
      const live = p && p.status !== 'ended';
      setup.hidden = Boolean(live) || p?.status === 'ended';
      running.hidden = !live;
      ended.hidden = p?.status !== 'ended';
      if (live) status.textContent = `Practice running for ${clock(ctx.frame().simTime - p.startedAt)}. Watch the plant.`;
      const k = p?.status === 'ended' ? JSON.stringify(p.grade) : '';
      if (k !== key) {
        key = k;
        result.replaceChildren(...(p?.status === 'ended' && p.grade ? [gradeView(p.grade)] : []));
      }
    },
  };
}
