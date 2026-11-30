/**
 * The instructor station (C3): malfunctions with triggers, instrument
 * failures, lesson plans with critical tasks and grading, the field
 * operators, freeze, snapshots and backtrack, the instructor's log, and the
 * debrief timeline.
 *
 * Shown to the host and to a solo player; never to a joiner (the tab is
 * supervisor-only, and in an instructor-led session the crew's frames carry
 * none of what this screen reads).
 */
import type { TagDef } from '../../engine/types';
import { clock } from '../../sim/instructor/instructor';
import { INSTRUMENT_MODES, isInstructorTag, type InstrLogEntry, type Malfunction } from '../../sim/instructor/types';
import type { CondOp } from '../../sim/procedures/types';
import type { UiContext } from '../context';
import { h } from '../dom';
import { formatValue } from '../format';
import { debriefPanel, fieldPanel, lessonPanel, type StationExtras } from './instructorPanels';
import { catalog } from './scenarioWidgets';

interface StationState extends StationExtras {
  t: number;
  mal: Malfunction[];
  log: InstrLogEntry[];
  truths: Record<string, number | boolean>;
}

const EMPTY: StationState = { t: 0, mal: [], log: [], truths: {}, lesson: null, practice: null, timeline: [], timelineLength: 0, requests: [], jobs: [] };

