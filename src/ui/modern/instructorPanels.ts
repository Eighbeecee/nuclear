/**
 * Instructor station panels added in the second part of C3: lesson plans
 * with critical tasks and grading, the field operators, and the debrief
 * timeline with its export.
 */
import { buildDebrief, DEBRIEF_KINDS, debriefText, type DebriefKind } from '../../sim/instructor/debrief';
import { clock } from '../../sim/instructor/instructor';
import type { FieldJob, FieldRequest, Grade, Lesson, LessonRun, PracticeRun, RemoteFunction, TimelineEntry } from '../../sim/instructor/types';
import type { ProcRecordEntry } from '../../sim/procedures/runtime';
import type { UiContext } from '../context';
import { h } from '../dom';
import { plant } from '../plant';

export interface StationExtras {
  lesson: LessonRun | null;
  practice: PracticeRun | null;
  timeline: TimelineEntry[];
  timelineLength: number;
  requests: FieldRequest[];
  jobs: FieldJob[];
}

export interface InstructorCatalog {
  lessons: Lesson[];
  remote: RemoteFunction[];
  practiceTags: string[];
}

export function instructorCatalog(ctx: UiContext): InstructorCatalog {
  const x = (ctx.meta.extras as { instructor?: Partial<InstructorCatalog> } | undefined)?.instructor;
  return { lessons: x?.lessons ?? [], remote: x?.remote ?? [], practiceTags: x?.practiceTags ?? [] };
}

export interface StationPanel {
  el: HTMLElement;
  update(st: StationExtras): void;
}

function panel(title: string, ...children: (Node | null)[]): HTMLElement {
  return h('div', { className: 'panel instr-panel' }, h('h2', { className: 'panel-title' }, title), h('div', { className: 'panel-body' }, ...children));
}

const stopKeys = (el: HTMLElement) => (el.onkeydown = (e) => e.stopPropagation());

/** A grade as a small table: score, then a line per item. */
export function gradeView(g: Grade): HTMLElement {
  return h(
    'div',
    { className: 'instr-grade' },
    h('div', { className: 'instr-score' }, h('b', {}, `${g.score} %`)),
    h(
      'table',
      { className: 'instr-table' },
      h(
        'tbody',
        {},
        ...g.lines.map((l) =>
          h('tr', { className: l.points >= l.max ? 'ok' : l.points === 0 && l.max > 0 ? 'bad' : '' }, h('td', {}, l.label, h('small', {}, l.detail)), h('td', { className: 'instr-pts' }, `${l.points}/${l.max}`)),
        ),
      ),
    ),
  );
}

// ---------------------------------------------------------------- lesson plans

