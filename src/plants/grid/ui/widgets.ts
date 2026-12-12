/**
 * The grid control centre's own widgets (C4): the frequency meter, the
 * generation table with setpoints and orders, the one-line diagram, the
 * forecast, the area controls, the orders list and the scenarios.
 *
 * Most read the SYS.STATE tag (the grid as JSON); every action is a `sys.*`
 * command.
 */
import { UNIT_LABEL, type GridUnitId } from '../../../sim/grid/types';
import type { UiContext } from '../../../ui/context';
import { h, svg } from '../../../ui/dom';
import type { Widget } from '../../../ui/layout/types';
import type { Rendered } from '../../../ui/modern/widgets';

interface GenInfo {
  id: string;
  label: string;
  kind: string;
  capacity: number;
  min: number;
  ramp: number;
  cost: number;
  startTime: number | null;
  blackStart?: boolean;
}
interface GenNow {
  id: string;
  online: boolean;
  starting?: number;
  setpoint: number;
  p: number;
  agc: number;
  onAgc: boolean;
}
interface UnitNow {
  id: GridUnitId;
  label: string;
  mwe: number;
  online: boolean;
  rated: number;
  cost: number;
  auto: boolean;
}
interface OrderNow {
  id: number;
  unit: GridUnitId;
  target: number;
  issuedAt: number;
  by: number;
  byClock: string;
  issuedClock: string;
  ackedAt?: number;
  metAt?: number;
  status: string;
}
interface ScenarioInfo {
  id: string;
  title: string;
  summary: string;
  goals: string[];
  minutes: number;
  f0: number;
  startHour: number;
}
export interface GridView {
  t: number;
  clock: string;
  f0: number;
  dead: boolean;
  gens: GenNow[];
  units: UnitNow[];
  tie: { connected: boolean; scheduled: number; flow: number; limit: number };
  agc: boolean;
  ufls: { armed: boolean; stages: number; manual: number; connected: number };
  orders: OrderNow[];
  log: { t: number; text: string; clock: string }[];
  scenario: { id: string; title: string; startedAt: number; duration: number; status: string; result?: { score: number; lines: { label: string; detail: string; points: number; max: number }[] } } | null;
  forecast: { h: number; load: number; wind: number; solar: number }[];
}

export function gridView(ctx: UiContext): GridView | undefined {
  try {
    const raw = String(ctx.value('SYS.STATE') || '');
    return raw ? (JSON.parse(raw) as GridView) : undefined;
  } catch {
    return undefined;
  }
}

function catalog(ctx: UiContext): { gens: GenInfo[]; scenarios: ScenarioInfo[] } {
  const g = (ctx.meta.extras as { grid?: { gens: GenInfo[]; scenarios: ScenarioInfo[] } } | undefined)?.grid;
  return { gens: g?.gens ?? [], scenarios: g?.scenarios ?? [] };
}

const mw = (v: number) => `${Math.round(v)}`;
const stop = (el: HTMLElement) => el.addEventListener('keydown', (e) => e.stopPropagation());
const num = (value: number, attrs: { min?: string; max?: string; step?: string; title?: string } = {}) => {
  const el = h('input', { type: 'number', className: 'g-num', value: String(Math.round(value)), ...attrs });
  stop(el);
  return el;
};

export function gridModernWidget(w: Widget, ctx: UiContext): Rendered | undefined {
  switch (w.kind) {
    case 'freqMeter':
      return freqMeter(ctx);
    case 'gridUnits':
      return unitsTable(ctx);
    case 'gridOneLine':
      return oneLine(ctx);
    case 'loadForecast':
      return forecast(ctx);
    case 'gridControls':
      return controls(ctx);
    case 'gridOrders':
      return ordersList(ctx);
    case 'gridScenarios':
      return scenarios(ctx);
    default:
      return undefined;
  }
}

export function gridWidgetRefs(w: Widget): string[] | undefined {
  switch (w.kind) {
    case 'freqMeter':
      return ['SYS.FREQ'];
    case 'gridUnits':
    case 'gridOneLine':
    case 'gridControls':
    case 'gridOrders':
    case 'gridScenarios':
    case 'loadForecast':
      return ['SYS.STATE'];
    default:
      return undefined;
  }
}

// ---------------------------------------------------------------- frequency meter

