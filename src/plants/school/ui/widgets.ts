/**
 * Reactor school's reading view (C5): the course overview, a chapter's
 * cards (with the *deeper* toggle), its checks, the two-plant comparison,
 * the bridges to the real plants, and the moderation bench's chart.
 *
 * Progress lives in this browser (`school/progress`); the benches are the
 * school model's tags and controls, drawn by the shell's ordinary widgets.
 */
import { evalCond } from '../../../sim/procedures/evaluate';
import { CHAPTERS, chapterById } from '../../../school/chapters';
import { answerRight, finalScore } from '../../../school/final';
import { bridgeDone, chapterProgress, chapterStatus, loadProgress, PROGRESS_EVENT, setDeeper, STORAGE, tutorialsDone, updateChapter, updateFinal } from '../../../school/progress';
import type { Bridge, Chapter, FinalCheck, Question } from '../../../school/types';
import { voidReactivity } from '../../../school/benches';
import { BANK_WORTH, rodDiff, rodWorth } from '../../../school/benches2';
import type { UiContext } from '../../../ui/context';
import { h, svg } from '../../../ui/dom';
import type { Widget } from '../../../ui/layout/types';
import type { Rendered } from '../../../ui/modern/widgets';
import { diagram } from './diagrams';

/** Paragraphs, bullet lists, **strong** and *emphasis* from the course's plain text. */
export function richText(text: string): HTMLElement {
  const out = h('div', { className: 'sc-text' });
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length && lines.every((l) => l.startsWith('- '))) {
      out.append(h('ul', {}, ...lines.map((l) => inline(h('li'), l.slice(2)))));
    } else if (lines.length) out.append(inline(h('p'), lines.join(' ')));
  }
  return out;
}

function inline<T extends HTMLElement>(el: T, text: string): T {
  for (const part of text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/)) {
    if (part.startsWith('**')) el.append(h('strong', {}, part.slice(2, -2)));
    else if (part.startsWith('*') && part.length > 2) el.append(h('em', {}, part.slice(1, -1)));
    else if (part) el.append(part);
  }
  return el;
}

/** Re-render on progress changes (from this or another window). */
function onProgress(fn: () => void): void {
  addEventListener(PROGRESS_EVENT, fn);
  addEventListener('storage', (e: StorageEvent) => {
    if (e.key === 'school.progress' || e.key?.endsWith('.tutorials.done')) fn();
  });
}

export function schoolWidget(w: Widget, ctx: UiContext): Rendered | undefined {
  if (w.kind !== 'school') return undefined;
  const ch = w.chapter ? chapterById(w.chapter) : undefined;
  switch (w.part) {
    case 'overview':
      return overview(ctx);
    case 'cards':
      return ch ? cards(ch) : undefined;
    case 'checks':
      return ch ? checks(ch, ctx) : undefined;
    case 'compare':
      return ch ? compare(ch) : undefined;
    case 'bridges':
      return ch ? bridges(ch) : undefined;
    case 'final':
      return ch?.final ? finalCheck(ch.final) : undefined;
    case 'certificate':
      return ch?.final ? certificate(ch.final) : undefined;
    case 'modCurve':
      return modCurve(ctx);
    case 'rodCurve':
      return rodCurve(ctx);
  }
}

// ---------------------------------------------------------------- overview

