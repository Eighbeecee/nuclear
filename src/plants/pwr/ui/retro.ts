/**
 * Unit 1's own panel hardware for the retro theme: rod position indicators,
 * reactor trip breakers, permissive lights, reactivity balance meters and the
 * axial power meter bank.
 */
import type { UiContext } from '../../../ui/context';
import { h, svg } from '../../../ui/dom';
import { formatValue } from '../../../ui/format';
import type { Widget } from '../../../ui/layout/types';
import type { Rendered } from '../../../ui/modern/widgets';
import { plate } from '../../../ui/retro/widgets';
import { AXIAL_NODES } from '../sim/params';
import { afdText, axialValues } from './axialWidget';
import { PERMISSIVES } from './modern';

export function pwrRetroWidget(w: Widget, ctx: UiContext): Rendered | undefined {
  switch (w.kind) {
    case 'rods':
      return rodPositions(ctx);
    case 'reactivity':
      return reactivityMeters(ctx);
    case 'trips':
      return tripPanel(ctx);
    case 'permissives':
      return permissiveLights(ctx);
    case 'axialShape':
      return axialMeters(ctx);
    default:
      return undefined;
  }
}

// ---------------------------------------------------------------- Reactor trip breakers

/** Breaker position lamps (red closed, green open, as on the board), with first-out and trip-signal windows. */
function tripPanel(ctx: UiContext): Rendered {
  const closed = h('div', { className: 'rw-lamp-lens red' });
  const open = h('div', { className: 'rw-lamp-lens green' });
  const first = h('div', { className: 'rw-window text' });
  const signals = h('div', { className: 'rw-window text' });
  const el = h(
    'div',
    { className: 'rw-trips rw-wide' },
    plate('Reactor trip breakers'),
    h('div', { className: 'rw-breaker' }, h('div', { className: 'rw-lamp' }, closed, h('div', { className: 'rw-lamp-text' }, 'CLOSED')), h('div', { className: 'rw-lamp' }, open, h('div', { className: 'rw-lamp-text' }, 'OPEN (TRIPPED)'))),
    h('div', { className: 'rw-trip-row' }, plate('First out'), first),
    h('div', { className: 'rw-trip-row' }, plate('Trip signals'), signals),
  );
  return {
    el,
    update() {
      const tripped = Boolean(ctx.value('RPS.TRIPPED'));
      closed.classList.toggle('on', !tripped);
      open.classList.toggle('on', tripped);
      first.textContent = tripped ? String(ctx.value('RPS.TRIP_CAUSE') ?? '—') : '—';
      const a = String(ctx.value('RPS.ACTIVE') ?? '—');
      signals.textContent = a;
      signals.classList.toggle('warn', a !== '—');
    },
  };
}

// ---------------------------------------------------------------- Permissive status lights

/** Backlit permissive status windows: the legend lights white when the permissive is in. */
function permissiveLights(ctx: UiContext): Rendered {
  const tiles = PERMISSIVES.map(([tag, name, desc]) => {
    const el = h('div', { className: 'rw-perm', title: tag }, h('div', { className: 'rw-perm-name' }, name), h('div', { className: 'rw-perm-desc' }, desc));
    return { tag, el };
  });
  return {
    el: h('div', { className: 'rw-perms rw-wide' }, ...tiles.map((t) => t.el)),
    update() {
      for (const t of tiles) t.el.classList.toggle('on', Boolean(ctx.value(t.tag)));
    },
  };
}

// ---------------------------------------------------------------- Rod position indicators

const ROD_BANKS = [
  ['SA', 'SA'],
  ['SB', 'SB'],
  ['CA', 'A'],
  ['CB', 'B'],
  ['CC', 'C'],
  ['CD', 'D'],
] as const;
const ROD_STEPS = 228;

