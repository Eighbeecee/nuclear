/**
 * Unit 3's own displays (C6): the vessel cross-section with the live plasma,
 * and the operating envelope. Drawn for the Glass theme, readable in the
 * plain modern one.
 */
import type { UiContext } from '../../../ui/context';
import { h, svg } from '../../../ui/dom';
import type { Widget } from '../../../ui/layout/types';
import type { Rendered } from '../../../ui/modern/widgets';
import { A, BETA_N_LIMIT, BETA_N_WARN, DELTA, DENSITY_GUARD, DIV_T_ALARM, DIV_T_DAMAGE, GYROTRONS, IP_RATED, KAPPA, NBI_UNITS, PFUS_RATED, Q95_LIMIT, Q95_WARN, TF_COILS, VDE_LIMIT } from '../sim/params';
import { greenwald } from '../sim/physics';

export function fusionWidget(w: Widget, ctx: UiContext): Rendered | undefined {
  switch (w.kind) {
    case 'plasmaSection':
      return plasmaSection(ctx);
    case 'envelope':
      return envelope(ctx);
    case 'unitStatus':
      return unitStatus(ctx);
    case 'magnetRing':
      return magnetRing(ctx);
    case 'heatingBank':
      return heatingBank(ctx);
    case 'powerFlow':
      return powerFlow(ctx);
    case 'tritiumLedger':
      return tritiumLedger(ctx);
    default:
      return undefined;
  }
}

export function fusionWidgetRefs(w: Widget): string[] | undefined {
  switch (w.kind) {
    case 'plasmaSection':
      return ['PLASMA.MODE', 'PLASMA.Z', 'FUS.P'];
    case 'envelope':
      return ['PLASMA.BETAN', 'PLASMA.Q95', 'PLASMA.NGFRAC', 'DISRUPT.INDEX'];
    case 'unitStatus':
      return ['MAG.STATE', 'PLASMA.MODE', 'FUS.P', 'SPI.ARMED', 'QP.ARMED'];
    case 'magnetRing':
      return ['MAG.B', 'MAG.T.MAX', 'MAG.MARGIN', ...Array.from({ length: TF_COILS }, (_, i) => `MAG.T.${i + 1}`)];
    case 'powerFlow':
      return ['FUS.P', 'BLK.Q', 'GEN.MWE', 'PLANT.HOUSE', 'PLANT.NET', 'DUMP.Q'];
    case 'tritiumLedger':
      return ['FUEL.T.STORE', 'FUEL.T.PROCESS', 'FUEL.T.BLANKET', 'FUEL.T.BURN', 'FUEL.T.BRED', 'FUEL.T.GAIN'];
    case 'heatingBank':
      return ['HEAT.ECRH.ACT', 'HEAT.NBI.ACT', ...Array.from({ length: GYROTRONS }, (_, i) => `GYRO.${i + 1}.ON`), ...Array.from({ length: NBI_UNITS }, (_, i) => `NBI.${i + 1}.ON`)];
    default:
      return undefined;
  }
}

// ---------------------------------------------------------------- unit status strip

type Level = 'off' | 'normal' | 'active' | 'warn' | 'alarm';