function overview(ctx: UiContext): Rendered {
  const list = h('ol', { className: 'sc-chapters' });
  const deeper = h('input', { type: 'checkbox' });
  deeper.onchange = () => setDeeper(deeper.checked);
  const render = () => {
    const p = loadProgress();
    deeper.checked = p.deeper;
    list.replaceChildren(
      ...CHAPTERS.map((ch) => {
        const st = chapterStatus(ch, p);
        const state = ch.coming ? 'coming' : st.done ? 'done' : st.read + st.checks + st.bridges > 0 ? 'started' : 'new';
        const go = h('button', { type: 'button', className: 'w-btn primary', disabled: Boolean(ch.coming) }, ch.coming ? 'Coming' : st.done ? 'Review' : state === 'started' ? 'Continue' : 'Start');
        go.onclick = () => ctx.show(ch.id);
        const meter = ch.coming
          ? h('small', {}, 'In a later part of the course')
          : h('small', {}, `${st.read}/${ch.cards.length} cards · ${st.checks}/${ch.checks.length} checks · ${st.bridges ? 'tried on a plant' : 'not yet tried on a plant'}`);
        return h(
          'li',
          { className: `sc-ch ${state}` },
          h('span', { className: 'sc-num' }, st.done ? '✓' : String(ch.number)),
          h('div', { className: 'sc-ch-body' }, h('b', {}, ch.title), h('span', {}, ch.question), meter),
          go,
        );
      }),
    );
  };
  const finalRow = h('div', { className: 'sc-final-row' });
  const renderFinal = () => {
    const f = CHAPTERS.find((c) => c.final)?.final;
    if (!f) return;
    const p = loadProgress();
    const sc = finalScore(f, p.final.answers, (id) => taskDone(f, id));
    const go = h('button', { type: 'button', className: 'w-btn primary' }, sc.passed ? 'See the certificate' : sc.answered ? 'Continue' : 'Take it');
    go.onclick = () => ctx.show('final');
    finalRow.className = `sc-final-row${sc.passed ? ' done' : ''}`;
    finalRow.replaceChildren(
      h('span', { className: 'sc-num' }, sc.passed ? '✓' : '★'),
      h(
        'div',
        { className: 'sc-ch-body' },
        h('b', {}, 'Final check'),
        h('span', {}, 'Questions from every chapter, answered once each, and four tasks on the plants. Scored, with a certificate.'),
        h('small', {}, sc.passed ? `Passed: ${sc.points} of ${sc.max} points` : `${sc.answered}/${f.questions.length} questions · ${sc.tasksDone}/${f.tasks.length} plant tasks · ${sc.points} of ${sc.max} points so far (${sc.needed} to pass)`),
      ),
      go,
    );
  };
  onProgress(() => {
    render();
    renderFinal();
  });
  render();
  renderFinal();
  const el = h(
    'div',
    { className: 'sc-overview' },
    richText(`Two reactors, one physics. *Unit 1* is a pressurised water reactor; *Unit 2* an RBMK, cooled by boiling water in a graphite stack. Each chapter asks one question, shows how both plants answer it, lets you try the idea on a small *bench* beside the text, checks it with a few questions, and then sends you to the real plant.

No physics is assumed. The mathematics is there for those who want it: switch on *deeper*.`),
    h('label', { className: 'sc-deeper' }, deeper, h('span', {}, h('b', {}, 'Deeper: '), 'show the mathematics on every card')),
    list,
    finalRow,
  );
  return { el, update() {} };
}

// ---------------------------------------------------------------- cards

/**
 * A chapter's cards. Every card is built at once and stacked in the same
 * place, only the current one visible, so the reader is as tall as the
 * chapter's tallest card (with or without *deeper*): the buttons and the
 * panels below never move as the reader turns the cards.
 */
function cards(ch: Chapter): Rendered {
  let i = Math.max(0, Math.min(ch.cards.length - 1, chapterProgress(loadProgress(), ch.id).read.length ? firstUnread(ch) : 0));
  const deeperToggle = h('input', { type: 'checkbox' });
  deeperToggle.onchange = () => setDeeper(deeperToggle.checked);
  const dots = h('div', { className: 'sc-dots' });
  const prev = h('button', { type: 'button', className: 'w-btn' }, '‹ Back');
  const next = h('button', { type: 'button', className: 'w-btn primary' }, 'Next ›');
  prev.onclick = () => go(i - 1);
  next.onclick = () => go(i + 1);
  const go = (n: number) => {
    i = Math.max(0, Math.min(ch.cards.length - 1, n));
    render();
  };
  const layers = ch.cards.map((card) => {
    const deeperBox = h('div', { className: 'sc-deeper-text' }, ...(card.deeper ? [h('b', {}, 'Deeper'), richText(card.deeper)] : []));
    const el = h(
      'div',
      { className: 'sc-layer' },
      h('div', { className: 'sc-card-head' }, h('span', { className: 'sc-q' }, `Chapter ${ch.number}: ${ch.question}`), h('h3', {}, card.title)),
      h('div', { className: 'sc-card' }, h('div', { className: 'sc-card-body' }, richText(card.text)), ...(card.diagram ? [h('div', { className: 'sc-diagram' }, diagram(card.diagram))] : [])),
      deeperBox,
    );
    return { el, deeperBox, hasDeeper: Boolean(card.deeper) };
  });
  const showDeeper = (on: boolean) => {
    deeperToggle.checked = on;
    for (const l of layers) l.deeperBox.hidden = !(on && l.hasDeeper);
  };
  function render(): void {
    const p = loadProgress();
    showDeeper(p.deeper);
    if (!chapterProgress(p, ch.id).read.includes(i)) updateChapter(ch.id, (c) => c.read.push(i));
    layers.forEach((l, k) => {
      l.el.classList.toggle('on', k === i);
      l.el.setAttribute('aria-hidden', String(k !== i));
    });
    const read = chapterProgress(loadProgress(), ch.id).read;
    dots.replaceChildren(
      ...ch.cards.map((c, k) => {
        const d = h('button', { type: 'button', className: `sc-dot${k === i ? ' on' : ''}${read.includes(k) ? ' read' : ''}`, title: c.title });
        d.onclick = () => go(k);
        return d;
      }),
    );
    prev.disabled = i === 0;
    next.textContent = i === ch.cards.length - 1 ? 'Now try the checks ↓' : 'Next ›';
    next.disabled = i === ch.cards.length - 1;
  }
  onProgress(() => showDeeper(loadProgress().deeper));
  render();
  const el = h(
    'div',
    { className: 'sc-cards' },
    h('div', { className: 'sc-stack' }, ...layers.map((l) => l.el)),
    h('div', { className: 'sc-card-nav' }, prev, dots, next),
    h('label', { className: 'sc-deeper small' }, deeperToggle, 'Deeper: show the mathematics'),
  );
  return { el, update() {} };
}