function freqMeter(ctx: UiContext): Rendered {
  // A 240° dial from −0.5 Hz to +0.5 Hz, with the ±0.2 Hz band in green.
  const W = 260;
  const cx = W / 2;
  const cy = 140;
  const r = 110;
  const a = (dev: number) => ((Math.max(-0.5, Math.min(0.5, dev)) / 0.5) * 120 - 90) * (Math.PI / 180);
  const pt = (dev: number, rr: number) => [cx + rr * Math.cos(a(dev)), cy + rr * Math.sin(a(dev))] as const;
  const arc = (d0: number, d1: number, rr: number, cls: string) => {
    const [x0, y0] = pt(d0, rr);
    const [x1, y1] = pt(d1, rr);
    return svg('path', { d: `M ${x0} ${y0} A ${rr} ${rr} 0 ${Math.abs(d1 - d0) > 0.5 ? 1 : 0} 1 ${x1} ${y1}`, class: cls });
  };
  const dial = svg('svg', { viewBox: `0 0 ${W} 190`, class: 'g-dial' });
  dial.append(arc(-0.5, -0.2, r, 'g-arc bad'), arc(-0.2, 0.2, r, 'g-arc ok'), arc(0.2, 0.5, r, 'g-arc bad'));
  for (let d = -0.5; d <= 0.5001; d += 0.1) {
    const [x0, y0] = pt(d, r - 10);
    const [x1, y1] = pt(d, r + 4);
    dial.append(svg('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'g-tick' }));
    const [tx, ty] = pt(d, r + 16);
    dial.append(svg('text', { x: tx, y: ty + 4, class: 'g-tick-label', 'text-anchor': 'middle' }, Math.abs(d) < 1e-6 ? '0' : d.toFixed(1)));
  }
  const needle = svg('line', { x1: cx, y1: cy, x2: cx, y2: cy - r + 14, class: 'g-needle' });
  dial.append(needle, svg('circle', { cx, cy, r: 6, class: 'g-hub' }));
  const big = h('div', { className: 'g-freq' });
  const sub = h('div', { className: 'g-freq-sub' });
  const el = h('div', { className: 'w-freq' }, dial, big, sub);
  return {
    el,
    update() {
      const f = ctx.num('SYS.FREQ');
      const dev = ctx.num('SYS.FREQ.DEV');
      const dead = Boolean(ctx.value('SYS.DEAD'));
      const [x, y] = pt(dead ? -0.5 : dev, r - 14);
      needle.setAttribute('x2', String(x));
      needle.setAttribute('y2', String(y));
      big.textContent = dead ? 'BLACK' : `${f.toFixed(3)} Hz`;
      big.className = `g-freq ${dead || Math.abs(dev) > 0.2 ? 'bad' : Math.abs(dev) > 0.1 ? 'warn' : 'ok'}`;
      sub.textContent = dead ? 'No generation on line' : `${dev >= 0 ? '+' : ''}${(dev * 1000).toFixed(0)} mHz · ${ctx.num('SYS.ROCOF').toFixed(3)} Hz/s · nominal ${ctx.num('SYS.F0')} Hz`;
    },
  };
}

// ---------------------------------------------------------------- generation table

function unitsTable(ctx: UiContext): Rendered {
  const cat = catalog(ctx);
  const body = h('tbody');
  const table = h(
    'table',
    { className: 'g-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Generator'), h('th', {}, 'Status'), h('th', {}, 'Output MW'), h('th', {}, 'Limits'), h('th', {}, '$/MWh'), h('th', {}, 'Setpoint / order'), h('th', {}, 'AGC'), h('th', {}, ''))),
    body,
  );
  const rows = new Map<string, { status: HTMLElement; out: HTMLElement; bar: HTMLElement; act: HTMLElement; sp?: HTMLInputElement; agc?: HTMLInputElement; extra?: HTMLElement }>();
  const send = (name: string, args?: unknown) => ctx.client.command(name, args);
  // The units first: orders, not setpoints.
  for (const u of [
    { id: 'u1', label: 'Unit 1 (PWR)', rated: 1000, cost: 12 },
    { id: 'u2', label: 'Unit 2 (RBMK)', rated: 971, cost: 14 },
    { id: 'u3', label: 'Unit 3 (fusion)', rated: 1058, cost: 6 },
  ]) {
    const status = h('td', {});
    const bar = h('span', { className: 'g-bar' });
    const out = h('td', { className: 'g-out' });
    const target = num(u.rated);
    const minutes = num(15, { min: '1', max: '240', title: 'Minutes to reach it' });
    const order = h('button', { type: 'button', className: 'w-btn' }, 'Order');
    order.onclick = () => send('sys.order', { unit: u.id, target: Number(target.value), minutes: Number(minutes.value) });
    const auto = h('input', { type: 'checkbox' });
    auto.onchange = () => send('sys.auto', { unit: u.id, on: auto.checked });
    const act = h('td', {}, h('label', { className: 'g-auto', title: 'An automatic crew follows the orders' }, auto, 'auto crew'));
    const extra = h('small', { className: 'g-order-state' });
    body.append(
      h(
        'tr',
        { className: 'g-unit' },
        h('td', {}, h('b', {}, u.label), h('small', {}, 'nuclear')),
        status,
        h('td', {}, out, bar),
        h('td', {}, `0–${u.rated}`),
        h('td', {}, String(u.cost)),
        h('td', { className: 'g-sp' }, target, ' MW in ', minutes, ' min ', order, extra),
        h('td', {}, '—'),
        act,
      ),
    );
    rows.set(u.id, { status, out, bar, act, extra, agc: auto });
  }
  for (const g of cat.gens) {
    const status = h('td', {});
    const bar = h('span', { className: 'g-bar' });
    const out = h('td', { className: 'g-out' });
    const act = h('td', { className: 'g-act' });
    const weather = g.kind === 'wind' || g.kind === 'solar';
    let sp: HTMLInputElement | undefined;
    let agc: HTMLInputElement | undefined;
    const spCell = h('td', { className: 'g-sp' });
    if (!weather) {
      sp = num(g.min, { min: String(g.min), max: String(g.capacity), step: '10' });
      const set = h('button', { type: 'button', className: 'w-btn' }, 'Set');
      const commit = () => send('sys.gen.set', { id: g.id, mw: Number(sp!.value) });
      set.onclick = commit;
      sp.addEventListener('keydown', (e) => e.key === 'Enter' && commit());
      spCell.append(sp, ' MW ', set);
      agc = h('input', { type: 'checkbox' });
      agc.onchange = () => send('sys.gen.agc', { id: g.id, on: agc!.checked });
    } else spCell.append(h('small', {}, 'follows the weather'));
    body.append(
      h(
        'tr',
        { className: `g-${g.kind}` },
        h('td', {}, h('b', {}, g.label), h('small', {}, `${g.kind}${g.blackStart ? ', black start' : ''}`)),
        status,
        h('td', {}, out, bar),
        h('td', {}, weather ? `0–${g.capacity}` : `${g.min}–${g.capacity}`, h('small', {}, weather ? '' : `${g.ramp} MW/min`)),
        h('td', {}, String(g.cost)),
        spCell,
        h('td', {}, agc ?? '—'),
        act,
      ),
    );
    rows.set(g.id, { status, out, bar, act, sp, agc });
  }
  let actKey = '';
  return {
    el: h('div', { className: 'g-table-wrap' }, table),
    update() {
      const v = gridView(ctx);
      if (!v) return;
      const keyParts: string[] = [];
      for (const u of v.units) {
        const r = rows.get(u.id)!;
        r.status.textContent = u.online ? 'On line' : 'Off line';
        r.status.className = u.online ? 'on' : 'off';
        r.out.textContent = mw(u.mwe);
        r.bar.style.width = `${Math.max(0, Math.min(100, (u.mwe / u.rated) * 100))}%`;
        if (r.agc && document.activeElement !== r.agc) r.agc.checked = u.auto;
        const o = [...v.orders].reverse().find((x) => x.unit === u.id && x.status !== 'replaced');
        r.extra!.textContent = o ? ` ${Math.round(o.target)} MW by ${o.byClock}: ${o.status === 'met' ? 'met' : o.status === 'late' ? 'late' : o.ackedAt !== undefined ? 'acknowledged' : 'not acknowledged'}` : '';
      }
      for (const g of v.gens) {
        const r = rows.get(g.id);
        const d = cat.gens.find((x) => x.id === g.id);
        if (!r || !d) continue;
        const weather = d.kind === 'wind' || d.kind === 'solar';
        const state = g.starting !== undefined ? `Starting (${Math.ceil(g.starting / 60)} min)` : g.online ? 'On line' : 'Off line';
        r.status.textContent = state;
        r.status.className = g.starting !== undefined ? 'starting' : g.online ? 'on' : 'off';
        r.out.textContent = mw(g.p);
        r.bar.style.width = `${Math.max(0, Math.min(100, (g.p / d.capacity) * 100))}%`;
        if (r.sp && document.activeElement !== r.sp && g.online) r.sp.value = String(Math.round(g.setpoint));
        if (r.agc && document.activeElement !== r.agc) r.agc.checked = g.onAgc;
        const canStart = weather ? !g.online : d.startTime !== null && !g.online && g.starting === undefined;
        const canStop = g.online || g.starting !== undefined;
        keyParts.push(`${g.id}:${canStart}:${canStop}`);
      }
      const k = keyParts.join('|');
      if (k === actKey) return;
      actKey = k;
      for (const g of v.gens) {
        const r = rows.get(g.id);
        const d = cat.gens.find((x) => x.id === g.id);
        if (!r || !d) continue;
        const weather = d.kind === 'wind' || d.kind === 'solar';
        r.act.replaceChildren();
        if (weather ? !g.online : d.startTime !== null && !g.online && g.starting === undefined) {
          const b = h('button', { type: 'button', className: 'w-btn primary' }, weather ? 'Connect' : 'Start');
          b.onclick = () => ctx.client.command('sys.gen.start', { id: g.id });
          r.act.append(b);
        }
        if (g.online || g.starting !== undefined) {
          const b = h('button', { type: 'button', className: 'w-btn' }, weather ? 'Disconnect' : 'Stop');
          b.onclick = () => confirm(`Take ${d.label} off line?`) && ctx.client.command('sys.gen.stop', { id: g.id });
          r.act.append(b);
        }
      }
    },
  };
}