/** One vertical edgewise indicator per bank (0 at the bottom, 228 fully withdrawn) with a step counter. */
function rodPositions(ctx: UiContext): Rendered {
  const top = 8;
  const bottom = 132;
  const y = (p: number) => bottom - (Math.min(ROD_STEPS, Math.max(0, p)) / ROD_STEPS) * (bottom - top);
  const banks = ROD_BANKS.map(([id, label]) => {
    const face = svg('svg', { viewBox: '0 0 44 140', class: 'rw-rodpi-svg', role: 'img', 'aria-label': `Bank ${label} position` });
    face.append(svg('rect', { x: 1, y: 1, width: 42, height: 138, rx: 3, class: 'rw-face' }));
    for (let p = 0; p <= ROD_STEPS; p += 12) {
      const major = p % 48 === 0 || p === ROD_STEPS;
      face.append(svg('line', { x1: 6, x2: major ? 16 : 12, y1: y(p), y2: y(p), class: major ? 'rw-tick major' : 'rw-tick' }));
      if (major && p < ROD_STEPS) face.append(svg('text', { x: 18, y: y(p) + 3, class: 'rw-tick-label' }, String(p)));
    }
    face.append(svg('line', { x1: 6, x2: 16, y1: y(ROD_STEPS), y2: y(ROD_STEPS), class: 'rw-tick major' }));
    const pointer = svg('path', { d: 'M40 0 L30 -5 L30 5 Z', class: 'rw-pointer' });
    face.append(pointer);
    const count = h('div', { className: 'rw-odometer' });
    const bottomLamp = h('div', { className: 'rw-lamp-lens mini green', title: 'Rod bottom' });
    const el = h('div', { className: 'rw-rodpi' }, h('div', { className: 'rw-plate' }, label), face, count, bottomLamp);
    return { id, el, pointer, count, bottomLamp, last: NaN };
  });
  const overlap = h('div', { className: 'rw-window' });
  const limit = h('div', { className: 'rw-window' });
  const rilLamp = h('div', { className: 'rw-lamp-lens mini amber-lens' });
  const el = h(
    'div',
    { className: 'rw-rods rw-wide' },
    h('div', { className: 'rw-rodpi-row' }, ...banks.map((b) => b.el)),
    h(
      'div',
      { className: 'rw-rod-foot' },
      h('div', { className: 'rw-rod-stat' }, plate('Bank overlap'), overlap),
      h('div', { className: 'rw-rod-stat' }, plate('Insertion limit'), limit),
      h('div', { className: 'rw-rod-stat lamp' }, rilLamp, h('span', { className: 'rw-lamp-text' }, 'Below limit')),
    ),
  );
  return {
    el,
    update() {
      for (const b of banks) {
        const p = ctx.num(`ROD.${b.id}.POS`);
        if (p === b.last) continue;
        b.last = p;
        b.pointer.style.transform = `translateY(${y(p)}px)`;
        b.count.textContent = String(Math.round(p)).padStart(3, '0');
        b.bottomLamp.classList.toggle('on', p < 1);
      }
      const c = ctx.num('ROD.OVERLAP.COUNTER');
      const l = ctx.num('ROD.INSERTION_LIMIT');
      overlap.textContent = String(Math.round(c));
      limit.textContent = String(Math.round(l));
      rilLamp.classList.toggle('on', c < l && !ctx.value('RPS.TRIPPED'));
    },
  };
}

// ---------------------------------------------------------------- Reactivity balance meters

const RHO_TERMS = [
  ['RODS', 'Rods'],
  ['BORON', 'Boron'],
  ['DOPPLER', 'Doppler'],
  ['MOD', 'Moderator'],
  ['XENON', 'Xenon'],
  ['SAMARIUM', 'Samarium'],
] as const;

/** Centre-zero meters on a square-root scale (so a −2 pcm term still moves next to −15 000 pcm of boron). */
function reactivityMeters(ctx: UiContext): Rendered {
  const W = 220;
  const pad = 10;
  const sq = (v: number) => Math.sign(v) * Math.min(1, Math.sqrt(Math.abs(v) / 16000));
  const x = (v: number) => W / 2 + sq(v) * (W / 2 - pad);
  const marks = [-16000, -4000, -1000, 0, 1000, 4000, 16000];
  const rows = RHO_TERMS.map(([k, label]) => {
    const face = svg('svg', { viewBox: `0 0 ${W} 26`, class: 'rw-rho-svg' });
    face.append(svg('rect', { x: 1, y: 1, width: W - 2, height: 24, rx: 3, class: 'rw-face' }));
    for (const m of marks) face.append(svg('line', { x1: x(m), x2: x(m), y1: 4, y2: m === 0 ? 22 : 10, class: m === 0 ? 'rw-tick major' : 'rw-tick' }));
    const pointer = svg('path', { d: 'M0 24 L-5 13 L5 13 Z', class: 'rw-pointer' });
    face.append(pointer);
    const val = h('div', { className: 'rw-window' });
    const row = h('div', { className: 'rw-rho-row' }, h('div', { className: 'rw-plate' }, label), face, val);
    return { k, row, pointer, val };
  });
  const scale = h('div', { className: 'rw-rho-scale' }, h('span', {}, '−16k'), h('span', {}, '−4k'), h('span', {}, '0'), h('span', {}, '+4k'), h('span', {}, '+16k'));
  const total = h('div', { className: 'rw-window big' });
  const el = h(
    'div',
    { className: 'rw-rho rw-wide' },
    ...rows.map((r) => r.row),
    h('div', { className: 'rw-rho-row foot' }, h('span'), scale, h('span')),
    h('div', { className: 'rw-rho-total' }, plate('Total reactivity, pcm'), total),
  );
  return {
    el,
    update() {
      for (const r of rows) {
        const v = ctx.num(`RX.RHO.${r.k}`);
        r.pointer.style.transform = `translateX(${x(v)}px)`;
        r.val.textContent = `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}`;
      }
      const t = ctx.num('RX.RHO.TOTAL');
      total.textContent = `${t >= 0 ? '+' : '−'}${Math.abs(t).toFixed(1)}`;
      total.classList.toggle('warn', Math.abs(t) > 50);
    },
  };
}

