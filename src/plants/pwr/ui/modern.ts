/**
 * Unit 1's own widgets in the modern theme: rod banks, reactivity balance,
 * permissives, trip status, the plant mimic, the axial shape and the 1/M plot.
 */
import type { UiContext } from '../../../ui/context';
import { h } from '../../../ui/dom';
import type { Widget } from '../../../ui/layout/types';
import type { Rendered } from '../../../ui/modern/widgets';
import { axialShapeWidget } from './axialWidget';
import { createMimic } from './mimic';

export function pwrModernWidget(w: Widget, ctx: UiContext): Rendered | undefined {
  switch (w.kind) {
    case 'rods':
      return rodsWidget(ctx);
    case 'reactivity':
      return reactivityWidget(ctx);
    case 'axialShape':
      return axialShapeWidget(ctx);
    case 'permissives':
      return permissivesWidget(ctx);
    case 'trips':
      return tripsWidget(ctx);
    case 'mimic':
      return createMimic(ctx);
    case 'invm':
      return invmWidget(ctx);
    default:
      return undefined;
  }
}

/** Tag ids the PWR's own widgets show (tutorial "show me"). */
export function pwrWidgetRefs(w: Widget): string[] | undefined {
  switch (w.kind) {
    case 'rods':
      return ['ROD.OVERLAP.COUNTER', 'ROD.INSERTION_LIMIT', 'ROD.CD.POS'];
    case 'reactivity':
      return ['RX.RHO.TOTAL'];
    case 'axialShape':
      return ['CORE.AXIAL', 'NI.AO', 'NI.AFD'];
    default:
      return undefined;
  }
}

// ---------------------------------------------------------------- Composite widgets

const BANKS = [
  ['SA', 'SA'],
  ['SB', 'SB'],
  ['CA', 'A'],
  ['CB', 'B'],
  ['CC', 'C'],
  ['CD', 'D'],
] as const;

function rodsWidget(ctx: UiContext): Rendered {
  const cols = BANKS.map(([id, label]) => {
    const fill = h('div', { className: 'rod-fill' });
    const pos = h('span', { className: 'rod-pos' });
    const col = h('div', { className: 'rod-col' }, h('div', { className: 'rod-track' }, fill), h('span', { className: 'rod-name' }, label), pos);
    return { id, fill, pos, col };
  });
  const ril = h('div', { className: 'rod-ril' });
  const el = h('div', { className: 'w-rods' }, h('div', { className: 'rod-grid' }, ...cols.map((c) => c.col)), ril);
  return {
    el,
    update() {
      for (const c of cols) {
        const p = ctx.num(`ROD.${c.id}.POS`);
        // Fill shows inserted length from the top (rods enter from above).
        c.fill.style.height = `${(1 - p / 228) * 100}%`;
        c.pos.textContent = String(Math.round(p));
      }
      const counter = ctx.num('ROD.OVERLAP.COUNTER');
      const limit = ctx.num('ROD.INSERTION_LIMIT');
      ril.textContent = `Overlap ${Math.round(counter)} · insertion limit ${Math.round(limit)}`;
      ril.classList.toggle('warn', counter < limit && !ctx.value('RPS.TRIPPED'));
    },
  };
}

const RHO = [
  ['RODS', 'Rods'],
  ['BORON', 'Boron'],
  ['DOPPLER', 'Doppler'],
  ['MOD', 'Moderator'],
  ['XENON', 'Xenon'],
  ['SAMARIUM', 'Samarium'],
] as const;

function reactivityWidget(ctx: UiContext): Rendered {
  // Bars on a square-root scale so small terms remain visible next to boron (~ −15 000 pcm).
  const scale = (v: number) => Math.sign(v) * Math.min(1, Math.sqrt(Math.abs(v) / 16000));
  const rows = RHO.map(([k, label]) => {
    const bar = h('div', { className: 'rho-bar' });
    const val = h('span', { className: 'rho-val' });
    const row = h('div', { className: 'rho-row' }, h('span', { className: 'rho-label' }, label), h('div', { className: 'rho-track' }, h('div', { className: 'rho-zero' }), bar), val);
    return { k, bar, val, row };
  });
  const total = h('span', { className: 'w-val' });
  const el = h(
    'div',
    { className: 'w-rho' },
    ...rows.map((r) => r.row),
    h('div', { className: 'w-value big' }, h('span', { className: 'w-label' }, 'Total reactivity'), h('span', { className: 'w-readout' }, total, h('span', { className: 'w-unit' }, 'pcm'))),
  );
  return {
    el,
    update() {
      for (const r of rows) {
        const v = ctx.num(`RX.RHO.${r.k}`);
        const s = scale(v);
        r.bar.style.left = s < 0 ? `${50 + s * 50}%` : '50%';
        r.bar.style.width = `${Math.abs(s) * 50}%`;
        r.bar.classList.toggle('neg', v < 0);
        r.val.textContent = `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}`;
      }
      const t = ctx.num('RX.RHO.TOTAL');
      total.textContent = `${t >= 0 ? '+' : '−'}${Math.abs(t).toFixed(1)}`;
    },
  };
}

export const PERMISSIVES = [
  ['RPS.P6', 'P-6', 'Source range trip blocked (IR > 1e-10 A)'],
  ['RPS.P10', 'P-10', 'At-power trips armed (> 10 %)'],
  ['RPS.LOW_SP_BLOCKED', 'Low SP', 'IR / PR 25 % trips blocked'],
  ['RPS.P8', 'P-8', 'Single-loop low flow trip armed (> 35 %)'],
  ['RPS.P9', 'P-9', 'Turbine trip → reactor trip (> 50 %)'],
  ['RPS.P11', 'P-11', 'SI may be blocked (< 13.8 MPa)'],
] as const;

function permissivesWidget(ctx: UiContext): Rendered {
  const items = PERMISSIVES.map(([tag, name, desc]) => {
    const el = h('div', { className: 'perm' }, h('span', { className: 'perm-name' }, name), h('span', { className: 'perm-desc' }, desc));
    return { tag, el };
  });
  return {
    el: h('div', { className: 'w-perms' }, ...items.map((i) => i.el)),
    update() {
      for (const i of items) i.el.classList.toggle('on', Boolean(ctx.value(i.tag)));
    },
  };
}

function tripsWidget(ctx: UiContext): Rendered {
  const status = h('div', { className: 'trip-status' });
  const first = h('div', { className: 'trip-detail' });
  const active = h('div', { className: 'trip-detail' });
  return {
    el: h('div', { className: 'w-trips' }, status, first, active),
    update() {
      const tripped = Boolean(ctx.value('RPS.TRIPPED'));
      status.textContent = tripped ? 'REACTOR TRIPPED' : 'Reactor trip breakers closed';
      status.classList.toggle('tripped', tripped);
      first.textContent = tripped ? `First out: ${String(ctx.value('RPS.TRIP_CAUSE'))}` : '';
      const a = String(ctx.value('RPS.ACTIVE') ?? '—');
      active.textContent = a === '—' ? 'No trip signals present' : `Trip signals present: ${a}`;
      active.classList.toggle('warn', a !== '—');
    },
  };
}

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