function firstUnread(ch: Chapter): number {
  const read = chapterProgress(loadProgress(), ch.id).read;
  const k = ch.cards.findIndex((_, i) => !read.includes(i));
  return k < 0 ? 0 : k;
}

// ---------------------------------------------------------------- checks

function checks(ch: Chapter, ctx: UiContext): Rendered {
  const items = ch.checks.map((q) => question(ch, q, ctx));
  const el = h('div', { className: 'sc-checks' }, h('p', { className: 'w-note' }, 'Answer each to mark it done; try as often as you like.'), ...items.map((x) => x.el));
  return { el, update: () => items.forEach((x) => x.update()) };
}

function question(ch: Chapter, q: Question, ctx: UiContext): Rendered {
  const isDone = () => chapterProgress(loadProgress(), ch.id).checks.includes(q.id);
  const feedback = h('div', { className: 'sc-feedback' });
  const markDone = () => {
    updateChapter(ch.id, (c) => c.checks.push(q.id));
    feedback.replaceChildren(h('b', {}, '✓ Right. '), q.explain);
    feedback.className = 'sc-feedback ok';
  };
  const wrong = (text = 'Not quite. Have another look at the cards, or try it on the bench.') => {
    feedback.replaceChildren(text);
    feedback.className = 'sc-feedback bad';
  };
  const controls = h('div', { className: 'sc-answer' });
  let held = 0;
  let lastT: number | undefined;
  const status = h('small', {});
  if (q.kind === 'choice') {
    const name = `q-${q.id}`;
    const radios = q.options.map((o, k) => {
      const r = h('input', { type: 'radio', name, value: String(k) });
      controls.append(h('label', { className: 'sc-option' }, r, o));
      return r;
    });
    const btn = h('button', { type: 'button', className: 'w-btn' }, 'Check');
    btn.onclick = () => {
      const k = radios.findIndex((r) => r.checked);
      if (k < 0) return wrong('Choose an answer first.');
      if (k === q.answer) markDone();
      else wrong();
    };
    controls.append(btn);
  } else if (q.kind === 'number') {
    const input = h('input', { type: 'number', className: 'sc-num', step: 'any' });
    input.addEventListener('keydown', (e) => e.stopPropagation());
    const btn = h('button', { type: 'button', className: 'w-btn' }, 'Check');
    const check = () => {
      const v = Number(input.value);
      if (input.value === '' || !Number.isFinite(v)) return wrong('Enter a number.');
      if (Math.abs(v - q.answer) <= q.tolerance) markDone();
      else wrong();
    };
    btn.onclick = check;
    input.addEventListener('keydown', (e) => e.key === 'Enter' && check());
    controls.append(input, q.unit ? h('span', {}, ` ${q.unit} `) : '', btn);
  } else {
    controls.append(status);
  }
  const el = h('div', { className: 'sc-question' }, h('div', { className: 'sc-q-text' }, h('span', { className: 'sc-tick' }), q.text), controls, feedback);
  const refresh = () => {
    const done = isDone();
    el.classList.toggle('done', done);
    if (done && !feedback.textContent) {
      feedback.replaceChildren(h('b', {}, '✓ Done. '), q.explain);
      feedback.className = 'sc-feedback ok';
    }
  };
  refresh();
  return {
    el,
    update() {
      refresh();
      if (q.kind !== 'bench' || isDone()) return;
      // Answered on the bench: the condition must hold for its time.
      const f = ctx.frame();
      const ok = evalCond(q.check, f.tags) === true;
      const dt = lastT === undefined ? 0 : Math.max(0, f.simTime - lastT);
      lastT = f.simTime;
      held = ok ? held + dt : 0;
      const need = q.hold ?? 0;
      status.textContent = ok ? (need ? `Holding… ${Math.min(need, held).toFixed(0)} of ${need} s` : 'Got it') : 'Watching the bench…';
      if (ok && held >= need) markDone();
    },
  };
}

