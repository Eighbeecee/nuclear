/** Reactor school diagrams: simple SVG drawings for the reading cards. */
import type { DiagramId } from '../../../school/types';
import { svg } from '../../../ui/dom';

type El = SVGElement;
const t = (x: number, y: number, s: string, cls = '') => svg('text', { x, y, class: `dg-t ${cls}`, 'text-anchor': 'middle' }, s);
const circle = (cx: number, cy: number, r: number, cls: string) => svg('circle', { cx, cy, r, class: cls });
/** Each drawing has its own arrowhead, so a hidden copy elsewhere on the page never hides its arrows. */
let arrowId = 'dg-arrow-0';
let drawings = 0;
const arrow = (x1: number, y1: number, x2: number, y2: number, cls = 'dg-n') => svg('line', { x1, y1, x2, y2, class: cls, 'marker-end': `url(#${arrowId})` });

function frame(w: number, h: number, ...kids: El[]): SVGSVGElement {
  const root = svg('svg', { viewBox: `0 0 ${w} ${h}`, class: 'sc-dg' });
  const defs = svg('defs', {}, svg('marker', { id: arrowId, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, svg('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'dg-head' })));
  root.append(defs, ...kids);
  return root;
}

export function diagram(id: DiagramId): SVGSVGElement {
  arrowId = `dg-arrow-${++drawings}`;
  switch (id) {
    case 'fission':
      return frame(
        300,
        170,
        circle(30, 85, 6, 'dg-neutron'),
        arrow(38, 85, 92, 85),
        circle(120, 85, 26, 'dg-u'),
        t(120, 90, 'U-235'),
        arrow(146, 70, 196, 36, 'dg-frag'),
        arrow(146, 100, 196, 134, 'dg-frag'),
        circle(212, 30, 16, 'dg-frag-c'),
        circle(212, 140, 14, 'dg-frag-c'),
        t(260, 34, '→ heat'),
        arrow(150, 85, 250, 85),
        arrow(146, 78, 248, 58),
        arrow(146, 92, 248, 112),
        circle(262, 85, 6, 'dg-neutron'),
        circle(260, 54, 6, 'dg-neutron'),
        circle(260, 116, 6, 'dg-neutron'),
        t(225, 162, '2–3 new neutrons'),
      );
    case 'generations': {
      const kids: El[] = [];
      const rows = [
        { k: 'k < 1', n: [6, 5, 4, 3, 2], y: 30 },
        { k: 'k = 1', n: [4, 4, 4, 4, 4], y: 85 },
        { k: 'k > 1', n: [2, 3, 4, 6, 8], y: 140 },
      ];
      for (const r of rows) {
        kids.push(t(28, r.y + 4, r.k, 'dg-k'));
        r.n.forEach((count, g) => {
          for (let j = 0; j < count; j++) kids.push(circle(80 + g * 50 + (j % 4) * 8, r.y - 8 + Math.floor(j / 4) * 9 + (j % 2) * 3, 3, 'dg-neutron'));
        });
      }
      kids.push(t(180, 168, 'generation →'));
      return frame(320, 175, ...kids);
    }
    case 'multiplication': {
      const kids: El[] = [];
      const x = (k: number) => 30 + ((k - 0.8) / 0.2) * 250;
      const y = (m: number) => 150 - Math.min(m, 50) * 2.6;
      let d = '';
      for (let k = 0.8; k <= 0.985; k += 0.005) d += `${d ? 'L' : 'M'} ${x(k).toFixed(1)} ${y(1 / (1 - k)).toFixed(1)} `;
      kids.push(svg('line', { x1: 30, y1: 150, x2: 290, y2: 150, class: 'dg-axis' }), svg('line', { x1: 30, y1: 150, x2: 30, y2: 15, class: 'dg-axis' }));
      kids.push(svg('path', { d, class: 'dg-curve' }), svg('line', { x1: x(1), y1: 150, x2: x(1), y2: 15, class: 'dg-crit' }));
      kids.push(t(x(1), 12, 'k = 1'), t(160, 182, 'k, approaching 1 from below'), t(60, 30, 'count'), t(x(0.8), 163, '0.8'), t(x(0.9), 163, '0.9'), t(x(1), 163, '1.0'));
      return frame(300, 188, ...kids);
    }
    case 'moderation':
      return frame(
        320,
        150,
        circle(30, 75, 6, 'dg-neutron'),
        t(30, 100, 'fast'),
        arrow(38, 75, 80, 45),
        circle(92, 38, 10, 'dg-mod'),
        arrow(98, 48, 140, 95),
        circle(150, 105, 10, 'dg-mod'),
        arrow(160, 100, 205, 60),
        circle(217, 52, 10, 'dg-mod'),
        arrow(225, 60, 262, 85),
        circle(276, 90, 6, 'dg-neutron slow'),
        t(276, 115, 'slow'),
        t(160, 140, 'each collision with a light atom takes energy away'),
      );
    case 'lattices':
      return frame(
        330,
        170,
        t(80, 16, 'Unit 1: water between rods'),
        svg('rect', { x: 20, y: 26, width: 120, height: 120, class: 'dg-water' }),
        ...[0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].map((j) => circle(35 + i * 30, 41 + j * 30, 9, 'dg-fuel'))),
        t(250, 16, 'Unit 2: channel in graphite'),
        svg('rect', { x: 190, y: 26, width: 120, height: 120, class: 'dg-graphite' }),
        circle(250, 86, 32, 'dg-water'),
        ...Array.from({ length: 7 }, (_, k) => circle(250 + (k ? 18 * Math.cos((k * Math.PI) / 3) : 0), 86 + (k ? 18 * Math.sin((k * Math.PI) / 3) : 0), 6, 'dg-fuel')),
        t(80, 164, 'the water moderates'),
        t(250, 164, 'the graphite moderates'),
      );
    case 'delayed':
      return frame(
        320,
        150,
        circle(40, 75, 18, 'dg-u'),
        t(40, 80, 'fission'),
        arrow(58, 70, 140, 40),
        t(150, 30, 'prompt: at once (99.4 %)', 'dg-left'),
        arrow(58, 80, 110, 110),
        circle(122, 116, 9, 'dg-frag-c'),
        t(122, 140, 'precursor'),
        arrow(132, 116, 200, 116, 'dg-n dg-slow'),
        t(166, 108, 'seconds…'),
        circle(210, 116, 5, 'dg-neutron'),
        t(268, 120, 'delayed (β)'),
      );
    case 'rodworth': {
      const kids: El[] = [];
      const x = (f: number) => 40 + f * 240;
      const y = (w: number) => 150 - w * 125;
      kids.push(svg('line', { x1: 40, y1: 150, x2: 290, y2: 150, class: 'dg-axis' }), svg('line', { x1: 40, y1: 150, x2: 40, y2: 15, class: 'dg-axis' }));
      let d = '';
      let dd = '';
      for (let k = 0; k <= 40; k++) {
        const f = k / 40;
        d += `${k ? 'L' : 'M'} ${x(f).toFixed(1)} ${y(f - Math.sin(2 * Math.PI * f) / (2 * Math.PI)).toFixed(1)} `;
        dd += `${k ? 'L' : 'M'} ${x(f).toFixed(1)} ${y((1 - Math.cos(2 * Math.PI * f)) / 2.2).toFixed(1)} `;
      }
      kids.push(svg('path', { d, class: 'dg-curve' }), svg('path', { d: dd, class: 'dg-curve dg-diff' }));
      kids.push(t(165, 172, 'inserted (top → bottom)'), t(200, 40, 'integral worth'), t(110, 70, 'differential'));
      return frame(310, 178, ...kids);
    }
    case 'droop': {
      const kids: El[] = [];
      kids.push(svg('line', { x1: 40, y1: 150, x2: 290, y2: 150, class: 'dg-axis' }), svg('line', { x1: 40, y1: 150, x2: 40, y2: 15, class: 'dg-axis' }));
      kids.push(svg('line', { x1: 40, y1: 40, x2: 280, y2: 140, class: 'dg-curve' }));
      kids.push(svg('line', { x1: 40, y1: 40, x2: 280, y2: 40, class: 'dg-crit' }), t(250, 34, 'nominal frequency'));
      kids.push(svg('circle', { cx: 160, cy: 90, r: 4, class: 'dg-neutron' }), svg('line', { x1: 160, y1: 90, x2: 160, y2: 150, class: 'dg-n dg-slow' }), svg('line', { x1: 40, y1: 90, x2: 160, y2: 90, class: 'dg-n dg-slow' }));
      kids.push(t(165, 172, 'unit output →'), t(24, 95, 'f'), t(205, 82, 'lower f, more output'));
      return frame(310, 178, ...kids);
    }
    case 'xenon':
      return frame(
        320,
        130,
        t(40, 20, 'fission'),
        arrow(40, 28, 40, 52),
        circle(40, 70, 16, 'dg-u'),
        t(40, 74, 'I-135'),
        arrow(58, 70, 130, 70),
        t(94, 62, '6.6 h'),
        circle(150, 70, 18, 'dg-frag-c'),
        t(150, 74, 'Xe-135'),
        arrow(168, 60, 240, 30),
        t(270, 28, 'decay (9.2 h)'),
        arrow(168, 80, 240, 110),
        t(272, 118, 'burned at power'),
        arrow(80, 30, 136, 54, 'dg-n dg-slow'),
        t(104, 26, 'a little directly'),
      );
    case 'decay': {
      const kids: El[] = [];
      const x = (s: number) => 40 + (Math.log10(s) / 6) * 250;
      const y = (pct: number) => 150 - (pct / 6.5) * 130;
      kids.push(svg('line', { x1: 40, y1: 150, x2: 295, y2: 150, class: 'dg-axis' }), svg('line', { x1: 40, y1: 150, x2: 40, y2: 15, class: 'dg-axis' }));
      let d = '';
      for (let k = 0; k <= 60; k++) {
        const s = 10 ** (k / 10);
        d += `${k ? 'L' : 'M'} ${x(s).toFixed(1)} ${y(6.6 * s ** -0.2 * 0.9).toFixed(1)} `;
      }
      kids.push(svg('path', { d, class: 'dg-curve' }));
      for (const [s, label] of [[1, '1 s'], [60, '1 min'], [3600, '1 h'], [86400, '1 day']] as const) kids.push(t(x(s), 164, label));
      kids.push(t(70, 24, '% of full power'), t(180, 178, 'time after shutdown (log)'));
      return frame(310, 182, ...kids);
    }
    case 'period': {
      const kids: El[] = [];
      const x = (s: number) => 30 + s * 2.4;
      const y = (n: number) => 150 - Math.log10(n) * 55;
      kids.push(svg('line', { x1: 30, y1: 150, x2: 300, y2: 150, class: 'dg-axis' }), svg('line', { x1: 30, y1: 150, x2: 30, y2: 10, class: 'dg-axis' }));
      let d = '';
      for (let s = 0; s <= 110; s += 2) d += `${d ? 'L' : 'M'} ${x(s).toFixed(1)} ${y(1 * (s > 0 ? 1.08 : 1) * Math.exp(s / 50)).toFixed(1)} `;
      kids.push(svg('path', { d, class: 'dg-curve' }));
      kids.push(t(165, 168, 'time (s)'), t(70, 20, 'power (log)'), t(x(50), y(1.08 * Math.E) - 8, '×e every period'), svg('circle', { cx: x(50), cy: y(1.08 * Math.E), r: 3, class: 'dg-neutron' }));
      return frame(310, 175, ...kids);
    }
  }
}