function unitStatus(ctx: UiContext): Rendered {
  const cells: { name: string; read(): [string, Level] }[] = [
    {
      name: 'Field',
      read: () => {
        const st = String(ctx.value('MAG.STATE') ?? '');
        return [`${ctx.num('MAG.B').toFixed(2)} T ${st === 'At field' ? '' : st.toLowerCase()}`.trim(), st === 'At field' ? 'normal' : st === 'Quench' || st === 'Fast discharge' ? 'alarm' : st === 'Off' ? 'off' : 'warn'];
      },
    },
    {
      name: 'Cryoplant',
      read: () => {
        const trains = (ctx.input('CRYO.A.RUN') ? 1 : 0) + (ctx.input('CRYO.B.RUN') ? 1 : 0);
        const margin = ctx.num('MAG.MARGIN');
        return [`${trains}/2 · ${margin.toFixed(1)} K margin`, margin < 3 ? 'alarm' : margin < 6 || trains < 2 ? 'warn' : 'normal'];
      },
    },
    {
      name: 'Plasma',
      read: () => {
        const on = Boolean(ctx.value('PLASMA.ON'));
        return on ? [`${String(ctx.value('PLASMA.MODE'))} ${ctx.num('PLASMA.IP').toFixed(1)} MA`, 'active'] : ['None', ctx.value('DISRUPT.RECENT') ? 'alarm' : 'off'];
      },
    },
    {
      name: 'Burn',
      read: () => {
        const p = ctx.num('FUS.P');
        return p > 10 ? [`${p.toFixed(0)} MW Q ${ctx.num('FUS.Q').toFixed(0)}`, 'active'] : ['No burn', 'off'];
      },
    },
    {
      name: 'Output',
      read: () => {
        const net = ctx.num('PLANT.NET');
        return [`${net.toFixed(0)} MWe net`, ctx.value('TG.TRIPPED') ? 'alarm' : ctx.value('TG.BREAKER') ? 'active' : 'off'];
      },
    },
    {
      name: 'Heating',
      read: () => {
        const tripped = ctx.num('HEAT.TRIPPED');
        const act = ctx.num('HEAT.ECRH.ACT') + ctx.num('HEAT.NBI.ACT');
        return [`${act.toFixed(0)} MW${tripped ? ` · ${tripped} tripped` : ''}`, tripped ? 'warn' : act > 0 ? 'normal' : 'off'];
      },
    },
    {
      name: 'Divertor',
      read: () => {
        const t = ctx.num('DIV.TPEAK');
        return [`${t.toFixed(0)} °C${ctx.value('DIV.DETACHED') ? ' · detached' : ''}`, t > DIV_T_DAMAGE ? 'alarm' : t > DIV_T_ALARM ? 'warn' : 'normal'];
      },
    },
    {
      name: 'Disruptivity',
      read: () => {
        const d = ctx.num('DISRUPT.INDEX');
        return [d.toFixed(2), d > 0.9 ? 'alarm' : d > 0.5 ? 'warn' : 'normal'];
      },
    },
    {
      name: 'Protection',
      read: () => {
        const spi = Boolean(ctx.input('SPI.ARMED'));
        const qp = Boolean(ctx.input('QP.ARMED'));
        const vs = Boolean(ctx.input('VS.AUTO'));
        const off = [!spi && 'mitigation', !qp && 'quench', !vs && 'vertical'].filter(Boolean);
        return off.length ? [`Off: ${off.join(', ')}`, 'alarm'] : ['Armed', 'normal'];
      },
    },
  ];
  const els = cells.map((c) => {
    const value = h('span', { className: 'fx-st-value' });
    const el = h('div', { className: 'fx-st-cell' }, h('span', { className: 'fx-st-name' }, c.name), value);
    return { c, el, value };
  });
  const el = h('div', { className: 'w-fx-status', role: 'status' }, ...els.map((x) => x.el));
  return {
    el,
    update() {
      for (const x of els) {
        const [text, level] = x.c.read();
        x.value.textContent = text;
        x.el.className = `fx-st-cell ${level}`;
      }
    },
  };
}

// ---------------------------------------------------------------- power flow