export function lessonPanel(ctx: UiContext): StationPanel {
  const cat = instructorCatalog(ctx);
  const pick = h('select', { className: 'hdr-select' }, ...cat.lessons.map((l) => h('option', { value: l.id }, l.title)));
  const info = h('div', { className: 'instr-lesson-info' });
  const startBtn = h('button', { type: 'button', className: 'w-btn primary' }, 'Start lesson');
  const showInfo = () => {
    const l = cat.lessons.find((x) => x.id === pick.value);
    info.replaceChildren();
    if (!l) return;
    info.append(
      h('p', {}, l.summary, h('small', {}, ` About ${l.minutes} minutes; restarts the plant.`)),
      h('p', { className: 'instr-brief' }, h('b', {}, 'Briefing for the crew: '), l.briefing),
      h('details', {}, h('summary', {}, 'Instructor notes and critical tasks'), h('ul', {}, ...l.notes.map((n) => h('li', {}, n))), h('ol', { className: 'instr-tasks-plan' }, ...l.criticalTasks.map((t) => h('li', {}, t.text)))),
    );
  };
  pick.onchange = showInfo;
  showInfo();
  startBtn.onclick = () => {
    const l = cat.lessons.find((x) => x.id === pick.value);
    if (l && confirm(`Start “${l.title}”? The plant restarts at its starting state and the crew hears the briefing.`)) ctx.client.command('instr.lesson.start', { id: l.id });
  };
  const chooser = h('div', {}, h('div', { className: 'instr-row' }, pick, startBtn), info);

  const runHead = h('p', { className: 'instr-run-head' });
  const tasks = h('table', { className: 'instr-table' });
  const endBtn = h('button', { type: 'button', className: 'w-btn' }, 'End lesson and grade');
  endBtn.onclick = () => ctx.client.command('instr.lesson.end');
  const gradeBox = h('div');
  const running = h('div', {}, runHead, tasks, h('div', { className: 'instr-row' }, endBtn), gradeBox);
  const el = panel('Lesson plan', cat.lessons.length ? chooser : h('p', { className: 'w-note' }, 'This plant has no lesson plans.'), running);
  let key = '';
  return {
    el,
    update(st) {
      const run = st.lesson;
      running.hidden = !run;
      // While a lesson runs, its plan is in the notes; the chooser's description would repeat it.
      info.hidden = run?.status === 'running';
      if (!run) return;
      const lesson = cat.lessons.find((l) => l.id === run.id);
      const now = ctx.frame().simTime;
      runHead.textContent = `${run.title}: ${run.status === 'running' ? `running for ${clock(now - run.startedAt)}` : `ended at ${clock(run.endedAt ?? now)}`}`;
      endBtn.hidden = run.status !== 'running';
      const k = JSON.stringify([run.status, run.tasks, run.grade?.score]);
      // Times left change every second; rebuild then.
      const kt = `${k}|${Math.floor(now)}`;
      if (kt === key) return;
      key = kt;
      tasks.replaceChildren(
        h('thead', {}, h('tr', {}, h('th', {}, 'Critical task'), h('th', {}, 'Status'), h('th', {}, ''))),
        h(
          'tbody',
          {},
          ...(lesson?.criticalTasks ?? []).map((task) => {
            const tr = run.tasks.find((x) => x.id === task.id);
            const status = tr?.status ?? 'waiting';
            const left = tr?.startedAt !== undefined && status === 'running' ? Math.max(0, tr.startedAt + task.within - now) : undefined;
            const text =
              status === 'running' ? `Running, ${clock(left ?? 0).slice(2)} left` : status === 'waiting' ? 'Not yet needed' : `${status === 'met' ? 'Met' : 'Missed'} at ${clock(tr?.doneAt ?? 0)}`;
            const act = h('td', { className: 'instr-actions' });
            if (run.status === 'running' && (status === 'running' || status === 'waiting')) {
              const met = h('button', { type: 'button', className: 'w-btn' }, 'Met');
              met.onclick = () => ctx.client.command('instr.lesson.task', { id: task.id, met: true });
              const miss = h('button', { type: 'button', className: 'w-btn' }, 'Missed');
              miss.onclick = () => ctx.client.command('instr.lesson.task', { id: task.id, met: false });
              act.append(met, miss);
            }
            return h('tr', { className: `task-${status}` }, h('td', {}, task.text), h('td', { className: 'instr-status' }, text), act);
          }),
        ),
      );
      gradeBox.replaceChildren(...(run.grade ? [gradeView(run.grade)] : []));
    },
  };
}

// ---------------------------------------------------------------- the field