// ---------------------------------------------------------------- Axial power meter bank (M11)

/** One horizontal edgewise meter per axial node on a single face, with axial offset and ΔI windows. */
function axialMeters(ctx: UiContext): Rendered {
  const N = AXIAL_NODES;
  const W = 300;
  const ROW = 208 / N;
  const top = 26;
  const H = top + N * ROW + 8;
  const x0 = 46;
  const x1 = W - 14;
  const MAX = 2;
  const x = (v: number) => x0 + (Math.max(0, Math.min(MAX, v)) / MAX) * (x1 - x0);
  const face = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'rw-axial-svg', role: 'img', 'aria-label': 'Axial power shape' });
  face.append(svg('rect', { x: 2, y: 2, width: W - 4, height: H - 4, rx: 4, class: 'rw-face' }));
  for (let v = 0; v <= MAX + 1e-9; v += 0.25) {
    const major = Math.abs(v * 2 - Math.round(v * 2)) < 1e-9;
    face.append(svg('line', { x1: x(v), x2: x(v), y1: top - (major ? 10 : 6), y2: top - 2, class: major ? 'rw-tick major' : 'rw-tick' }));
    if (major) face.append(svg('text', { x: x(v), y: top - 13, class: 'rw-tick-label', 'text-anchor': 'middle' }, v.toFixed(1)));
  }
  face.append(svg('line', { x1: x(1), x2: x(1), y1: top, y2: top + N * ROW, class: 'rw-axial-avg' }));
  face.append(svg('rect', { x: x(1.6), y: top, width: x(MAX) - x(1.6), height: N * ROW, class: 'rw-zone alarm-band faint' }));
  const pointers = Array.from({ length: N }, (_, k) => {
    const y = top + (N - 1 - k) * ROW + ROW / 2;
    face.append(svg('line', { x1: x0, x2: x1, y1: y, y2: y, class: 'rw-axial-track' }));
    if (k % 2 === 1) face.append(svg('text', { x: x0 - 6, y: y + 3, class: 'rw-tick-label', 'text-anchor': 'end' }, String(k + 1)));
    const p = svg('rect', { x: -1.5, y: y - ROW / 2 + 1, width: 3, height: Math.max(2, ROW - 2), class: 'rw-pointer' });
    face.append(p);
    return p;
  });
  face.append(svg('text', { x: 8, y: top + 8, class: 'rw-axial-end' }, 'TOP'), svg('text', { x: 8, y: top + N * ROW - 2, class: 'rw-axial-end' }, 'BTM'));
  const ao = h('div', { className: 'rw-window' });
  const afd = h('div', { className: 'rw-window' });
  const el = h(
    'div',
    { className: 'rw-axial rw-wide' },
    plate('Axial power (relative to average)'),
    face,
    h('div', { className: 'rw-axial-foot' }, plate('Axial offset'), ao, plate('ΔI'), afd),
  );
  return {
    el,
    update() {
      const shape = axialValues(ctx);
      pointers.forEach((p, k) => p.setAttribute('transform', `translate(${x(shape[k] ?? 0)} 0)`));
      ao.textContent = `${formatValue(ctx.value('NI.AO'), { precision: 1 })} %`;
      afd.textContent = afdText(ctx);
      const off = Math.abs(ctx.num('NI.AFD') - ctx.num('NI.AFD.TARGET')) > 5 && ctx.num('NI.PR.PCT') > 50;
      afd.classList.toggle('warn', off);
    },
  };
}