function powerFlow(ctx: UiContext): Rendered {
  const W = 820;
  const H = 300;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fx-flow', role: 'img', 'aria-label': 'Power flow' });
  const node = (x: number, y: number, w: number, h: number, title: string) => {
    const g = svg('g', {});
    const value = svg('text', { x: x + w / 2, y: y + h / 2 + 14, class: 'fx-flow-v', 'text-anchor': 'middle' }, '');
    g.append(svg('rect', { x, y, width: w, height: h, rx: 2, class: 'fx-flow-node' }), svg('text', { x: x + w / 2, y: y + h / 2 - 4, class: 'fx-flow-t', 'text-anchor': 'middle' }, title), value);
    root.append(g);
    return { x, y, w, h, value };
  };
  type N = ReturnType<typeof node>;
  const bands: { path: SVGPathElement; label: SVGTextElement }[] = [];
  // Band labels sit above the bands and the boxes.
  const labels: SVGTextElement[] = [];
  const band = (a: N, b: N, ay: number, by: number, cls = '') => {
    const x0 = a.x + a.w;
    const y0 = a.y + a.h * ay;
    const x1 = b.x;
    const y1 = b.y + b.h * by;
    const mx = (x0 + x1) / 2;
    const path = svg('path', { d: `M ${x0} ${y0} C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`, class: `fx-band ${cls}` });
    const label = svg('text', { x: mx, y: (y0 + y1) / 2 + 4, class: 'fx-band-l', 'text-anchor': 'middle' }, '');
    labels.push(label);
    root.insertBefore(path, root.firstChild);
    const b2 = { path, label };
    bands.push(b2);
    return b2;
  };
  const heat = node(10, 120, 100, 54, 'Heating');
  const plasma = node(160, 110, 110, 74, 'Plasma');
  const blanket = node(330, 40, 120, 60, 'Blanket');
  const wall = node(330, 196, 120, 60, 'Wall & divertor');
  const helium = node(510, 110, 100, 74, 'Helium loop');
  const turbine = node(670, 40, 140, 60, 'Turbine-generator');
  const reject = node(670, 196, 140, 60, 'Heat rejected');
  const bHeat = band(heat, plasma, 0.5, 0.5);
  const bNeut = band(plasma, blanket, 0.3, 0.5, 'neutron');
  const bAlpha = band(plasma, wall, 0.7, 0.5);
  const bBlk = band(blanket, helium, 0.5, 0.3);
  const bWall = band(wall, helium, 0.5, 0.7);
  const bTurb = band(helium, turbine, 0.3, 0.5);
  const bDump = band(helium, reject, 0.7, 0.4);
  // The turbine's losses and the house load: losses go to the heat rejected, the house load back to the heating (dashed).
  const loss = svg('path', { class: 'fx-band loss' });
  const house = svg('path', { class: 'fx-band house' });
  const houseL = svg('text', { x: 420, y: 290, class: 'fx-band-l', 'text-anchor': 'middle' }, '');
  const grid = svg('text', { x: 740, y: 22, class: 'fx-flow-grid', 'text-anchor': 'middle' }, '');
  root.insertBefore(loss, root.firstChild);
  root.insertBefore(house, root.firstChild);
  root.append(houseL, grid, ...labels, svg('text', { x: 10, y: 22, class: 'fx-band-l' }, 'Bands to scale · neutrons in violet · house load dashed'));
  const k = 0.03; // px per MW
  const w = (mw: number) => Math.max(1, Math.min(80, Math.abs(mw) * k));
  const el = h('div', { className: 'w-fx-flow' }, root);
  return {
    el,
    update() {
      const pf = ctx.num('FUS.P');
      const palpha = ctx.num('FUS.PALPHA');
      const paux = ctx.num('HEAT.PAUX');
      const pn = ctx.num('FUS.PNEUT');
      const blk = pn * 1.15 + ctx.num('BLK.DECAY');
      const wallQ = palpha + paux;
      const toHe = ctx.num('HE.Q');
      const gross = ctx.num('GEN.MWE');
      const eff = ctx.num('TG.EFF') / 100;
      const turbHeat = eff > 0.01 ? gross / eff : 0;
      const dump = ctx.num('DUMP.Q');
      const houseMw = ctx.num('PLANT.HOUSE');
      const net = ctx.num('PLANT.NET');
      const set = (b: { path: SVGPathElement; label: SVGTextElement }, mw: number, text = `${mw.toFixed(0)} MW`) => {
        b.path.style.strokeWidth = String(w(mw));
        b.path.style.opacity = mw > 0.5 ? '1' : '0.25';
        b.label.textContent = mw > 0.5 ? text : '';
      };
      set(bHeat, paux);
      set(bNeut, pn);
      set(bAlpha, wallQ);
      set(bBlk, blk);
      set(bWall, wallQ);
      set(bTurb, turbHeat);
      set(bDump, dump);
      heat.value.textContent = `${paux.toFixed(0)} MW`;
      plasma.value.textContent = `${pf.toFixed(0)} MW fusion`;
      blanket.value.textContent = `${blk.toFixed(0)} MW`;
      wall.value.textContent = `${wallQ.toFixed(0)} MW`;
      helium.value.textContent = `${toHe.toFixed(0)} MW`;
      turbine.value.textContent = `${gross.toFixed(0)} MWe gross`;
      reject.value.textContent = `${(dump + Math.max(0, turbHeat - gross)).toFixed(0)} MW`;
      // Cycle losses: turbine to heat rejected.
      loss.setAttribute('d', `M ${turbine.x + 30} ${turbine.y + turbine.h} L ${reject.x + 30} ${reject.y}`);
      loss.style.strokeWidth = String(w(Math.max(0, turbHeat - gross)));
      loss.style.opacity = turbHeat > 1 ? '1' : '0.2';
      // House load: from the turbine (or the grid) back to the heating and the machine.
      house.setAttribute('d', `M ${turbine.x + turbine.w - 20} ${turbine.y + turbine.h} C ${turbine.x + turbine.w - 20} ${H - 4}, ${heat.x + 50} ${H - 4}, ${heat.x + 50} ${heat.y + heat.h}`);
      house.style.strokeWidth = String(w(houseMw));
      houseL.textContent = `House load ${houseMw.toFixed(0)} MW (heating, cryoplant, circulators, tritium plant, other)`;
      grid.textContent = net >= 0 ? `To the grid ${net.toFixed(0)} MWe` : `From the grid ${(-net).toFixed(0)} MWe`;
      grid.setAttribute('class', `fx-flow-grid ${net >= 0 ? 'out' : 'in'}`);
    },
  };
}

// ---------------------------------------------------------------- tritium ledger

