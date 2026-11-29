/** Tutorial library, the docked tutorial panel, and the 1/M plot. */
import { INITIAL_CONDITION_LABELS, type InitialCondition } from '../../engine/types';
import type { UiContext } from '../context';
import { h } from '../dom';
import type { Rendered } from './widgets';

interface TutorialInfo {
  id: string;
  title: string;
  summary: string;
  ic: InitialCondition;
  minutes: string;
  steps: number;
}
export interface TutorialState {
  id: string;
  title: string;
  status: 'running' | 'complete' | 'failed';
  message: string;
  index: number;
  total: number;
  steps: string[];
  step: {
    title: string;
    text: string;
    why: string;
    manual: boolean;
    hint: string;
    focus: string[];
    screen: string;
    speed: number;
    held: number;
    hold: number;
  };
  warnings: string[];
}

const DONE_KEY = 'unit1.tutorials.done';
const PAUSE_KEY = 'unit1.tutorials.pause';

export function tutorialState(ctx: UiContext): TutorialState | null {
  const raw = ctx.value('TUT.STATE');
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(raw) as TutorialState;
  } catch {
    return null;
  }
}

function doneSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
function markDone(id: string): void {
  try {
    const s = doneSet();
    s.add(id);
    localStorage.setItem(DONE_KEY, JSON.stringify([...s]));
  } catch {
    /* storage unavailable */
  }
}
function pauseAtSteps(): boolean {
  try {
    return localStorage.getItem(PAUSE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function startTutorial(ctx: UiContext, t: TutorialInfo): void {
  if (confirm(`Start "${t.title}"? The plant restarts at ${INITIAL_CONDITION_LABELS[t.ic].toLowerCase()} and the current session is lost.`)) {
    ctx.client.command('tutorial.start', { id: t.id });
  }
}

// ---------------------------------------------------------------- Library

export function tutorialsWidget(ctx: UiContext): Rendered {
  const list = ((ctx.meta.extras ?? {}) as { tutorials?: TutorialInfo[] }).tutorials ?? [];
  const items = list.map((t) => {
    const tick = h('span', { className: 'tut-tick', title: 'Completed' });
    const start = h('button', { type: 'button', className: 'w-btn primary' }, 'Start');
    start.onclick = () => startTutorial(ctx, t);
    const el = h(
      'article',
      { className: 'scn-card' },
      h('div', { className: 'scn-card-head' }, h('strong', {}, t.title), tick),
      h('div', { className: 'scn-meta' }, `Starts at ${INITIAL_CONDITION_LABELS[t.ic].toLowerCase()} · ${t.steps} steps · ${t.minutes}`),
      h('p', {}, t.summary),
      start,
    );
    return { t, tick, el };
  });
  const guide = h('p', { className: 'w-note' }, 'New to the plant? Play them in order. The written operator guide (docs/operator-guide.md in the repository) covers the same procedures.');
  return {
    el: h('div', { className: 'w-tutorials' }, guide, ...items.map((i) => i.el)),
    update() {
      const done = doneSet();
      for (const i of items) i.tick.textContent = done.has(i.t.id) ? '✓ done' : '';
    },
  };
}

// ---------------------------------------------------------------- Docked panel

export interface TutorialPanelHooks {
  /** Highlight widgets showing these tag/input ids, opening `screen` (or wherever they are). */
  highlight(ids: string[], screen: string): void;
}

export function createTutorialPanel(ctx: UiContext, hooks: TutorialPanelHooks): { el: HTMLElement; update(): void } {
  const title = h('div', { className: 'tut-title' });
  const progress = h('div', { className: 'tut-progress' });
  const stepTitle = h('h3', { className: 'tut-step-title' });
  const text = h('p', { className: 'tut-text' });
  const why = h('details', { className: 'tut-why' }, h('summary', {}, 'Why?'));
  const whyText = h('p');
  why.append(whyText);
  const hint = h('p', { className: 'tut-hint' });
  const warnings = h('div', { className: 'tut-warnings' });
  const holdNote = h('div', { className: 'tut-hold' });
  const result = h('p', { className: 'tut-result' });
  const showMe = h('button', { type: 'button', className: 'w-btn primary' }, 'Show me');
  const speedBtn = h('button', { type: 'button', className: 'w-btn' });
  const back = h('button', { type: 'button', className: 'w-btn' }, '‹ Back');
  const next = h('button', { type: 'button', className: 'w-btn primary' });
  const close = h('button', { type: 'button', className: 'w-btn tut-close', title: 'Close the tutorial' }, '✕');
  const pause = h('input', { type: 'checkbox', checked: pauseAtSteps() });
  pause.onchange = () => {
    try {
      localStorage.setItem(PAUSE_KEY, String(pause.checked));
    } catch {
      /* storage unavailable */
    }
  };
  back.onclick = () => ctx.client.command('tutorial.back');
  next.onclick = () => {
    ctx.client.command('tutorial.next');
    if (ctx.frame().paused) ctx.client.setPaused(false);
  };
  close.onclick = () => {
    if (confirm('Close the tutorial? The plant keeps running.')) ctx.client.command('tutorial.stop');
  };

  let current: TutorialState | null = null;
  showMe.onclick = () => current && hooks.highlight(current.step.focus, current.step.screen);
  speedBtn.onclick = () => {
    if (!current?.step.speed) return;
    ctx.client.setTimeScale(current.step.speed);
    ctx.client.setPaused(false);
  };

  const body = h(
    'div',
    { className: 'tut-body' },
    progress,
    stepTitle,
    text,
    why,
    holdNote,
    hint,
    warnings,
    result,
    h('div', { className: 'tut-actions' }, showMe, speedBtn),
    h('div', { className: 'tut-nav' }, back, next),
    h('label', { className: 'tut-pause' }, pause, ' Pause at each new step'),
  );
  const el = h('section', { className: 'tutorial-panel', ariaLabel: 'Tutorial' }, h('div', { className: 'tut-head' }, title, close), body);
  el.hidden = true;

  let lastKey = '';
  return {
    el,
    update() {
      const st = tutorialState(ctx);
      current = st;
      el.hidden = !st;
      if (!st) {
        lastKey = '';
        return;
      }
      const key = `${st.id}:${st.index}:${st.status}`;
      if (key !== lastKey) {
        // New step: optionally pause so the player can read it, and highlight its focus.
        if (lastKey && st.status === 'running' && pause.checked && !ctx.frame().paused) ctx.client.setPaused(true);
        if (st.status === 'complete') markDone(st.id);
        lastKey = key;
        why.open = false;
      }
      title.textContent = st.title;
      progress.textContent = `Step ${st.index + 1} of ${st.total}`;
      stepTitle.textContent = st.step.title;
      text.textContent = st.step.text;
      why.hidden = !st.step.why;
      whyText.textContent = st.step.why;
      hint.hidden = !st.step.hint;
      hint.textContent = st.step.hint ? `Hint: ${st.step.hint}` : '';
      warnings.replaceChildren(...st.warnings.map((w) => h('p', { className: 'tut-warning' }, w)));
      holdNote.hidden = !(st.step.hold && st.step.held > 0);
      holdNote.textContent = `Holding… ${Math.min(st.step.held, st.step.hold)} / ${st.step.hold} s`;
      showMe.hidden = !st.step.focus.length;
      speedBtn.hidden = !st.step.speed || ctx.frame().timeScale === st.step.speed;
      speedBtn.textContent = `Run at ${st.step.speed}×`;
      const last = st.index === st.total - 1;
      next.textContent = st.status !== 'running' ? 'Done' : last ? 'Finish' : st.step.manual ? 'Next ›' : 'Skip ›';
      next.disabled = st.status !== 'running';
      back.disabled = st.index === 0 || st.status !== 'running';
      result.hidden = st.status === 'running';
      result.textContent = st.status === 'complete' ? 'Tutorial complete. Well done!' : st.message;
      result.className = `tut-result ${st.status}`;
    },
  };
}

// ---------------------------------------------------------------- 1/M plot

export function invmWidget(ctx: UiContext): Rendered {
  const canvas = h('canvas', { className: 'trend-canvas invm-canvas' });
  canvas.style.height = '160px';
  const note = h('p', { className: 'w-note' }, 'Points are recorded at each rod position once the counts settle (rods still for a minute) while subcritical. The dashed line extrapolates to 1/M = 0, the predicted critical position.');
  const el = h('div', { className: 'w-trend' }, h('div', { className: 'trend-title' }, 'Inverse count rate (1/M)'), canvas, note);
  let lastKey = '';
  const draw = () => {
    const raw = ctx.value('NI.INVM.STATE');
    const pts = (typeof raw === 'string' && raw ? JSON.parse(raw) : []) as [number, number][];
    const pred = ctx.num('NI.INVM.PREDICT');
    const ecp = ctx.num('RX.ECP.COUNTER');
    const counter = ctx.num('ROD.OVERLAP.COUNTER');
    const key = `${raw}|${pred}|${Math.round(ecp)}|${Math.round(counter)}|${canvas.clientWidth}`;
    if (key === lastKey) return;
    lastKey = key;
    const w = canvas.clientWidth;
    const hh = canvas.clientHeight;
    if (!w || !hh) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
    const g = canvas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    const css = getComputedStyle(canvas);
    const grid = css.getPropertyValue('--trend-grid').trim() || '#2b343e';
    const text = css.getPropertyValue('--trend-text').trim() || '#8794a1';
    const pad = { l: 34, r: 8, t: 8, b: 18 };
    const pw = w - pad.l - pad.r;
    const ph = hh - pad.t - pad.b;
    const x = (c: number) => pad.l + (c / 612) * pw;
    const y = (v: number) => pad.t + ph - Math.min(1.05, Math.max(0, v)) * ph;
    g.font = '11px system-ui, sans-serif';
    g.strokeStyle = grid;
    g.fillStyle = text;
    for (const v of [0, 0.5, 1]) {
      g.beginPath();
      g.moveTo(pad.l, y(v) + 0.5);
      g.lineTo(pad.l + pw, y(v) + 0.5);
      g.stroke();
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(String(v), pad.l - 6, y(v));
    }
    g.textBaseline = 'alphabetic';
    for (const c of [0, 128, 256, 384, 512, 612]) {
      g.textAlign = 'center';
      g.fillText(String(c), x(c), hh - 4);
    }
    // ECP marker
    if (Number.isFinite(ecp)) {
      g.strokeStyle = '#b48cff';
      g.setLineDash([2, 3]);
      g.beginPath();
      g.moveTo(x(ecp), pad.t);
      g.lineTo(x(ecp), pad.t + ph);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#b48cff';
      g.textAlign = 'left';
      g.fillText('ECP', x(ecp) + 3, pad.t + 10);
    }
    // Current position
    if (Number.isFinite(counter)) {
      g.strokeStyle = text;
      g.beginPath();
      g.moveTo(x(counter), pad.t + ph - 6);
      g.lineTo(x(counter), pad.t + ph);
      g.stroke();
    }
    // Extrapolation
    if (pts.length >= 2 && Number.isFinite(pred)) {
      const [c1, m1] = pts[pts.length - 1]!;
      g.strokeStyle = '#f5b301';
      g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(x(c1), y(m1));
      g.lineTo(x(pred), y(0));
      g.stroke();
      g.setLineDash([]);
    }
    g.fillStyle = '#4fa3ff';
    for (const [c, m] of pts) {
      g.beginPath();
      g.arc(x(c), y(m), 3.5, 0, Math.PI * 2);
      g.fill();
    }
  };
  new ResizeObserver(() => {
    lastKey = '';
    draw();
  }).observe(canvas);
  return { el, update: draw };
}