export function fieldPanel(ctx: UiContext): StationPanel {
  const cat = instructorCatalog(ctx);
  const reqList = h('ol', { className: 'instr-log instr-requests' });
  const fn = h('select', { className: 'hdr-select' });
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const r of cat.remote) {
    if (!groups.has(r.group)) {
      const og = h('optgroup', { label: r.group });
      groups.set(r.group, og);
      fn.append(og);
    }
    groups.get(r.group)!.append(h('option', { value: r.id }, r.label));
  }
  const delay = h('input', { type: 'number', className: 'instr-num', min: '0' });
  const desc = h('small', {});
  const syncFn = () => {
    const r = cat.remote.find((x) => x.id === fn.value);
    delay.value = String(r?.delay ?? 60);
    desc.textContent = r?.description ?? '';
  };
  fn.onchange = syncFn;
  syncFn();
  const send = h('button', { type: 'button', className: 'w-btn primary' }, 'Send the field');
  let answering: string | undefined;
  send.onclick = () => ctx.client.command('instr.remote', { fn: fn.value, delay: Number(delay.value) || 0, request: answering });
  const reply = h('input', { type: 'text', className: 'instr-note', placeholder: 'Report to the crew, as the field operator' });
  stopKeys(reply);
  const replyBtn = h('button', { type: 'button', className: 'w-btn' }, 'Say');
  const sayIt = () => {
    if (reply.value.trim()) ctx.client.command('instr.field.say', { text: reply.value, request: answering });
    reply.value = '';
  };
  replyBtn.onclick = sayIt;
  reply.addEventListener('keydown', (e) => e.key === 'Enter' && sayIt());
  const jobs = h('ol', { className: 'instr-log' });
  const el = panel(
    'Field operators',
    h('p', { className: 'w-note' }, 'You play the people out in the plant. The crew asks with “Ask the field” on the Procedures screen; local actions take a realistic time.'),
    h('h3', { className: 'instr-sub' }, 'Requests'),
    reqList,
    h('h3', { className: 'instr-sub' }, 'Local action'),
    h('div', { className: 'instr-row' }, fn),
    desc,
    h('div', { className: 'instr-row' }, h('span', {}, 'Takes ', delay, ' s'), send),
    h('div', { className: 'instr-row' }, reply, replyBtn),
    jobs,
  );
  if (!cat.remote.length) fn.disabled = send.disabled = true;
  let key = '';
  return {
    el,
    update(st) {
      const now = ctx.frame().simTime;
      const k = JSON.stringify([st.requests.map((r) => [r.id, r.answered]), st.jobs.map((j) => j.status), answering, Math.floor(now / 5)]);
      if (k === key) return;
      key = k;
      reqList.replaceChildren(
        ...[...st.requests].reverse().slice(0, 8).map((r) => {
          const pickBtn = h('button', { type: 'button', className: `w-btn${answering === r.id ? ' on' : ''}` }, answering === r.id ? 'Answering' : 'Answer');
          pickBtn.onclick = () => {
            answering = answering === r.id ? undefined : r.id;
            key = '';
          };
          const done = h('button', { type: 'button', className: 'w-btn' }, r.answered ? 'Reopen' : 'Done');
          done.onclick = () => ctx.client.command('instr.field.answered', { id: r.id, answered: !r.answered });
          return h('li', { className: r.answered ? 'answered' : 'open' }, h('time', {}, clock(r.t)), ' ', r.who ? h('b', {}, `${r.who}: `) : null, r.text, ' ', r.answered ? null : pickBtn, done);
        }),
      );
      if (!st.requests.length) reqList.append(h('li', { className: 'w-note' }, 'No requests yet.'));
      jobs.replaceChildren(
        ...[...st.jobs].reverse().slice(0, 6).map((j) => h('li', {}, h('time', {}, clock(j.orderedAt)), ` ${j.label}: ${j.status === 'done' ? 'done' : `under way, ${Math.max(0, Math.ceil(j.dueAt - now))} s to go`}`)),
      );
    },
  };
}

// ---------------------------------------------------------------- debrief

function procRecordOf(ctx: UiContext): ProcRecordEntry[] {
  try {
    return (JSON.parse(String(ctx.value('PROC.STATE') || '{}')) as { record?: ProcRecordEntry[] }).record ?? [];
  } catch {
    return [];
  }
}