function tritiumLedger(ctx: UiContext): Rendered {
  const inv = (label: string, tag: string, max: number) => {
    const bar = h('i');
    const v = h('b');
    const el = h('div', { className: 'fx-inv' }, h('span', {}, label), h('span', { className: 'fx-inv-bar' }, bar), v);
    return { el, update: () => {
      const g = ctx.num(tag);
      v.textContent = `${g.toFixed(g < 100 ? 1 : 0)} g`;
      bar.style.width = `${Math.min(100, (100 * g) / max).toFixed(0)}%`;
    } };
  };
  const store = inv('Storage beds', 'FUEL.T.STORE', 2000);
  const proc = inv('Exhaust processing', 'FUEL.T.PROCESS', 200);
  const blk = inv('Blanket (not yet extracted)', 'FUEL.T.BLANKET', 200);
  const flows = h('div', { className: 'fx-flows' });
  const verdict = h('div', { className: 'fx-ledger-verdict' });
  const el = h('div', { className: 'w-fx-ledger' }, h('div', { className: 'fx-invs' }, store.el, proc.el, blk.el), flows, verdict);
  return {
    el,
    update() {
      for (const x of [store, proc, blk]) x.update();
      const row = (a: string, b: string) => h('div', { className: 'fx-flow-row' }, h('span', {}, a), h('b', {}, b));
      flows.replaceChildren(
        row('Fuelled into the plasma', `${ctx.num('FUEL.T.INJECT').toFixed(0)} g/h`),
        row('Burned', `${ctx.num('FUEL.T.BURN').toFixed(1)} g/h`),
        row('Returned from processing', ctx.input('TPLANT.RUN') ? 'running' : 'STOPPED'),
        row('Bred in the blanket', `${ctx.num('FUEL.T.BRED').toFixed(1)} g/h (ratio ${ctx.num('FUEL.TBR').toFixed(3)})`),
      );
      const gain = ctx.num('FUEL.T.GAIN');
      const burning = ctx.num('FUEL.T.BURN') > 0.01;
      verdict.className = `fx-ledger-verdict ${ctx.value('FUEL.T.SHORT') ? 'alarm' : gain < 0 ? 'warn' : ''}`;
      verdict.textContent = ctx.value('FUEL.T.SHORT')
        ? 'Store empty: fuelling with deuterium only'
        : !burning
          ? 'No burn'
          : gain >= 0
            ? `Gaining ${gain.toFixed(1)} g a day · the store alone would last ${ctx.num('FUEL.T.DAYS').toFixed(0)} days`
            : `Losing ${(-gain).toFixed(1)} g a day · the store lasts about ${ctx.num('FUEL.T.DAYS').toFixed(0)} days`;
    },
  };
}

// ---------------------------------------------------------------- magnet ring