// ---------------------------------------------------------------- one-line diagram

function oneLine(ctx: UiContext): Rendered {
  const cat = catalog(ctx);
  const W = 900;
  const H = 360;
  const busY = 170;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'g-oneline' });
  // Generators along the top, the units first; load and the tie below.
  const top = [
    { id: 'u1', label: 'Unit 1', kind: 'nuclear' },
    { id: 'u2', label: 'Unit 2', kind: 'nuclear' },
    { id: 'u3', label: 'Unit 3', kind: 'nuclear' },
    ...cat.gens.map((g) => ({ id: g.id, label: g.label.replace('Gas turbine', 'GT'), kind: g.kind })),
  ];
  const step = (W - 80) / top.length;
  const bus = svg('line', { x1: 30, y1: busY, x2: W - 30, y2: busY, class: 'g-bus' });
  root.append(bus);
  const items = new Map<string, { line: SVGElement; brk: SVGElement; mw: SVGElement; box: SVGElement }>();
  top.forEach((t, i) => {
    const x = 60 + i * step;
    const line = svg('line', { x1: x, y1: 70, x2: x, y2: busY, class: 'g-feeder' });
    const brk = svg('rect', { x: x - 7, y: 118, width: 14, height: 14, class: 'g-breaker' });
    const box = svg('circle', { cx: x, cy: 52, r: 20, class: `g-gen ${t.kind}` });
    const mwT = svg('text', { x, y: 100, class: 'g-mw', 'text-anchor': 'middle' }, '');
    root.append(line, brk, box, svg('text', { x, y: 57, class: 'g-gen-label', 'text-anchor': 'middle' }, t.kind === 'nuclear' ? 'N' : t.kind[0]!.toUpperCase()), svg('text', { x, y: 22, class: 'g-name', 'text-anchor': 'middle' }, t.label), mwT);
    items.set(t.id, { line, brk, mw: mwT, box });
  });
  // Load.
  const loadLine = svg('line', { x1: 250, y1: busY, x2: 250, y2: 280, class: 'g-feeder' });
  const loadArrow = svg('path', { d: 'M 230 280 L 270 280 L 250 310 Z', class: 'g-load' });
  const loadT = svg('text', { x: 250, y: 335, class: 'g-mw', 'text-anchor': 'middle' }, '');
  const shedT = svg('text', { x: 250, y: 352, class: 'g-name', 'text-anchor': 'middle' }, '');
  root.append(loadLine, loadArrow, svg('text', { x: 285, y: 300, class: 'g-name' }, 'Load'), loadT, shedT);
  // Tie-line to the neighbour.
  const tieLine = svg('line', { x1: 650, y1: busY, x2: 650, y2: 300, class: 'g-feeder' });
  const tieBrk = svg('rect', { x: 643, y: 220, width: 14, height: 14, class: 'g-breaker' });
  const tieT = svg('text', { x: 670, y: 260, class: 'g-mw' }, '');
  const tieArrow = svg('path', { d: '', class: 'g-arrow' });
  root.append(tieLine, tieBrk, tieT, tieArrow, svg('rect', { x: 600, y: 300, width: 100, height: 30, class: 'g-neighbour' }), svg('text', { x: 650, y: 320, class: 'g-name', 'text-anchor': 'middle' }, 'Neighbour'));
  const freqT = svg('text', { x: 40, y: busY + 26, class: 'g-mw g-busfreq' }, '');
  root.append(freqT);
  return {
    el: h('div', { className: 'w-oneline' }, root),
    update() {
      const v = gridView(ctx);
      if (!v) return;
      const live = !v.dead;
      bus.setAttribute('class', `g-bus ${live ? 'live' : 'dead'}`);
      const set = (id: string, on: boolean, p: number) => {
        const it = items.get(id);
        if (!it) return;
        it.line.setAttribute('class', `g-feeder ${on && live ? 'live' : 'dead'}`);
        it.brk.setAttribute('class', `g-breaker ${on ? 'closed' : 'open'}`);
        it.box.classList.toggle('on', on);
        it.mw.textContent = on ? `${Math.round(p)}` : '';
      };
      for (const u of v.units) set(u.id, u.online, u.mwe);
      for (const g of v.gens) set(g.id, g.online, g.p);
      loadLine.setAttribute('class', `g-feeder ${live && v.ufls.connected > 0 ? 'live' : 'dead'}`);
      loadT.textContent = `${Math.round(ctx.num('SYS.LOAD'))} MW`;
      const shed = ctx.num('SYS.SHED');
      shedT.textContent = shed > 0 ? `${shed} % of customers off` : '';
      tieLine.setAttribute('class', `g-feeder ${v.tie.connected ? 'live' : 'dead'}`);
      tieBrk.setAttribute('class', `g-breaker ${v.tie.connected ? 'closed' : 'open'}`);
      tieT.textContent = v.tie.connected ? `${v.tie.flow >= 0 ? 'export' : 'import'} ${Math.abs(Math.round(v.tie.flow))} MW (schedule ${Math.round(v.tie.scheduled)})` : 'open';
      tieArrow.setAttribute('d', v.tie.connected && Math.abs(v.tie.flow) > 5 ? (v.tie.flow > 0 ? 'M 635 270 L 650 290 L 665 270 Z' : 'M 635 205 L 650 185 L 665 205 Z') : '');
      freqT.textContent = live ? `${ctx.num('SYS.FREQ').toFixed(3)} Hz` : 'BLACK';
    },
  };
}