// ---------------------------------------------------------------- compare

function compare(ch: Chapter): Rendered {
  const three = ch.compare.some((r) => r.fusion);
  const el = h(
    'table',
    { className: 'sc-compare' },
    h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Unit 1 (PWR)'), h('th', {}, 'Unit 2 (RBMK)'), three ? h('th', {}, 'Unit 3 (fusion)') : null)),
    h('tbody', {}, ...ch.compare.map((r) => h('tr', {}, h('th', {}, r.topic), h('td', {}, r.pwr), h('td', {}, r.rbmk), three ? h('td', {}, r.fusion ?? '') : null))),
  );
  return { el, update() {} };
}

// ---------------------------------------------------------------- bridges

function bridges(ch: Chapter): Rendered {
  const box = h('div', { className: 'sc-bridges' });
  const render = () => {
    const c = chapterProgress(loadProgress(), ch.id);
    box.replaceChildren(
      ...ch.bridges.map((b) => {
        const done = bridgeDone(c, b);
        // A bridge that compares Unit 2's cores offers one button for each.
        const opens =
          b.core === 'both'
            ? (['upgrade', '1986'] as const).map((core) => {
                const o = h('button', { type: 'button', className: 'w-btn primary' }, core === 'upgrade' ? 'Open with the upgraded core' : 'Open with the 1986 core');
                o.onclick = () => openBridge(b, core);
                return o;
              })
            : [h('button', { type: 'button', className: 'w-btn primary' }, b.tutorial ? 'Open and start the tutorial' : 'Open the plant')];
        if (b.core !== 'both') opens[0]!.onclick = () => openBridge(b);
        const mark = h('button', { type: 'button', className: 'w-btn' }, done ? 'Mark not done' : 'I’ve done it');
        mark.onclick = () =>
          updateChapter(ch.id, (x) => {
            x.bridges = done ? x.bridges.filter((id) => id !== b.id) : [...x.bridges, b.id];
          });
        return h(
          'div',
          { className: `sc-bridge${done ? ' done' : ''}` },
          h('div', {}, h('b', {}, `${done ? '✓ ' : ''}${b.label}`), richText(b.text)),
          h('div', { className: 'sc-bridge-btns' }, ...opens, b.tutorial && done ? null : mark),
        );
      }),
    );
  };
  onProgress(render);
  render();
  return { el: h('div', {}, h('p', { className: 'w-note' }, 'Each opens in a new window. A tutorial counts as done when you complete it there.'), box), update() {} };
}

/** Open a plant in a new window at a bridge's screen, focus and tutorial. */
function openBridge(b: Bridge, core = b.core === 'both' ? undefined : b.core): void {
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('plant', b.plant);
  if (core) url.searchParams.set('core', core);
  if (b.screen) url.searchParams.set('screen', b.screen);
  if (b.focus?.length) url.searchParams.set('focus', b.focus.join(','));
  if (b.tutorial) url.searchParams.set('tutorial', b.tutorial);
  window.open(url.toString(), `school-${b.id}${core ? `-${core}` : ''}`, 'popup,width=1400,height=900');
}

// ---------------------------------------------------------------- final check

/** A final-check task is done only when its tutorial has been completed on the plant. */
function taskDone(f: FinalCheck, id: string): boolean {
  const t = f.tasks.find((x) => x.id === id);
  return Boolean(t?.tutorial && tutorialsDone(STORAGE[t.plant] ?? t.plant).has(t.tutorial));
}