function magnetRing(ctx: UiContext): Rendered {
  const W = 280;
  const cx = W / 2;
  const cy = 140;
  const root = svg('svg', { viewBox: `0 0 ${W} 280`, class: 'fx-ring', role: 'img', 'aria-label': 'Toroidal field coils' });
  root.append(svg('circle', { cx, cy, r: 104, class: 'fx-ring-track' }));
  const coils = Array.from({ length: TF_COILS }, (_, i) => {
    const a = (2 * Math.PI * i) / TF_COILS - Math.PI / 2;
    const x = cx + 104 * Math.cos(a);
    const y = cy + 104 * Math.sin(a);
    const g = svg('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((a * 180) / Math.PI + 90).toFixed(1)})` });
    const body = svg('rect', { x: -9, y: -16, width: 18, height: 32, rx: 3, class: 'fx-coil' });
    g.append(body);
    const lx = cx + 132 * Math.cos(a);
    const ly = cy + 132 * Math.sin(a);
    const label = svg('text', { x: lx.toFixed(1), y: (ly + 4).toFixed(1), class: 'fx-coil-n', 'text-anchor': 'middle' }, String(i + 1));
    root.append(g, label);
    return body;
  });
  const bText = svg('text', { x: cx, y: cy - 6, class: 'fx-ring-b', 'text-anchor': 'middle' }, '');
  const sub = svg('text', { x: cx, y: cy + 14, class: 'fx-ring-sub', 'text-anchor': 'middle' }, '');
  const sub2 = svg('text', { x: cx, y: cy + 30, class: 'fx-ring-sub', 'text-anchor': 'middle' }, '');
  root.append(bText, sub, sub2);
  const legend = h(
    'div',
    { className: 'fx-ring-legend' },
    ...([['normal', 'margin > 6 K'], ['warn', '3–6 K'], ['alarm', '< 3 K'], ['quench', 'quench']] as const).map(([c, t]) => h('span', { className: `fx-key ${c}` }, h('i'), t)),
  );
  const el = h('div', { className: 'w-fx-ring' }, root, legend);
  return {
    el,
    update() {
      const tcs = ctx.num('MAG.TCS');
      const quench = Boolean(ctx.value('MAG.QUENCH'));
      const hottest = ctx.num('MAG.T.HOTTEST');
      coils.forEach((c, i) => {
        const margin = tcs - ctx.num(`MAG.T.${i + 1}`);
        const cls = quench && i + 1 === hottest ? 'quench' : margin < 3 ? 'alarm' : margin < 6 ? 'warn' : 'normal';
        c.setAttribute('class', `fx-coil ${cls}`);
      });
      bText.textContent = `${ctx.num('MAG.B').toFixed(2)} T`;
      sub.textContent = `${ctx.num('MAG.ENERGY').toFixed(1)} GJ · ${String(ctx.value('MAG.STATE') ?? '')}`;
      sub2.textContent = `hottest #${hottest} ${ctx.num('MAG.T.MAX').toFixed(1)} K / ${tcs.toFixed(1)} K`;
    },
  };
}

// ---------------------------------------------------------------- heating bank

function heatingBank(ctx: UiContext): Rendered {
  const tile = (id: string, name: string, rating: number) => {
    const p = h('span', { className: 'fx-unit-p' });
    const st = h('span', { className: 'fx-unit-st' });
    const bar = h('i');
    const el = h('button', { type: 'button', className: 'fx-unit', title: `${name}: click to switch on or off` }, h('span', { className: 'fx-unit-name' }, name), p, h('span', { className: 'fx-unit-bar' }, bar), st);
    el.onclick = () => ctx.set(`${id}.ON`, !ctx.input(`${id}.ON`));
    return {
      el,
      update() {
        const state = String(ctx.value(`${id}.STATE`) ?? 'OFF');
        const power = ctx.num(`${id}.P`);
        p.textContent = `${power.toFixed(1)} MW`;
        st.textContent = state;
        bar.style.width = `${Math.min(100, (100 * power) / rating).toFixed(0)}%`;
        el.className = `fx-unit ${state.toLowerCase()}`;
      },
    };
  };
  const gyros = Array.from({ length: GYROTRONS }, (_, i) => tile(`GYRO.${i + 1}`, `Gyrotron ${i + 1}`, 5));
  const beams = Array.from({ length: NBI_UNITS }, (_, i) => tile(`NBI.${i + 1}`, `Beam ${i + 1}`, 10));
  const total = h('div', { className: 'fx-bank-total' });
  const el = h(
    'div',
    { className: 'w-fx-bank' },
    h('div', { className: 'fx-bank-group' }, h('span', { className: 'fx-bank-label' }, 'Electron-cyclotron (170 GHz)'), h('div', { className: 'fx-bank-grid gyro' }, ...gyros.map((t) => t.el))),
    h('div', { className: 'fx-bank-group' }, h('span', { className: 'fx-bank-label' }, 'Neutral beams (1 MeV)'), h('div', { className: 'fx-bank-grid nbi' }, ...beams.map((t) => t.el))),
    total,
  );
  return {
    el,
    update() {
      for (const t of [...gyros, ...beams]) t.update();
      total.textContent = `Delivered ${ctx.num('HEAT.ECRH.ACT').toFixed(1)} + ${ctx.num('HEAT.NBI.ACT').toFixed(1)} MW · wall plug ${ctx.num('HEAT.WALLPLUG').toFixed(0)} MW`;
    },
  };
}

// ---------------------------------------------------------------- cross-section

/** A D-shaped boundary: elongation and triangularity, the lower half pinched toward an X-point. */
function dShape(cx: number, cy: number, a: number, kUp: number, kDown: number, dUp: number, dDown: number, steps = 72): string {
  let d = '';
  for (let k = 0; k <= steps; k++) {
    const th = (2 * Math.PI * k) / steps;
    const lower = Math.sin(th) < 0;
    const del = lower ? dDown : dUp;
    const kap = lower ? kDown : kUp;
    const x = cx + a * Math.cos(th + del * Math.sin(th));
    const y = cy - kap * a * Math.sin(th);
    d += `${k ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return `${d}Z`;
}

function plasmaSection(ctx: UiContext): Rendered {
  const W = 300;
  const H = 360;
  const cx = 160;
  const cy = 165;
  const a = 70; // px for the plasma's minor radius (1.33 m)
  const pxPerM = a / A;
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fx-section', role: 'img', 'aria-label': 'Plasma cross-section' });
  const defs = svg('defs', {});
  const glow = svg('filter', { id: 'fx-glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, svg('feGaussianBlur', { stdDeviation: 9 }));
  const grad = svg('radialGradient', { id: 'fx-core', cx: '55%', cy: '50%', r: '60%' });
  const stopIn = svg('stop', { offset: '0%' });
  const stopOut = svg('stop', { offset: '100%' });
  grad.append(stopIn, stopOut);
  defs.append(glow, grad);

  // The machine: field coil, central solenoid, poloidal-field coils, vessel and divertor.
  const machine = svg('g', { class: 'fx-machine' });
  machine.append(
    svg('path', { d: dShape(cx + 4, cy + 8, a * 1.75, 1.6, 1.6, 0.35, 0.35), class: 'fx-tf' }),
    svg('rect', { x: 18, y: cy - 120, width: 16, height: 240, rx: 3, class: 'fx-cs' }),
    ...[
      [cx - 40, cy - 158],
      [cx + 70, cy - 132],
      [cx + 128, cy - 40],
      [cx + 128, cy + 52],
      [cx + 70, cy + 150],
      [cx - 40, cy + 170],
    ].map(([x, y]) => svg('rect', { x: x! - 9, y: y! - 6, width: 18, height: 12, rx: 2, class: 'fx-pf' })),
    svg('path', { d: dShape(cx, cy + 8, a * 1.32, 1.62, 1.78, 0.42, 0.5), class: 'fx-vessel' }),
  );
  // X-point and the divertor legs.
  const xPt = [cx - a * DELTA * 0.6, cy + KAPPA * a * 1.08] as const;
  const strikeIn = [xPt[0] - 26, xPt[1] + 34] as const;
  const strikeOut = [xPt[0] + 30, xPt[1] + 36] as const;
  machine.append(
    svg('path', { d: `M ${strikeIn[0] - 14} ${strikeIn[1] - 16} L ${strikeIn[0] + 4} ${strikeIn[1] + 10}`, class: 'fx-target' }),
    svg('path', { d: `M ${strikeOut[0] + 14} ${strikeOut[1] - 16} L ${strikeOut[0] - 4} ${strikeOut[1] + 10}`, class: 'fx-target' }),
  );

  // The plasma: a glow, the boundary, nested surfaces, the separatrix legs and the strike points.
  const plasma = svg('g', { class: 'fx-plasma' });
  const halo = svg('path', { class: 'fx-halo', filter: 'url(#fx-glow)' });
  const body = svg('path', { class: 'fx-body', fill: 'url(#fx-core)' });
  const surfaces = [0.75, 0.5, 0.25].map(() => svg('path', { class: 'fx-surface' }));
  const legs = svg('path', { class: 'fx-legs' });
  const hitIn = svg('circle', { cx: strikeIn[0], cy: strikeIn[1], r: 4, class: 'fx-strike' });
  const hitOut = svg('circle', { cx: strikeOut[0], cy: strikeOut[1], r: 4, class: 'fx-strike' });
  plasma.append(halo, body, ...surfaces, legs, hitIn, hitOut);
  const empty = svg('text', { x: cx, y: cy + 4, class: 'fx-empty', 'text-anchor': 'middle' }, 'NO PLASMA');
  const zLabel = svg('text', { x: W - 8, y: 16, class: 'fx-small', 'text-anchor': 'end' }, '');
  root.append(defs, machine, plasma, empty, zLabel);

  const readout = h('div', { className: 'fx-readout' });
  const el = h('div', { className: 'w-fx-section' }, root, readout);
  let disruptions = -1;

  return {
    el,
    update() {
      const on = Boolean(ctx.value('PLASMA.ON'));
      const ip = ctx.num('PLASMA.IP');
      const T = ctx.num('PLASMA.T');
      const pf = ctx.num('FUS.P');
      const z = ctx.num('PLASMA.Z') / 100;
      const mode = String(ctx.value('PLASMA.MODE') ?? '');
      const count = ctx.num('DISRUPT.COUNT');
      // A fresh disruption flashes the section.
      if (disruptions >= 0 && count > disruptions) {
        el.classList.remove('flash');
        void el.offsetWidth;
        el.classList.add('flash');
      }
      disruptions = count;
      plasma.style.display = on ? '' : 'none';
      empty.style.display = on ? 'none' : '';
      if (on) {
        // The plasma grows with its current; it moves with its vertical position (drawn × 3 so a few cm show).
        const ar = a * Math.max(0.35, Math.min(1, ip / IP_RATED) ** 0.35);
        const dy = -z * pxPerM * 3;
        plasma.setAttribute('transform', `translate(0 ${dy.toFixed(1)})`);
        const bottom = cy + KAPPA * ar * 1.08;
        const kDown = mode === 'H-mode' || ip > 2 ? 1.95 : 1.75;
        const boundary = dShape(cx, cy, ar, KAPPA, kDown, DELTA, 0.55);
        body.setAttribute('d', boundary);
        halo.setAttribute('d', boundary);
        surfaces.forEach((p, i) => {
          const rho = [0.75, 0.5, 0.25][i]!;
          p.setAttribute('d', dShape(cx + ar * 0.12 * (1 - rho * rho), cy, ar * rho, KAPPA * (0.9 + 0.1 * rho), KAPPA * (0.9 + 0.1 * rho), DELTA * rho, DELTA * rho));
        });
        const x0 = cx - ar * DELTA * 0.6;
        legs.setAttribute('d', `M ${strikeIn[0]} ${strikeIn[1] - dy} L ${x0} ${bottom} L ${strikeOut[0]} ${strikeOut[1] - dy}`);
        // Colour: violet when cool, white-hot cyan when burning.
        const hot = Math.max(0, Math.min(1, T / 16));
        const hue = 280 - 95 * hot;
        stopIn.setAttribute('stop-color', `hsl(${hue.toFixed(0)} 100% ${(45 + 40 * hot).toFixed(0)}%)`);
        stopOut.setAttribute('stop-color', `hsl(${(hue + 20).toFixed(0)} 90% ${(20 + 20 * hot).toFixed(0)}%)`);
        halo.style.opacity = (0.25 + 0.75 * Math.min(1, pf / PFUS_RATED)).toFixed(2);
        halo.setAttribute('fill', `hsl(${hue.toFixed(0)} 100% 60%)`);
        const strike = Math.min(1, ctx.num('PLASMA.PLOSS') / 400);
        for (const c of [hitIn, hitOut]) {
          c.setAttribute('r', (3 + 5 * strike).toFixed(1));
          c.style.opacity = (0.3 + 0.7 * strike).toFixed(2);
        }
      }
      zLabel.textContent = on ? `Z ${(z * 100).toFixed(1)} cm (drawn ×3)` : '';
      zLabel.classList.toggle('bad', Math.abs(z) > VDE_LIMIT / 2);
      readout.replaceChildren(
        ...(on
          ? [
              h('span', { className: `fx-mode ${mode === 'H-mode' ? 'h' : 'l'}` }, mode.toUpperCase()),
              h('span', {}, `${ip.toFixed(2)} MA`),
              h('span', {}, `${T.toFixed(1)} keV`),
              h('span', { className: 'fx-pf' }, `${pf.toFixed(0)} MW`),
            ]
          : [h('span', { className: 'fx-mode' }, 'VESSEL EMPTY'), h('span', {}, `Solenoid ${ctx.num('CS.FLUX').toFixed(0)} Wb`)]),
      );
    },
  };
}

// ---------------------------------------------------------------- operating envelope

interface Plot {
  el: SVGSVGElement;
  x(v: number): number;
  y(v: number): number;
  trail: SVGPolylineElement;
  dot: SVGCircleElement;
}

function plot(title: string, xLabel: string, yLabel: string, xr: [number, number], yr: [number, number], xt: number[], yt: number[]): Plot {
  const W = 280;
  const H = 210;
  const pad = { l: 34, r: 10, t: 22, b: 30 };
  const x = (v: number) => pad.l + ((v - xr[0]) / (xr[1] - xr[0])) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - yr[0]) / (yr[1] - yr[0])) * (H - pad.t - pad.b);
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fx-env' });
  el.append(svg('text', { x: pad.l, y: 14, class: 'fx-env-title' }, title));
  for (const v of xt) el.append(svg('line', { x1: x(v), x2: x(v), y1: y(yr[0]), y2: y(yr[1]), class: 'fx-grid' }), svg('text', { x: x(v), y: H - pad.b + 13, class: 'fx-small', 'text-anchor': 'middle' }, String(v)));
  for (const v of yt) el.append(svg('line', { x1: x(xr[0]), x2: x(xr[1]), y1: y(v), y2: y(v), class: 'fx-grid' }), svg('text', { x: pad.l - 5, y: y(v) + 3, class: 'fx-small', 'text-anchor': 'end' }, String(v)));
  el.append(svg('text', { x: (pad.l + W - pad.r) / 2, y: H - 3, class: 'fx-small', 'text-anchor': 'middle' }, xLabel), svg('text', { x: 10, y: pad.t + 4, class: 'fx-small' }, yLabel));
  const trail = svg('polyline', { class: 'fx-trail', points: '' });
  const dot = svg('circle', { r: 5, class: 'fx-dot' });
  return { el, x, y, trail, dot };
}

function envelope(ctx: UiContext): Rendered {
  // βN against q95: the beta limit above, the kink limit to the left.
  const bq = plot('Stability: βN against q95', 'q95', 'βN', [2, 6], [0, 5.5], [2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5]);
  bq.el.append(
    svg('rect', { x: bq.x(2), y: bq.y(5.5), width: bq.x(Q95_LIMIT) - bq.x(2), height: bq.y(0) - bq.y(5.5), class: 'fx-zone bad' }),
    svg('rect', { x: bq.x(Q95_LIMIT), y: bq.y(5.5), width: bq.x(Q95_WARN) - bq.x(Q95_LIMIT), height: bq.y(0) - bq.y(5.5), class: 'fx-zone warn' }),
    svg('rect', { x: bq.x(2), y: bq.y(5.5), width: bq.x(6) - bq.x(2), height: bq.y(BETA_N_LIMIT) - bq.y(5.5), class: 'fx-zone bad' }),
    svg('rect', { x: bq.x(Q95_LIMIT), y: bq.y(BETA_N_LIMIT), width: bq.x(6) - bq.x(Q95_LIMIT), height: bq.y(BETA_N_WARN) - bq.y(BETA_N_LIMIT), class: 'fx-zone warn' }),
    svg('text', { x: bq.x(5.9), y: bq.y(BETA_N_LIMIT) - 4, class: 'fx-limit', 'text-anchor': 'end' }, 'beta limit'),
    svg('text', { x: bq.x(2.1), y: bq.y(0.4), class: 'fx-limit' }, 'kink'),
    bq.trail,
    bq.dot,
  );
  // Density against current: the Greenwald limit is a line through the origin.
  const nIp = plot('Density: n against plasma current', 'Ip (MA)', 'n', [0, 13], [0, 2.4], [0, 3, 6, 9, 12], [0, 0.5, 1, 1.5, 2]);
  const gw = (ip: number) => Math.min(2.4, greenwald(ip));
  const ipAt = (n: number) => n * Math.PI * A * A;
  nIp.el.append(
    svg('path', { d: `M ${nIp.x(0)} ${nIp.y(0)} L ${nIp.x(ipAt(2.4))} ${nIp.y(2.4)} L ${nIp.x(0)} ${nIp.y(2.4)} Z`, class: 'fx-zone bad' }),
    svg('path', { d: `M ${nIp.x(0)} ${nIp.y(0)} L ${nIp.x(13)} ${nIp.y(gw(13) * DENSITY_GUARD)}`, class: 'fx-guard' }),
    svg('line', { x1: nIp.x(0), y1: nIp.y(0), x2: nIp.x(ipAt(2.4)), y2: nIp.y(2.4), class: 'fx-gw' }),
    svg('text', { x: nIp.x(ipAt(2.2)) - 6, y: nIp.y(2.2), class: 'fx-limit', 'text-anchor': 'end' }, 'Greenwald'),
    svg('text', { x: nIp.x(12.8), y: nIp.y(gw(12.8) * DENSITY_GUARD) + 14, class: 'fx-small', 'text-anchor': 'end' }, 'control guard'),
    nIp.trail,
    nIp.dot,
  );
  const meter = h('div', { className: 'fx-disrupt' });
  const el = h('div', { className: 'w-fx-envelope' }, h('div', { className: 'fx-env-row' }, bq.el, nIp.el), meter);
  const trails: { a: [number, number][]; b: [number, number][] } = { a: [], b: [] };
  let lastT = -1;
  const NAMES: [string, string][] = [
    ['LIMIT.DENSITY', 'density'],
    ['LIMIT.BETA', 'beta'],
    ['LIMIT.Q', 'kink'],
    ['LIMIT.RAD', 'radiation'],
    ['LIMIT.VERT', 'vertical position'],
  ];
  return {
    el,
    update() {
      const on = Boolean(ctx.value('PLASMA.ON'));
      const q = Math.max(2, Math.min(6, ctx.num('PLASMA.Q95')));
      const b = Math.max(0, Math.min(5.5, ctx.num('PLASMA.BETAN')));
      const ip = Math.max(0, Math.min(13, ctx.num('PLASMA.IP')));
      const n = Math.max(0, Math.min(2.4, ctx.num('PLASMA.N')));
      // One trail point a plant second, the last two minutes.
      const t = ctx.frame().simTime;
      if (!on) {
        trails.a = [];
        trails.b = [];
      } else if (t - lastT >= 1 || t < lastT) {
        lastT = t;
        trails.a = [...trails.a, [bq.x(q), bq.y(b)] as [number, number]].slice(-120);
        trails.b = [...trails.b, [nIp.x(ip), nIp.y(n)] as [number, number]].slice(-120);
      }
      for (const [p, pts, px, py] of [
        [bq, trails.a, bq.x(q), bq.y(b)],
        [nIp, trails.b, nIp.x(ip), nIp.y(n)],
      ] as const) {
        p.trail.setAttribute('points', pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
        p.dot.style.display = on ? '' : 'none';
        p.dot.setAttribute('cx', px.toFixed(1));
        p.dot.setAttribute('cy', py.toFixed(1));
      }
      const d = ctx.num('DISRUPT.INDEX');
      const [nearTag, nearName] = NAMES.reduce((best, cur) => (ctx.num(cur[0]) > ctx.num(best[0]) ? cur : best));
      const level = d > 0.9 ? 'bad' : d > 0.5 ? 'warn' : 'ok';
      for (const p of [bq, nIp]) p.dot.setAttribute('class', `fx-dot ${level}`);
      meter.className = `fx-disrupt ${level}`;
      meter.replaceChildren(
        h('span', { className: 'fx-disrupt-label' }, 'Disruptivity'),
        h('span', { className: 'fx-disrupt-bar' }, h('i', { style: { width: `${(Math.min(1, d) * 100).toFixed(0)}%` } })),
        h('b', {}, d.toFixed(2)),
        h('span', { className: 'fx-disrupt-near' }, on ? (ctx.num(nearTag) > 0.01 ? `nearest limit: ${nearName}` : 'every limit clear') : 'no plasma'),
      );
    },
  };
}
