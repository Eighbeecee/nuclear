/**
 * Procedures (C2): the library, the active procedure as a two-column
 * checklist or as a flowchart, the continuous actions, and the critical
 * safety function status board.
 *
 * Conditions are evaluated here, live, from the frame's tags: a tick or a
 * cross beside a step. Placekeeping is in the simulation (PROC.STATE), so
 * every window and every member of a crew sees the same place.
 */
import { evalCond } from '../../sim/procedures/evaluate';
import { nextStep, type ProcRecordEntry, type ProcRun } from '../../sim/procedures/runtime';
import { PROC_KIND_LABELS, type ProcKind, type ProcStep, type Procedure } from '../../sim/procedures/types';
import type { UiContext } from '../context';
import { h, svg } from '../dom';
import { alarmTime } from './annunciator';
import type { Rendered } from './widgets';

/** Ask the procedures panel to show a procedure (from the advisor or the status board). */
export const OPEN_PROCEDURE = 'open-procedure';
export function openProcedure(ctx: UiContext, id: string): void {
  ctx.show('procedures');
  window.dispatchEvent(new CustomEvent(OPEN_PROCEDURE, { detail: id }));
}

export const procedureLibrary = (ctx: UiContext) => ((ctx.meta.extras ?? {}) as { procedures?: Procedure[] }).procedures ?? [];

function procState(ctx: UiContext): { active: ProcRun | null; record: ProcRecordEntry[] } {
  try {
    return JSON.parse(String(ctx.value('PROC.STATE') || '{}')) as { active: ProcRun | null; record: ProcRecordEntry[] };
  } catch {
    return { active: null, record: [] };
  }
}

const KIND_LABEL: Record<ProcStep['kind'], string> = { action: 'Action', check: 'Check', decision: 'Decision', transition: 'Go to', note: 'Note', end: 'End' };

/** ✓, ✗ or nothing for a live condition. */
function live(ctx: UiContext, step: { cond?: Procedure['steps'][number]['cond'] }): HTMLElement | null {
  if (!step.cond) return null;
  const r = evalCond(step.cond, ctx.frame().tags);
  return h('span', { className: `pr-live ${r === true ? 'ok' : r === false ? 'bad' : 'unk'}`, title: r === true ? 'Met now' : r === false ? 'Not met now' : 'Not known' }, r === true ? '✓' : r === false ? '✗' : '?');
}