function finalCheck(f: FinalCheck): Rendered {
  const score = h('div', { className: 'sc-score' });
  const qbox = h('ol', { className: 'sc-final-qs' });
  const tbox = h('div', { className: 'sc-final-tasks' });
  const result = h('div', { className: 'sc-final-result' });
  const again = h('button', { type: 'button', className: 'w-btn' }, 'Start the questions again');
  again.onclick = () => {
    if (confirm('Clear your answers and take the questions again? Completed plant tasks still count.')) updateFinal((x) => (x.answers = {}));
  };

  // Questions keep their inputs between renders, so a half-typed answer survives a progress event.
  const items = f.questions.map((q) => {
    const li = h('li', { className: 'sc-question' });
    const text = h('div', { className: 'sc-q-text' }, h('span', { className: 'sc-tick' }), q.text);
    const controls = h('div', { className: 'sc-answer' });
    const feedback = h('div', { className: 'sc-feedback' });
    let read: () => number | undefined;
    if (q.kind === 'choice') {
      const radios = q.options.map((o, k) => {
        const r = h('input', { type: 'radio', name: `final-${q.id}`, value: String(k) });
        controls.append(h('label', { className: 'sc-option' }, r, o));
        return r;
      });
      read = () => {
        const k = radios.findIndex((r) => r.checked);
        return k < 0 ? undefined : k;
      };
    } else {
      const input = h('input', { type: 'number', className: 'sc-num', step: 'any' });
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') submit();
      });
      controls.append(input, q.unit ? h('span', {}, ` ${q.unit} `) : '');
      read = () => (input.value === '' || !Number.isFinite(Number(input.value)) ? undefined : Number(input.value));
    }
    const btn = h('button', { type: 'button', className: 'w-btn' }, 'Answer');
    const submit = () => {
      const v = read();
      if (v === undefined) {
        feedback.textContent = q.kind === 'choice' ? 'Choose an answer first.' : 'Enter a number.';
        feedback.className = 'sc-feedback bad';
        return;
      }
      updateFinal((x) => {
        if (!(q.id in x.answers)) x.answers[q.id] = v;
      });
    };
    btn.onclick = submit;
    controls.append(btn);
    li.append(text, controls, feedback);
    const render = (answers: Record<string, number>) => {
      const given = answers[q.id];
      const answered = given !== undefined;
      li.classList.toggle('done', answered && answerRight(f, q.id, given));
      li.classList.toggle('wrong', answered && !answerRight(f, q.id, given));
      for (const el of controls.querySelectorAll('input, button')) (el as HTMLInputElement).disabled = answered;
      if (answered) {
        const right = answerRight(f, q.id, given);
        const yours = q.kind === 'choice' ? q.options[given] : `${given}${q.unit ? ` ${q.unit}` : ''}`;
        feedback.replaceChildren(h('b', {}, right ? '✓ Right. ' : `✗ Your answer: ${yours}. `), q.explain);
        feedback.className = `sc-feedback ${right ? 'ok' : 'bad'}`;
        controls.querySelectorAll<HTMLInputElement>('input').forEach((r, k) => (r.type === 'radio' ? (r.checked = k === given) : (r.value = String(given))));
      } else if (feedback.className.includes('ok') || feedback.textContent?.startsWith('✗')) {
        feedback.replaceChildren();
        feedback.className = 'sc-feedback';
        controls.querySelectorAll<HTMLInputElement>('input').forEach((r) => (r.type === 'radio' ? (r.checked = false) : (r.value = '')));
      }
    };
    qbox.append(li);
    return render;
  });

  const render = () => {
    const p = loadProgress();
    const sc = finalScore(f, p.final.answers, (id) => taskDone(f, id));
    if (sc.passed && !p.final.passedAt) {
      updateFinal((x) => (x.passedAt = new Date().toISOString()));
      return;
    }
    score.replaceChildren(
      h('b', {}, `${sc.points} of ${sc.max} points`),
      h('span', {}, ` · ${sc.needed} to pass · questions ${sc.right}/${sc.answered} right (${sc.answered} of ${f.questions.length} answered) · plant tasks ${sc.tasksDone} of ${f.tasks.length}, ${f.taskPoints} points each`),
    );
    for (const r of items) r(p.final.answers);
    tbox.replaceChildren(
      ...f.tasks.map((t) => {
        const done = taskDone(f, t.id);
        const open = h('button', { type: 'button', className: 'w-btn primary' }, done ? 'Open again' : 'Open and start');
        open.onclick = () => openBridge(t);
        return h('div', { className: `sc-bridge${done ? ' done' : ''}` }, h('div', {}, h('b', {}, `${done ? '✓ ' : ''}${t.label}`), richText(t.text)), h('div', { className: 'sc-bridge-btns' }, open));
      }),
    );
    if (!sc.finished) {
      result.className = 'sc-final-result';
      result.textContent = `Answer every question to finish. Each is answered once: think before you press Answer.`;
    } else if (sc.passed) {
      result.className = 'sc-final-result ok';
      result.replaceChildren(h('b', {}, `Passed with ${sc.points} of ${sc.max}. `), 'Your certificate is beside this. ', again);
    } else {
      const short = sc.needed - sc.points;
      result.className = 'sc-final-result bad';
      result.replaceChildren(
        h('b', {}, `${sc.points} of ${sc.max}: ${short} short of the pass mark. `),
        sc.tasksDone < f.tasks.length ? `Each plant task you complete adds ${f.taskPoints}. ` : '',
        'Read the explanations, review the chapters, and try again. ',
        again,
      );
    }
    again.hidden = sc.answered === 0;
  };
  onProgress(render);
  render();
  const el = h(
    'div',
    { className: 'sc-final' },
    richText(`The course’s one scored check. Each question is worth a point and is answered *once*; each task on the plants is worth ${f.taskPoints} and counts when its tutorial is completed there. ${Math.round(f.pass * 100)} % passes.`),
    score,
    h('h4', {}, 'Questions'),
    qbox,
    h('h4', {}, 'Tasks on the plants'),
    tbox,
    result,
  );
  return { el, update() {} };
}