// ---------------------------------------------------------------- forecast

function forecast(ctx: UiContext): Rendered {
  const W = 600;
  const H = 240;
  const pad = { l: 46, r: 12, t: 12, b: 28 };
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'g-forecast' });
  const paths = { load: svg('path', { class: 'g-fc load' }), wind: svg('path', { class: 'g-fc wind' }), solar: svg('path', { class: 'g-fc solar' }), now: svg('circle', { r: 4, class: 'g-fc-now' }) };
  const axis = svg('g', { class: 'g-axis' });
  root.append(axis, paths.solar, paths.wind, paths.load, paths.now);
  const legend = h('div', { className: 'g-legend' }, h('span', { className: 'load' }, 'Load forecast'), h('span', { className: 'wind' }, 'Wind forecast'), h('span', { className: 'solar' }, 'Solar forecast'), h('span', { className: 'now' }, 'Load now'));
  let key = '';
  return {
    el: h('div', { className: 'w-forecast' }, root, legend),
    update() {
      const v = gridView(ctx);
      if (!v?.forecast.length) return;
      const k = `${Math.floor(v.t / 60)}`;
      const fc = v.forecast;
      const max = Math.max(...fc.map((p) => p.load), ctx.num('SYS.LOAD')) * 1.1;
      const x = (i: number) => pad.l + (i / (fc.length - 1)) * (W - pad.l - pad.r);
      const y = (mwv: number) => H - pad.b - (mwv / max) * (H - pad.t - pad.b);
      paths.now.setAttribute('cx', String(x(0)));
      paths.now.setAttribute('cy', String(y(ctx.num('SYS.LOAD'))));
      if (k === key) return;
      key = k;
      const line = (f: (p: (typeof fc)[number]) => number) => fc.map((p, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(f(p)).toFixed(1)}`).join(' ');
      paths.load.setAttribute('d', line((p) => p.load));
      paths.wind.setAttribute('d', line((p) => p.wind));
      paths.solar.setAttribute('d', line((p) => p.solar));
      axis.replaceChildren();
      for (let m = 0; m <= max; m += 1000) {
        axis.append(svg('line', { x1: pad.l, x2: W - pad.r, y1: y(m), y2: y(m) }), svg('text', { x: pad.l - 6, y: y(m) + 4, 'text-anchor': 'end' }, `${m}`));
      }
      for (let i = 0; i < fc.length; i += 4) {
        const hh = Math.floor(((fc[i]!.h % 24) + 24) % 24);
        const mm = Math.round((fc[i]!.h % 1) * 60) % 60;
        axis.append(svg('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`));
      }
    },
  };
}