function stationState(ctx: UiContext): StationState {
  try {
    const raw = String(ctx.value('INSTR.STATE') || '');
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<StationState>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** Indications an instrument failure can apply to: numbers and lamps, not the JSON tags. */
function failableTags(ctx: UiContext): TagDef[] {
  const f = ctx.frame();
  return ctx.meta.tags.filter((t) => {
    if (isInstructorTag(t.id) || t.id === 'SIM.TIME' || /STATE$/.test(t.id)) return false;
    const v = f.tags[t.id];
    return typeof v === 'number' || typeof v === 'boolean';
  });
}

const STATUS_TEXT: Record<Malfunction['status'], string> = {
  armed: 'Armed',
  pending: 'Triggered',
  active: 'In effect',
  removed: 'Removed',
};

export function mountInstructorStation(el: HTMLElement, ctx: UiContext): { update(): void } {
  const cat = catalog(ctx);
  const tagLabel = (id?: string) => (id ? (ctx.tags.get(id)?.label ?? id) : '');
  const faultLabel = (id?: string) => cat.faults.find((f) => f.id === id)?.label ?? id ?? '';
  const describe = (m: Malfunction) =>
    m.kind === 'fault' ? faultLabel(m.fault) : `${tagLabel(m.tag)}: ${INSTRUMENT_MODES.find((x) => x.id === m.mode)?.label.toLowerCase() ?? ''}`;

  // ---------------------------------------------------------------- Time: freeze, snapshots, backtrack
  const freezeBtn = h('button', { type: 'button', className: 'w-btn' });
  freezeBtn.onclick = () => ctx.client.setPaused(!ctx.frame().paused);
  const snapBtn = h('button', { type: 'button', className: 'w-btn' }, 'Take a snapshot');
  snapBtn.onclick = () => ctx.client.snapshot();
  const snapList = h('ol', { className: 'instr-snaps' });
  let snapKey = '';
  const timePanel = panel(
    'Time',
    h('p', { className: 'w-note' }, 'A snapshot is taken every five simulated minutes and the last twelve are kept. Going back to one replays from there; trends restart and later snapshots are dropped.'),
    h('div', { className: 'instr-row' }, freezeBtn, snapBtn),
    snapList,
  );

  // ---------------------------------------------------------------- New malfunction
  const kind = select([
    ['fault', 'Plant fault'],
    ['instrument', 'Instrument failure'],
  ]);
  const fault = select(cat.faults.map((f) => [f.id, `${f.group}: ${f.label}`]));
  const tags = failableTags(ctx).sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
  const tag = h('select', { className: 'hdr-select instr-tag' });
  {
    let group = '';
    let og: HTMLOptGroupElement | undefined;
    for (const t of tags) {
      if (t.group !== group) {
        group = t.group;
        og = h('optgroup', { label: group });
        tag.append(og);
      }
      og!.append(h('option', { value: t.id }, `${t.label}${t.unit ? ` (${t.unit})` : ''}`));
    }
  }
  const mode = select(INSTRUMENT_MODES.map((m) => [m.id, m.label]));
  const severity = h('input', { type: 'number', className: 'instr-num', step: 'any' });
  const sevUnit = h('small', {});
  const ramp = h('input', { type: 'number', className: 'instr-num', min: '0', value: '0' });
  const trigger = select([
    ['now', 'Now'],
    ['manual', 'When I press Trigger'],
    ['time', 'After a time'],
    ['cond', 'When a reading crosses a value'],
  ]);
  const after = h('input', { type: 'number', className: 'instr-num', min: '0', value: '5' });
  const condTag = h('select', { className: 'hdr-select instr-tag' });
  for (const o of tag.querySelectorAll('optgroup')) condTag.append(o.cloneNode(true));
  const condOp = select(['>', '>=', '<', '<='].map((x) => [x, x]));
  const condValue = h('input', { type: 'number', className: 'instr-num', step: 'any' });
  const delay = h('input', { type: 'number', className: 'instr-num', min: '0', value: '0' });
  const note = h('input', { type: 'text', className: 'instr-note', placeholder: 'What the crew should notice (optional)' });
  const addBtn = h('button', { type: 'button', className: 'w-btn primary' }, 'Add malfunction');

  const faultRow = field('Fault', fault);
  const tagRow = field('Indication', tag);
  const modeRow = field('Failure', mode);
  const sevRow = field('Severity', h('span', {}, severity, ' ', sevUnit));
  const rampRow = field('Ramp', h('span', {}, ramp, ' s to full effect'));
  const afterRow = field('After', h('span', {}, after, ' simulated minutes'));
  const condRow = field('When', h('span', { className: 'instr-cond' }, condTag, condOp, condValue));
  const delayRow = field('Then wait', h('span', {}, delay, ' s'));

  const syncForm = () => {
    const inst = kind.value === 'instrument';
    faultRow.hidden = inst;
    tagRow.hidden = modeRow.hidden = rampRow.hidden = !inst;
    const m = INSTRUMENT_MODES.find((x) => x.id === mode.value)!;
    sevRow.hidden = !inst || m.id === 'asis';
    sevUnit.textContent = m.unit;
    afterRow.hidden = trigger.value !== 'time';
    condRow.hidden = trigger.value !== 'cond';
    delayRow.hidden = trigger.value === 'now';
  };
  mode.onchange = () => {
    severity.value = String(INSTRUMENT_MODES.find((x) => x.id === mode.value)!.severity);
    syncForm();
  };
  kind.onchange = trigger.onchange = syncForm;
  condTag.onchange = () => {
    const v = ctx.value(condTag.value);
    if (typeof v === 'number') condValue.value = String(Number(v.toPrecision(3)));
  };
  severity.value = String(INSTRUMENT_MODES[0]!.severity);
  syncForm();
  condTag.onchange(new Event('change'));

  addBtn.onclick = () => {
    const args: Record<string, unknown> = { kind: kind.value, note: note.value || undefined };
    if (kind.value === 'fault') args.fault = fault.value;
    else Object.assign(args, { tag: tag.value, mode: mode.value, severity: Number(severity.value), ramp: Number(ramp.value) || 0 });
    if (trigger.value === 'now') args.now = true;
    else {
      args.delay = Number(delay.value) || 0;
      if (trigger.value === 'manual') args.trigger = { type: 'manual' };
      else if (trigger.value === 'time') args.trigger = { type: 'time', at: ctx.frame().simTime + (Number(after.value) || 0) * 60 };
      else args.trigger = { type: 'cond', cond: { tag: condTag.value, op: condOp.value as CondOp, value: Number(condValue.value) } };
    }
    ctx.client.command('instr.add', args);
    note.value = '';
  };

  const newPanel = panel(
    'New malfunction',
    field('Kind', kind),
    faultRow,
    tagRow,
    modeRow,
    sevRow,
    rampRow,
    field('Trigger', trigger),
    afterRow,
    condRow,
    delayRow,
    field('Note', note),
    h('div', { className: 'instr-row' }, addBtn),
    h('p', { className: 'w-note' }, 'An instrument failure changes only what the indication shows (screens, trends, the procedures’ live checks); the plant, its protection and its alarms carry on with the true value.'),
  );

  // ---------------------------------------------------------------- Malfunctions
  const malBody = h('tbody');
  const clearBtn = h('button', { type: 'button', className: 'w-btn' }, 'Remove all');
  clearBtn.onclick = () => ctx.client.command('instr.clearAll');
  const showRemoved = h('input', { type: 'checkbox' });
  const malPanel = panel(
    'Malfunctions',
    h(
      'table',
      { className: 'instr-table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Malfunction'), h('th', {}, 'Trigger'), h('th', {}, 'Status'), h('th', {}, 'Reads / true'), h('th', {}, ''))),
      malBody,
    ),
    h('div', { className: 'instr-row' }, clearBtn, h('label', { className: 'crew-check' }, showRemoved, 'Show removed')),
  );
  malPanel.classList.add('instr-wide');
  let malKey = '';
  showRemoved.onchange = () => (malKey = '');

  // ---------------------------------------------------------------- Log
  const logList = h('ol', { className: 'instr-log' });
  const noteInput = h('input', { type: 'text', className: 'instr-note', placeholder: 'A note for the debrief' });
  const noteBtn = h('button', { type: 'button', className: 'w-btn' }, 'Add note');
  const addNote = () => {
    if (noteInput.value.trim()) ctx.client.command('instr.note', { text: noteInput.value });
    noteInput.value = '';
  };
  noteBtn.onclick = addNote;
  noteInput.onkeydown = (e) => {
    e.stopPropagation(); // typing must not reach the keyboard shortcuts
    if (e.key === 'Enter') addNote();
  };
  note.onkeydown = (e) => e.stopPropagation();
  let logKey = '';
  const logPanel = panel('Instructor log', h('p', { className: 'w-note' }, 'Only you see this log. In a crew session with instructor mode on, none of it reaches the crew.'), h('div', { className: 'instr-row' }, noteInput, noteBtn), logList);

  const lessons = lessonPanel(ctx);
  const fieldOps = fieldPanel(ctx);
  const debrief = debriefPanel(ctx);
  debrief.el.classList.add('instr-wide');
  const extra = [lessons, fieldOps, debrief];
  el.append(h('div', { className: 'instr-grid' }, malPanel, lessons.el, newPanel, fieldOps.el, timePanel, logPanel, debrief.el));

  function triggerText(m: Malfunction): string {
    const tr = m.trigger;
    const base = tr.type === 'manual' ? (m.triggeredAt === m.armedAt ? 'At once' : 'Manual') : tr.type === 'time' ? `At ${clock(tr.at)}` : 'cond' in tr && 'tag' in tr.cond ? `${tagLabel(tr.cond.tag)} ${tr.cond.op} ${String(tr.cond.value)}` : 'Condition';
    return m.delay ? `${base}, +${m.delay} s` : base;
  }

  return {
    update() {
      const f = ctx.frame();
      freezeBtn.textContent = f.paused ? '▶ Run' : '❚❚ Freeze';
      freezeBtn.classList.toggle('on', f.paused);
      const snaps = f.snapshots ?? [];
      const sk = snaps.join(',');
      if (sk !== snapKey) {
        snapKey = sk;
        snapList.replaceChildren(
          ...[...snaps].reverse().map((t) => {
            const go = h('button', { type: 'button', className: 'w-btn' }, 'Go back');
            go.onclick = () => {
              if (confirm(`Go back to ${clock(t)}? Everything since then is undone.`)) ctx.client.backtrack(t);
            };
            return h('li', {}, h('span', {}, clock(t)), go);
          }),
        );
        if (!snaps.length) snapList.append(h('li', { className: 'w-note' }, 'None yet.'));
      }

      const st = stationState(ctx);
      for (const p of extra) p.update(st);
      const shown = st.mal.filter((m) => showRemoved.checked || m.status !== 'removed');
      const mk = JSON.stringify(shown.map((m) => [m.id, m.status])) + showRemoved.checked;
      if (mk !== malKey) {
        malKey = mk;
        malBody.replaceChildren(
          ...shown.map((m) => {
            const actions = h('td', { className: 'instr-actions' });
            if (m.status === 'armed') {
              const fire = h('button', { type: 'button', className: 'w-btn primary' }, 'Trigger');
              fire.onclick = () => ctx.client.command('instr.fire', { id: m.id });
              actions.append(fire);
            }
            if (m.status !== 'removed') {
              const rm = h('button', { type: 'button', className: 'w-btn' }, m.status === 'active' ? 'Remove' : 'Cancel');
              rm.onclick = () => ctx.client.command('instr.remove', { id: m.id });
              actions.append(rm);
            }
            return h(
              'tr',
              { className: `instr-${m.status}`, dataset: { id: m.id } },
              h('td', {}, describe(m), m.note ? h('small', {}, m.note) : null),
              h('td', {}, triggerText(m)),
              h('td', { className: 'instr-status' }, STATUS_TEXT[m.status]),
              h('td', { className: 'instr-reads' }),
              actions,
            );
          }),
        );
        if (!shown.length) malBody.append(h('tr', {}, h('td', { colSpan: 5, className: 'w-note' }, 'No malfunctions. Add one above.')));
      }
      // Live readings of failed instruments, and status times.
      for (const m of shown) {
        const row = malBody.querySelector<HTMLElement>(`tr[data-id="${m.id}"]`);
        if (!row) continue;
        const st2 = row.querySelector('.instr-status')!;
        const since = m.status === 'active' ? m.activeAt : m.status === 'pending' ? m.triggeredAt : m.status === 'removed' ? m.removedAt : m.armedAt;
        st2.textContent = `${STATUS_TEXT[m.status]}${since !== undefined ? ` ${clock(since)}` : ''}`;
        const reads = row.querySelector('.instr-reads')!;
        if (m.kind === 'instrument' && m.tag && m.status === 'active') {
          const def = ctx.tags.get(m.tag);
          const shownV = ctx.value(m.tag);
          const truth = st.truths[m.tag];
          reads.textContent = `${formatValue(shownV, def)} / ${formatValue(truth, def)}${def?.unit ? ` ${def.unit}` : ''}`;
        } else reads.textContent = '';
      }

      const lk = `${st.log.length}:${st.log[st.log.length - 1]?.t ?? ''}`;
      if (lk !== logKey) {
        logKey = lk;
        logList.replaceChildren(...[...st.log].reverse().map((e) => h('li', {}, h('time', {}, clock(e.t)), ' ', e.text)));
      }
    },
  };
}

function panel(title: string, ...children: (Node | null)[]): HTMLElement {
  return h('div', { className: 'panel instr-panel' }, h('h2', { className: 'panel-title' }, title), h('div', { className: 'panel-body' }, ...children));
}

function field(label: string, control: Node): HTMLElement {
  return h('label', { className: 'instr-field' }, h('span', {}, label), control);
}

function select(options: [string, string][]): HTMLSelectElement {
  return h('select', { className: 'hdr-select' }, ...options.map(([v, l]) => h('option', { value: v }, l)));
}