export function proceduresWidget(ctx: UiContext): Rendered {
  const lib = procedureLibrary(ctx);
  let viewing: string | undefined;
  let mode: 'list' | 'chart' = 'list';
  const send = (name: string, args?: unknown) => ctx.client.command(name, args);

  // Library.
  const libEl = h('nav', { className: 'pr-lib', ariaLabel: 'Procedure library' });
  const items = new Map<string, HTMLButtonElement>();
  for (const kind of Object.keys(PROC_KIND_LABELS) as ProcKind[]) {
    const ps = lib.filter((p) => p.kind === kind);
    if (!ps.length) continue;
    libEl.append(h('h3', { className: 'pr-lib-kind' }, PROC_KIND_LABELS[kind]));
    for (const p of ps) {
      const b = h('button', { type: 'button', className: `pr-lib-item ${p.kind}` }, h('b', {}, p.id), ' ', p.title);
      b.onclick = () => {
        viewing = p.id;
        render(true);
      };
      items.set(p.id, b);
      libEl.append(b);
    }
  }
  // Asking the field operators for a local action (the instructor plays them).
  const ask = h('input', { type: 'text', className: 'pr-ask', placeholder: 'e.g. check the RCP 1 breaker', maxLength: 200 });
  const askBtn = h('button', { type: 'button', className: 'w-btn' }, 'Ask the field');
  const askIt = () => {
    if (!ask.value.trim()) return;
    send('field.request', { text: ask.value.trim() });
    ask.value = '';
  };
  askBtn.onclick = askIt;
  ask.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') askIt();
  };
  libEl.append(h('div', { className: 'pr-field' }, h('h3', { className: 'pr-lib-kind' }, 'Field operators'), ask, askBtn, h('small', {}, 'For a local action out in the plant; the instructor answers.')));
  const detail = h('div', { className: 'pr-detail' });
  const el = h('div', { className: 'w-procedures' }, libEl, detail);
  window.addEventListener(OPEN_PROCEDURE, (e) => {
    viewing = String((e as CustomEvent).detail);
    render(true);
  });

  let lastKey = '';
  function render(force = false): void {
    const st = procState(ctx);
    const active = st.active;
    const id = viewing ?? active?.id ?? lib[0]?.id;
    const p = lib.find((x) => x.id === id);
    for (const [pid, b] of items) {
      b.classList.toggle('on', pid === id);
      b.classList.toggle('active', pid === active?.id);
    }
    if (!p) {
      detail.replaceChildren(h('p', { className: 'w-note' }, 'This plant has no procedures.'));
      return;
    }
    const isActive = active?.id === p.id;
    const tags = ctx.frame().tags;
    const conds = [...(p.continuous ?? []).map((c) => evalCond(c.cond, tags)), ...p.steps.map((s) => (s.cond ? evalCond(s.cond, tags) : null))];
    const key = JSON.stringify([id, mode, active, conds]);
    if (!force && key === lastKey) return;
    lastKey = key;

    // Header and controls.
    const enter = h('button', { type: 'button', className: 'w-btn primary' }, active && !isActive ? `Enter (leaves ${active.id})` : 'Enter procedure');
    enter.onclick = () => send('proc.enter', { id: p.id });
    const undo = h('button', { type: 'button', className: 'w-btn', title: 'Undo the last mark' }, 'Undo');
    undo.onclick = () => send('proc.back');
    const leave = h('button', { type: 'button', className: 'w-btn' }, 'Leave');
    leave.onclick = () => send('proc.exit');
    const views = (['list', 'chart'] as const).map((m) => {
      const b = h('button', { type: 'button', className: `pr-view${mode === m ? ' on' : ''}` }, m === 'list' ? 'Checklist' : 'Flowchart');
      b.onclick = () => {
        mode = m;
        render(true);
      };
      return b;
    });
    const head = h(
      'div',
      { className: 'pr-head' },
      h('div', { className: 'pr-title' }, h('span', { className: `pr-kind ${p.kind}` }, PROC_KIND_LABELS[p.kind]), h('h3', {}, `${p.id} · ${p.title}`)),
      h('p', { className: 'pr-summary' }, p.summary),
      p.entry ? h('p', { className: 'pr-entry' }, h('b', {}, 'Entry: '), p.entry) : null,
      h('div', { className: 'pr-controls' }, ...(isActive ? [undo, leave] : [enter]), h('span', { className: 'pr-views' }, ...views)),
    );

    // Continuous actions.
    const cont = (p.continuous ?? []).length
      ? h(
          'div',
          { className: 'pr-continuous' },
          h('div', { className: 'pr-cont-title' }, 'Continuous actions (watch throughout)'),
          ...(p.continuous ?? []).map((c) => {
            const r = evalCond(c.cond, tags);
            return h('div', { className: `pr-cont ${r === false ? 'lit' : ''}` }, h('span', { className: 'pr-cont-id' }, c.id), h('span', {}, c.text), h('span', { className: `pr-live ${r === false ? 'bad' : r ? 'ok' : 'unk'}` }, r === false ? 'ACT' : r ? '✓' : '?'));
          }),
        )
      : null;

    const marks = new Map<string, { result: string; t: number; disagreed?: boolean }>();
    if (isActive) for (const m of active!.path) marks.set(m.step, m);
    detail.replaceChildren(head, ...(cont ? [cont] : []), mode === 'list' ? checklist(p, isActive ? active! : null, marks) : flowchart(p, isActive ? active! : null, marks), record(st.record));
  }

  function stepButtons(s: ProcStep): HTMLElement {
    const btn = (label: string, result: string, cls = '') => {
      const b = h('button', { type: 'button', className: `w-btn ${cls}` }, label);
      b.onclick = () => send('proc.mark', { result });
      return b;
    };
    const box = h('div', { className: 'pr-act' });
    if (s.kind === 'check') box.append(btn('As expected', 'yes', 'primary'), btn('Not obtained', 'no'));
    else if (s.kind === 'decision') box.append(btn('Yes', 'yes', 'primary'), btn('No', 'no'));
    else if (s.kind === 'transition') box.append(btn(`Go to ${s.to?.procedure ?? ''}`, 'done', 'primary'));
    else if (s.kind === 'end') box.append(btn('Complete', 'done', 'primary'));
    else box.append(btn(s.kind === 'note' ? 'Read' : 'Done', 'done', 'primary'));
    if (s.screen) {
      const go = h('button', { type: 'button', className: 'w-btn', title: 'Open the screen with these controls' }, 'Controls ›');
      go.onclick = () => ctx.show(s.screen!);
      box.append(go);
    }
    return box;
  }

  function checklist(p: Procedure, run: ProcRun | null, marks: Map<string, { result: string; t: number; disagreed?: boolean }>): HTMLElement {
    const rows = p.steps.map((s) => {
      const m = marks.get(s.id);
      const current = run?.current === s.id;
      const markText = m ? (m.result === 'no' ? (s.kind === 'decision' ? 'No' : 'Not obtained') : m.result === 'yes' ? (s.kind === 'decision' ? 'Yes' : 'As expected') : 'Done') : '';
      const goto = h('button', { type: 'button', className: 'pr-num', title: run ? 'Go to this step' : '' }, s.id);
      if (run) goto.onclick = () => send('proc.goto', { step: s.id });
      else goto.disabled = true;
      const branch = s.kind === 'decision' ? `Yes → ${s.yes ?? 'next'} · No → ${s.no ?? 'next'}` : s.kind === 'transition' && s.to ? `→ ${s.to.procedure}${s.to.step ? ` step ${s.to.step}` : ''}` : '';
      return h(
        'div',
        { className: `pr-step ${s.kind}${current ? ' current' : ''}${m ? ` marked ${m.result}` : ''}` },
        goto,
        h(
          'div',
          { className: 'pr-col-a' },
          h('div', { className: 'pr-text' }, h('span', { className: 'pr-skind' }, KIND_LABEL[s.kind]), s.text, live(ctx, s)),
          s.expect ? h('div', { className: 'pr-expect' }, s.expect) : null,
          branch ? h('div', { className: 'pr-branch' }, branch) : null,
          current ? stepButtons(s) : null,
        ),
        h('div', { className: 'pr-col-b' }, s.rno ? h('div', { className: 'pr-rno' }, s.rno, s.no ? h('span', { className: 'pr-branch' }, ` → step ${s.no}`) : null) : null),
        h(
          'div',
          { className: `pr-mark${m?.disagreed ? ' against' : ''}`, title: m?.disagreed ? 'When this was marked, the plant showed the opposite' : '' },
          m ? `${markText} · ${alarmTime(m.t)}${m.disagreed ? ' · ⚠ plant disagreed' : ''}` : '',
        ),
      );
    });
    return h('div', { className: 'pr-checklist' }, h('div', { className: 'pr-step pr-hdr' }, h('span'), h('div', {}, 'Action / expected response'), h('div', {}, 'Response not obtained'), h('div', {}, '')), ...rows);
  }

  function flowchart(p: Procedure, run: ProcRun | null, marks: Map<string, { result: string; t: number }>): HTMLElement {
    const W = 560;
    const NODE_W = 330;
    const ROW = 58;
    const x0 = 24;
    const y = (i: number) => 16 + i * ROW;
    const index = new Map(p.steps.map((s, i) => [s.id, i]));
    const H = y(p.steps.length) + 10;
    const chart = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pr-chart', role: 'img', 'aria-label': `${p.id} flowchart` });
    const visited = new Set(marks.keys());
    // Edges first, under the nodes.
    let lane = 0;
    p.steps.forEach((s, i) => {
      const outs: { to: string; label: string }[] = [];
      if (s.kind === 'decision') {
        outs.push({ to: nextStep(p, s, 'yes') ?? '', label: 'yes' }, { to: nextStep(p, s, 'no') ?? '', label: 'no' });
      } else if (s.kind === 'check') {
        outs.push({ to: nextStep(p, s, 'yes') ?? '', label: '' });
        if (s.no) outs.push({ to: s.no, label: 'RNO' });
      } else if (s.kind !== 'end' && s.kind !== 'transition') outs.push({ to: nextStep(p, s, 'done') ?? '', label: '' });
      for (const o of outs) {
        const j = index.get(o.to);
        if (j === undefined) continue;
        const taken = run?.path.some((m, k) => m.step === s.id && (run.path[k + 1]?.step ?? run.current) === o.to);
        const cls = `pr-edge${taken ? ' taken' : ''}`;
        const ya = y(i) + 40;
        const yb = y(j);
        if (j === i + 1) {
          chart.append(svg('line', { x1: x0 + NODE_W / 2, y1: ya, x2: x0 + NODE_W / 2, y2: yb, class: cls, 'marker-end': 'url(#pr-arrow)' }));
        } else {
          // A loop out to the right, one lane per jump.
          const lx = x0 + NODE_W + 18 + (lane++ % 6) * 24;
          chart.append(svg('path', { d: `M${x0 + NODE_W} ${y(i) + 20} H${lx} V${yb + 20} H${x0 + NODE_W + 2}`, class: cls, fill: 'none', 'marker-end': 'url(#pr-arrow)' }));
          if (o.label) chart.append(svg('text', { x: lx + 3, y: y(i) + 16, class: 'pr-edge-label' }, o.label));
        }
        if (o.label && j === i + 1) chart.append(svg('text', { x: x0 + NODE_W / 2 + 4, y: ya + 12, class: 'pr-edge-label' }, o.label));
      }
    });
    const defs = svg('defs', {}, svg('marker', { id: 'pr-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { d: 'M0 0 L8 4 L0 8 Z', class: 'pr-arrowhead' })));
    chart.prepend(defs);
    p.steps.forEach((s, i) => {
      const r = s.cond ? evalCond(s.cond, ctx.frame().tags) : undefined;
      const cls = `pr-node ${s.kind}${run?.current === s.id ? ' current' : ''}${visited.has(s.id) ? ' visited' : ''}`;
      const g = svg('g', { class: cls, transform: `translate(${x0} ${y(i)})` });
      if (s.kind === 'decision') g.append(svg('path', { d: `M14 0 H${NODE_W - 14} L${NODE_W} 20 L${NODE_W - 14} 40 H14 L0 20 Z`, class: 'pr-shape' }));
      else g.append(svg('rect', { width: NODE_W, height: 40, rx: s.kind === 'end' || s.kind === 'transition' ? 20 : 4, class: 'pr-shape' }));
      g.append(svg('text', { x: 10, y: 16, class: 'pr-node-id' }, `${s.id} · ${KIND_LABEL[s.kind]}`));
      const text = s.text.length > 52 ? `${s.text.slice(0, 51)}…` : s.text;
      g.append(svg('text', { x: 10, y: 32, class: 'pr-node-text' }, text));
      if (r !== undefined) g.append(svg('text', { x: NODE_W - 14, y: 16, class: `pr-node-live ${r ? 'ok' : 'bad'}`, 'text-anchor': 'middle' }, r ? '✓' : '✗'));
      const title = svg('title', {});
      title.textContent = s.text;
      g.append(title);
      if (run) {
        g.style.cursor = 'pointer';
        g.addEventListener('click', () => send('proc.goto', { step: s.id }));
      }
      chart.append(g);
    });
    const current = run ? p.steps.find((s) => s.id === run.current) : undefined;
    return h('div', { className: 'pr-flow' }, current ? h('div', { className: 'pr-flow-now' }, h('b', {}, `Step ${current.id}: `), current.text, live(ctx, current), stepButtons(current)) : null, chart);
  }

  function record(rec: ProcRecordEntry[]): HTMLElement {
    const lines = rec.slice(-20).reverse();
    return h(
      'details',
      { className: 'pr-record' },
      h('summary', {}, 'Procedure record'),
      ...(lines.length
        ? lines.map((r) => h('div', { className: `pr-rec${r.disagreed ? ' against' : ''}` }, h('time', {}, alarmTime(r.t)), ` ${r.procedure}${r.step ? ` step ${r.step}` : ''}: ${r.what}${r.result ? ` (${r.result})` : ''}${r.disagreed ? ' — the plant showed otherwise' : ''}`))
        : [h('p', { className: 'w-note' }, 'Nothing yet.')]),
    );
  }

  render(true);
  return { el, update: () => render() };
}

// ---------------------------------------------------------------- Critical safety functions

interface CsfDef {
  id: string;
  label: string;
  procedure: string;
}
const CSF_TEXT = ['Green: satisfied', 'Yellow: off normal', 'Orange: challenged', 'Red: in jeopardy'];
const CSF_CLASS = ['green', 'yellow', 'orange', 'red'];

export function csfWidget(ctx: UiContext): Rendered {
  const defs = ((ctx.meta.extras ?? {}) as { csf?: CsfDef[] }).csf ?? [];
  const tiles = defs.map((d) => {
    const status = h('span', { className: 'csf-status' });
    const go = h('button', { type: 'button', className: 'w-btn csf-go' }, `${d.procedure} ›`);
    go.onclick = () => openProcedure(ctx, d.procedure);
    const el = h('div', { className: 'csf-tile' }, h('div', { className: 'csf-label' }, d.label), status, go);
    return { d, el, status, go };
  });
  const note = h('p', { className: 'w-note' });
  return {
    el: h('div', { className: 'w-csf' }, h('div', { className: 'csf-grid' }, ...tiles.map((t) => t.el)), note),
    update() {
      let monitored = false;
      for (const t of tiles) {
        const v = ctx.num(t.d.id);
        monitored ||= v >= 0;
        t.el.className = `csf-tile ${v >= 0 ? CSF_CLASS[v] : 'off'}`;
        t.status.textContent = v >= 0 ? CSF_TEXT[v]! : 'Not monitored';
        t.go.hidden = !(v >= 1);
      }
      note.textContent = monitored ? 'Work the worst colour first: red, then orange. Each button opens its recovery procedure.' : 'Monitored after a reactor trip or safety injection.';
    },
  };
}

/** One line for a scenario's result: procedures entered, and marks the plant contradicted. */
export function procedureDebrief(ctx: UiContext): string {
  const rec = procState(ctx).record;
  const entered = [...new Set(rec.filter((r) => r.what === 'enter').map((r) => r.procedure))];
  if (!entered.length) return 'Procedures: none entered.';
  const against = rec.filter((r) => r.disagreed);
  return `Procedures entered: ${entered.join(', ')}.${against.length ? ` ${against.length} step${against.length > 1 ? 's were' : ' was'} marked against what the plant showed (${against.map((r) => `${r.procedure} ${r.step}`).join(', ')}).` : ' Every step marked agreed with the plant.'}`;
}