// ---------------------------------------------------------------- area controls

function controls(ctx: UiContext): Rendered {
  const send = (name: string, args?: unknown) => ctx.client.command(name, args);
  const agc = h('input', { type: 'checkbox' });
  agc.onchange = () => send('sys.agc', { on: agc.checked });
  const ufls = h('input', { type: 'checkbox' });
  ufls.onchange = () => send('sys.ufls', { armed: ufls.checked });
  const sched = num(0, { step: '50', min: '-800', max: '800' });
  const setSched = h('button', { type: 'button', className: 'w-btn' }, 'Set schedule');
  setSched.onclick = () => send('sys.tie.schedule', { mw: Number(sched.value) });
  const close = h('button', { type: 'button', className: 'w-btn' }, 'Close the tie');
  close.onclick = () => send('sys.tie.close');
  const shed = h('button', { type: 'button', className: 'w-btn danger' }, 'Shed a block');
  shed.onclick = () => confirm('Disconnect 10 % of the load?') && send('sys.shed');
  const restore = h('button', { type: 'button', className: 'w-btn primary' }, 'Restore a block');
  restore.onclick = () => send('sys.restore');
  const loadState = h('p', { className: 'w-note' });
  const el = h(
    'div',
    { className: 'g-controls' },
    h('label', { className: 'crew-check' }, agc, 'Automatic generation control (on the generators ticked AGC)'),
    h('label', { className: 'crew-check' }, ufls, 'Under-frequency load shedding armed'),
    h('div', { className: 'g-row' }, h('span', {}, 'Tie schedule (export +) '), sched, ' MW ', setSched, close),
    h('div', { className: 'g-row' }, shed, restore),
    loadState,
  );
  return {
    el,
    update() {
      const v = gridView(ctx);
      if (!v) return;
      if (document.activeElement !== agc) agc.checked = v.agc;
      if (document.activeElement !== ufls) ufls.checked = v.ufls.armed;
      if (document.activeElement !== sched) sched.value = String(Math.round(v.tie.scheduled));
      close.hidden = v.tie.connected || v.dead;
      const parts = [];
      if (v.ufls.stages) parts.push(`${v.ufls.stages} block${v.ufls.stages > 1 ? 's' : ''} shed by under-frequency`);
      if (v.ufls.manual) parts.push(`${v.ufls.manual} shed by hand`);
      if (v.ufls.connected < 1) parts.push(`${Math.round(v.ufls.connected * 100)} % of customers' feeders in service`);
      loadState.textContent = parts.length ? `${parts.join('; ')}. Restore brings shed blocks back first, then feeders.` : 'All load in service.';
    },
  };
}