function download(name: string, text: string, type: string): void {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function debriefPanel(ctx: UiContext): StationPanel {
  const shown = new Set<DebriefKind>(DEBRIEF_KINDS.map((k) => k.id));
  const filters = h(
    'div',
    { className: 'instr-row instr-filters' },
    ...DEBRIEF_KINDS.map((k) => {
      const box = h('input', { type: 'checkbox', checked: true });
      box.onchange = () => {
        if (box.checked) shown.add(k.id);
        else shown.delete(k.id);
        key = '';
      };
      return h('label', { className: `crew-check tl-${k.id}` }, box, k.label);
    }),
  );
  const list = h('ol', { className: 'instr-timeline' });
  const note = h('small', {});
  const exportTxt = h('button', { type: 'button', className: 'w-btn' }, 'Export text');
  const exportJson = h('button', { type: 'button', className: 'w-btn' }, 'Export JSON');
  const crewCopy = h('input', { type: 'checkbox' });
  const startRec = h('button', { type: 'button', className: 'w-btn' }, 'Start the record now');
  startRec.onclick = () => ctx.client.command('instr.note', { text: 'Record started' });
  let latest: StationExtras | undefined;

  /** The whole record: the saved plant holds the full timeline and the procedure record. */
  async function full(): Promise<{ entries: ReturnType<typeof buildDebrief>; grade?: Grade; title: string }> {
    const snap = await ctx.client.save();
    const state = snap.state as { instr?: { timeline?: TimelineEntry[] }; procs?: { record?: ProcRecordEntry[] } };
    const entries = buildDebrief(state.instr?.timeline ?? latest?.timeline ?? [], state.procs?.record ?? procRecordOf(ctx), { instructor: !crewCopy.checked });
    const grade = latest?.lesson?.grade ?? latest?.practice?.grade;
    const title = latest?.lesson ? `Debrief: ${latest.lesson.title}` : latest?.practice ? 'Debrief: hidden-fault practice' : 'Debrief';
    return { entries, grade, title };
  }
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  exportTxt.onclick = () =>
    void full().then(({ entries, grade, title }) =>
      download(`debrief-${plant().id}-${stamp()}.txt`, debriefText(entries, { title, plant: plant().ui.brand, grade, when: new Date().toLocaleString() }), 'text/plain'),
    );
  exportJson.onclick = () =>
    void full().then(({ entries, grade, title }) =>
      download(`debrief-${plant().id}-${stamp()}.json`, JSON.stringify({ title, plant: plant().id, exported: new Date().toISOString(), grade, entries }, null, 1), 'application/json'),
    );

  const el = panel(
    'Debrief timeline',
    filters,
    list,
    note,
    h('div', { className: 'instr-row' }, exportTxt, exportJson, h('label', { className: 'crew-check' }, crewCopy, 'Crew copy (without instructor lines)'), startRec),
  );
  let key = '';
  return {
    el,
    update(st) {
      latest = st;
      const procs = procRecordOf(ctx);
      const k = `${st.timelineLength}:${st.timeline.at(-1)?.t}:${procs.length}:${procs.at(-1)?.t}:${[...shown].join()}`;
      if (k === key) return;
      key = k;
      const entries = buildDebrief(st.timeline, procs).filter((e) => shown.has(e.kind));
      list.replaceChildren(
        ...entries
          .slice(-200)
          .reverse()
          .map((e) => h('li', { className: `tl-${e.kind}` }, h('time', {}, clock(e.t)), h('span', { className: 'tl-kind' }, DEBRIEF_KINDS.find((x) => x.id === e.kind)?.label ?? e.kind), h('span', {}, e.who ? h('b', {}, `${e.who}: `) : null, e.text))),
      );
      if (!entries.length) list.append(h('li', { className: 'w-note' }, 'Nothing yet. The timeline starts with the first malfunction, lesson or practice.'));
      note.textContent = st.timelineLength > st.timeline.length ? `Showing the latest; the export has all ${st.timelineLength} entries.` : '';
      startRec.hidden = st.timelineLength > 0;
    },
  };
}