function certificate(f: FinalCheck): Rendered {
  const box = h('div', { className: 'sc-cert-box' });
  const name = h('input', { type: 'text', className: 'sc-cert-name-input', placeholder: 'Your name', maxLength: 60 });
  name.addEventListener('keydown', (e) => e.stopPropagation());
  name.onchange = () => updateFinal((x) => (x.name = name.value.trim()));
  const print = h('button', { type: 'button', className: 'w-btn primary' }, 'Print');
  print.onclick = () => window.print();
  const render = () => {
    const p = loadProgress();
    const sc = finalScore(f, p.final.answers, (id) => taskDone(f, id));
    if (document.activeElement !== name) name.value = p.final.name;
    if (!sc.passed) {
      box.replaceChildren(h('p', { className: 'w-note' }, `Pass the final check (${sc.needed} of ${sc.max} points) to earn the certificate.`));
      return;
    }
    const when = p.final.passedAt ? new Date(p.final.passedAt) : new Date();
    const chapters = CHAPTERS.filter((c) => !c.coming);
    box.replaceChildren(
      h(
        'div',
        { className: 'sc-certificate' },
        h('div', { className: 'sc-cert-org' }, 'Reactor school'),
        h('div', { className: 'sc-cert-title' }, 'Certificate of completion'),
        h('div', { className: 'sc-cert-name' }, p.final.name || 'Your name here'),
        h('p', {}, `has completed the course in reactor physics and operation on Unit 1 (a pressurised water reactor) and Unit 2 (an RBMK), and passed its final check with ${sc.points} of ${sc.max} points.`),
        h('ol', { className: 'sc-cert-chapters' }, ...chapters.map((c) => h('li', { className: chapterStatus(c, p).done ? 'done' : '' }, c.title))),
        h('div', { className: 'sc-cert-date' }, when.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })),
      ),
      h('div', { className: 'sc-cert-tools' }, h('label', {}, 'Name on the certificate ', name), print),
    );
  };
  onProgress(render);
  render();
  return { el: box, update() {} };
}

// ---------------------------------------------------------------- moderation bench chart