// ---------------------------------------------------------------- orders

function ordersList(ctx: UiContext): Rendered {
  const list = h('ol', { className: 'g-orders' });
  let key = '';
  return {
    el: list,
    update() {
      const v = gridView(ctx);
      if (!v) return;
      const k = JSON.stringify(v.orders.map((o) => [o.id, o.status, o.ackedAt, o.metAt]));
      if (k === key) return;
      key = k;
      list.replaceChildren(
        ...[...v.orders].reverse().map((o) =>
          h(
            'li',
            { className: `o-${o.status}` },
            h('time', {}, o.issuedClock),
            ` ${UNIT_LABEL[o.unit]}: ${Math.round(o.target)} MW by ${o.byClock} — `,
            h('b', {}, o.status === 'replaced' ? 'replaced' : o.status === 'met' ? 'met' : o.status === 'late' ? (o.metAt !== undefined ? 'met late' : 'late') : 'under way'),
            o.ackedAt === undefined && o.status !== 'replaced' ? h('small', {}, ' (not acknowledged)') : null,
          ),
        ),
      );
      if (!v.orders.length) list.append(h('li', { className: 'w-note' }, 'No orders yet. Give one from the generation table.'));
    },
  };
}

// ---------------------------------------------------------------- scenarios

function scenarios(ctx: UiContext): Rendered {
  const cat = catalog(ctx);
  const list = h('div', { className: 'g-scenarios' });
  const cards = new Map<string, HTMLElement>();
  for (const s of cat.scenarios) {
    const b = h('button', { type: 'button', className: 'w-btn primary' }, 'Start');
    b.onclick = () => confirm(`Start “${s.title}”? The units and the grid restart.`) && ctx.client.command('sys.scenario.start', { id: s.id });
    const hh = Math.floor(s.startHour);
    const mm = Math.round((s.startHour - hh) * 60);
    const card = h(
      'div',
      { className: 'g-scn' },
      h('div', { className: 'g-scn-head' }, h('b', {}, s.title), h('small', {}, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · ${s.f0} Hz · ${s.minutes} min`)),
      h('p', {}, s.summary),
      h('ul', {}, ...s.goals.map((g) => h('li', {}, g))),
      h('div', { className: 'g-scn-foot' }, b),
    );
    cards.set(s.id, card);
    list.append(card);
  }
  const status = h('div', { className: 'g-scn-status' });
  const stopBtn = h('button', { type: 'button', className: 'w-btn' }, 'End and score now');
  stopBtn.onclick = () => ctx.client.command('sys.scenario.stop');
  let key = '';
  return {
    el: h('div', { className: 'w-gscenarios' }, status, list),
    update() {
      const v = gridView(ctx);
      const run = v?.scenario;
      const k = JSON.stringify([run?.id, run?.status, run?.result?.score, run ? Math.floor((v!.t - run.startedAt) / 10) : 0]);
      if (k === key) return;
      key = k;
      for (const [id, c] of cards) c.classList.toggle('current', run?.id === id && run.status === 'running');
      status.replaceChildren();
      if (!run) {
        status.append(h('p', { className: 'g-scn-free' }, 'Free play: a normal day from noon. Start a scenario for a scored exercise.'));
        return;
      }
      if (run.status === 'running') {
        const left = Math.max(0, run.startedAt + run.duration - v!.t);
        const done = Math.min(1, (v!.t - run.startedAt) / run.duration);
        const bar = h('div', { className: 'g-progress' }, h('span', { style: { width: `${Math.round(done * 100)}%` } }));
        status.append(h('div', { className: 'g-result running' }, h('div', { className: 'g-result-head' }, h('b', {}, run.title), h('span', {}, `${Math.floor(left / 60)} min left`), stopBtn), bar));
        return;
      }
      const r = run.result;
      if (!r) return;
      status.append(
        h(
          'div',
          { className: 'g-result' },
          h('div', { className: 'g-result-head' }, h('b', {}, `${run.title}: result`), h('span', { className: 'g-score' }, `${r.score} %`)),
          h('table', { className: 'g-result-table' }, h('tbody', {}, ...r.lines.map((l) => h('tr', { className: l.points >= l.max ? 'ok' : l.points === 0 ? 'bad' : '' }, h('td', {}, h('b', {}, l.label), h('small', {}, l.detail)), h('td', { className: 'g-pts' }, `${l.points} / ${l.max}`))))),
        ),
      );
    },
  };
}