function modCurve(ctx: UiContext): Rendered {
  const W = 320;
  const H = 210;
  const pad = { l: 44, r: 10, t: 10, b: 26 };
  const x = (v: number) => pad.l + v * (W - pad.l - pad.r);
  const lo = -15000;
  const hi = 3000;
  const y = (pcm: number) => pad.t + ((hi - pcm) / (hi - lo)) * (H - pad.t - pad.b);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'sc-curve' });
  for (const pcm of [-15000, -10000, -5000, 0]) {
    root.append(svg('line', { x1: pad.l, x2: W - pad.r, y1: y(pcm), y2: y(pcm), class: pcm === 0 ? 'zero' : 'grid' }), svg('text', { x: pad.l - 4, y: y(pcm) + 3, 'text-anchor': 'end' }, `${pcm / 1000}k`));
  }
  for (const v of [0, 0.5, 1]) root.append(svg('text', { x: x(v), y: H - 8, 'text-anchor': 'middle' }, `${v * 100} %`));
  const line = (f: (v: number) => number, cls: string) => {
    const d = Array.from({ length: 21 }, (_, k) => k / 20).map((v, k) => `${k ? 'L' : 'M'} ${x(v).toFixed(1)} ${y(f(v) * 1e5).toFixed(1)}`).join(' ');
    root.append(svg('path', { d, class: `curve ${cls}` }));
  };
  line((v) => voidReactivity(v).pwr, 'pwr');
  line((v) => voidReactivity(v).rbmk86, 'rbmk86');
  line((v) => voidReactivity(v).rbmkUp, 'rbmkup');
  const marker = svg('line', { y1: pad.t, y2: H - pad.b, class: 'marker' });
  root.append(marker);
  const el = h(
    'div',
    { className: 'sc-curve-wrap' },
    root,
    h('div', { className: 'sc-legend' }, h('span', { className: 'pwr' }, 'Unit 1'), h('span', { className: 'rbmk86' }, 'Unit 2, 1986 core'), h('span', { className: 'rbmkup' }, 'Unit 2, upgraded')),
    h('small', {}, 'Reactivity (pcm) against steam in the coolant'),
  );
  return {
    el,
    update() {
      const v = ctx.num('MOD.VOID') / 100;
      marker.setAttribute('x1', String(x(v)));
      marker.setAttribute('x2', String(x(v)));
    },
  };
}

// ---------------------------------------------------------------- rods bench chart

function rodCurve(ctx: UiContext): Rendered {
  const W = 320;
  const H = 190;
  const pad = { l: 44, r: 40, t: 10, b: 26 };
  const x = (f: number) => pad.l + f * (W - pad.l - pad.r);
  const y = (pcm: number) => pad.t + (1 - pcm / BANK_WORTH) * (H - pad.t - pad.b);
  const yd = (d: number) => pad.t + (1 - d / 22) * (H - pad.t - pad.b);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'sc-curve' });
  for (const pcm of [0, 500, 1000]) root.append(svg('line', { x1: pad.l, x2: W - pad.r, y1: y(pcm), y2: y(pcm), class: 'grid' }), svg('text', { x: pad.l - 4, y: y(pcm) + 3, 'text-anchor': 'end' }, `${pcm}`));
  for (const d of [0, 10, 20]) root.append(svg('text', { x: W - pad.r + 4, y: yd(d) + 3 }, `${d}`));
  for (const f of [0, 0.5, 1]) root.append(svg('text', { x: x(f), y: H - 8, 'text-anchor': 'middle' }, `${f * 100} %`));
  let d1 = '';
  let d2 = '';
  for (let k = 0; k <= 40; k++) {
    const f = k / 40;
    d1 += `${k ? 'L' : 'M'} ${x(f).toFixed(1)} ${y(rodWorth(f)).toFixed(1)} `;
    d2 += `${k ? 'L' : 'M'} ${x(f).toFixed(1)} ${yd(rodDiff(f)).toFixed(1)} `;
  }
  root.append(svg('path', { d: d1, class: 'curve pwr' }), svg('path', { d: d2, class: 'curve rbmkup dashed' }));
  const marker = svg('line', { y1: pad.t, y2: H - pad.b, class: 'marker' });
  root.append(marker);
  const el = h(
    'div',
    { className: 'sc-curve-wrap' },
    root,
    h('div', { className: 'sc-legend' }, h('span', { className: 'pwr' }, 'Integral worth, pcm (left)'), h('span', { className: 'rbmkup' }, 'Differential, pcm per % (right)')),
  );
  return {
    el,
    update() {
      const f = ctx.num('RODS.INSERT') / 100;
      marker.setAttribute('x1', String(x(f)));
      marker.setAttribute('x2', String(x(f)));
    },
  };
}
