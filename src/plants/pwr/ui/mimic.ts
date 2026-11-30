/**
 * Plant overview mimic: a schematic SVG of the whole unit with live values.
 * Pipes animate when flowing; pumps and valves show their state; clicking a
 * component opens its screen.
 */
import type { UiContext } from '../../../ui/context';
import { svg } from '../../../ui/dom';
import { formatValue } from '../../../ui/format';
import type { Rendered } from '../../../ui/modern/widgets';

type Updater = () => void;

export function createMimic(ctx: UiContext): Rendered {
  const ups: Updater[] = [];
  const root = svg('svg', { viewBox: '0 0 1000 470', class: 'mimic', role: 'img', 'aria-label': 'Plant overview diagram' });

  const g = (cls = '') => svg('g', cls ? { class: cls } : {});
  const layerPipes = g();
  const layerParts = g();
  const layerText = g();
  root.append(layerPipes, layerParts, layerText);

  /** A pipe polyline whose style follows `kind` and animates when `flowing()` is true. */
  const pipe = (points: [number, number][], kind: string, flowing: () => boolean, width = 6) => {
    const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
    const base = svg('path', { d, class: `pipe ${kind}`, 'stroke-width': width });
    const flow = svg('path', { d, class: `pipe-flow ${kind}`, 'stroke-width': Math.max(2, width - 3) });
    layerPipes.append(base, flow);
    ups.push(() => flow.classList.toggle('on', flowing()));
  };

  const text = (x: number, y: number, fn: () => string, cls = 'mv', anchor = 'middle') => {
    const t = svg('text', { x, y, class: cls, 'text-anchor': anchor });
    layerText.append(t);
    ups.push(() => (t.textContent = fn()));
    return t;
  };
  const label = (x: number, y: number, s: string, anchor = 'middle') => {
    layerText.append(svg('text', { x, y, class: 'ml', 'text-anchor': anchor }, s));
  };
  const val = (tag: string) => {
    const def = ctx.tags.get(tag);
    return `${formatValue(ctx.value(tag), def)}${def?.unit ? ` ${def.unit}` : ''}`;
  };
  const clickable = (el: SVGElement, screen: string, title: string) => {
    el.classList.add('clickable');
    el.append(svg('title', {}, title));
    el.addEventListener('click', () => ctx.show(screen));
  };

  // Liquid fill inside a rectangle (fraction from a callback).
  const tank = (x: number, y: number, w: number, hgt: number, rx: number, frac: () => number, cls: string) => {
    const grp = g(cls);
    const clipId = `clip-${cls}-${x}-${y}`;
    const clip = svg('clipPath', { id: clipId }, svg('rect', { x, y, width: w, height: hgt, rx }));
    const water = svg('rect', { x, y, width: w, height: 0, class: 'water', 'clip-path': `url(#${clipId})` });
    const shell = svg('rect', { x, y, width: w, height: hgt, rx, class: 'shell' });
    grp.append(clip, water, shell);
    layerParts.append(grp);
    ups.push(() => {
      const f = Math.min(1, Math.max(0, frac()));
      water.setAttribute('y', String(y + hgt * (1 - f)));
      water.setAttribute('height', String(hgt * f));
    });
    return grp;
  };

  const pump = (cx: number, cy: number, running: () => boolean, screen: string, title: string) => {
    const c = svg('circle', { cx, cy, r: 13, class: 'pump' });
    const tri = svg('path', { d: `M${cx - 6} ${cy - 7} L${cx + 8} ${cy} L${cx - 6} ${cy + 7} Z`, class: 'pump-tri' });
    const grp = g();
    grp.append(c, tri);
    layerParts.append(grp);
    clickable(grp, screen, title);
    ups.push(() => grp.classList.toggle('running', running()));
  };

  const valve = (cx: number, cy: number, open: () => boolean, vertical = false) => {
    const d = vertical
      ? `M${cx - 8} ${cy - 9} L${cx + 8} ${cy - 9} L${cx - 8} ${cy + 9} L${cx + 8} ${cy + 9} Z`
      : `M${cx - 9} ${cy - 8} L${cx - 9} ${cy + 8} L${cx + 9} ${cy - 8} L${cx + 9} ${cy + 8} Z`;
    const v = svg('path', { d, class: 'valve' });
    layerParts.append(v);
    ups.push(() => v.classList.toggle('open', open()));
  };

  const flows = (tag: string, min = 0.5) => () => ctx.num(tag) > min;

  // ---------------------------------------------------------------- Primary
  const loops = [
    { n: 1, yHot: 140, yCold: 205, sgY: 40 },
    { n: 2, yHot: 300, yCold: 365, sgY: 255 },
  ];
  for (const L of loops) {
    const loopFlow = () => ctx.num(`RCS.L${L.n}.FLOW`) > 2;
    pipe([[150, L.yHot], [330, L.yHot]], 'hot', loopFlow);
    pipe([[358, L.sgY + 175], [358, L.yCold], [150, L.yCold]], 'cold', loopFlow);
    pump(245, L.yCold, () => Boolean(ctx.value(`RCP.${L.n}.RUNNING`)), 'primary', `RCP ${L.n}`);
    text(245, L.yCold + 30, () => `RCP ${L.n} ${formatValue(ctx.value(`RCP.${L.n}.SPEED`), { precision: 0 })} %`, 'ms');
    text(240, L.yHot - 8, () => `${val(`RCS.L${L.n}.THOT`)}`, 'ms hot');
    text(300, L.yCold - 8, () => `${val(`RCS.L${L.n}.TCOLD`)}`, 'ms cold');
    // Steam generator (secondary level shown as fill).
    const sg = tank(330, L.sgY, 56, 175, 22, () => ctx.num(`SG.${L.n}.NR`) / 100, `sg sg${L.n}`);
    clickable(sg, 'secondary', `Steam generator ${L.n}`);
    label(322, L.sgY + 20, `SG ${L.n}`, 'end');
    text(395, L.sgY + 60, () => val(`SG.${L.n}.PRESS`), 'ms', 'start');
    text(395, L.sgY + 75, () => `NR ${val(`SG.${L.n}.NR`)}`, 'ms', 'start');
  }

  // Reactor vessel and core
  const vessel = g('vessel');
  const core = svg('rect', { x: 78, y: 200, width: 54, height: 130, rx: 4, class: 'core' });
  vessel.append(svg('rect', { x: 60, y: 100, width: 90, height: 290, rx: 40, class: 'shell' }), core);
  const rodLines = [86, 98, 110, 122].map((x) => {
    const l = svg('line', { x1: x, x2: x, y1: 110, y2: 200, class: 'rod' });
    vessel.append(l);
    return l;
  });
  layerParts.append(vessel);
  clickable(vessel, 'reactor', 'Reactor');
  ups.push(() => {
    const pr = Math.min(1.1, Math.max(0, ctx.num('NI.PR.PCT') / 100));
    core.style.fill = `rgb(${Math.round(60 + 195 * pr)}, ${Math.round(70 + 90 * pr)}, ${Math.round(90 - 60 * pr)})`;
    // Rods: show control bank D insertion (and full insertion when tripped).
    const d = ctx.num('ROD.CD.POS');
    const ins = 1 - d / 228;
    rodLines.forEach((l) => l.setAttribute('y2', String(200 + 130 * ins)));
  });
  label(105, 92, 'Reactor');
  text(105, 410, () => `${formatValue(ctx.value('NI.PR.PCT'), { precision: 1 })} % power`, 'mv');
  text(105, 428, () => (ctx.value('RPS.TRIPPED') ? 'TRIPPED' : `Rods ${String(ctx.value('ROD.MODE'))}`), 'ms status');
  text(105, 446, () => `${formatValue(ctx.value('RCS.BORON.PPM'), { precision: 0 })} ppm boron`, 'ms');

  // Pressurizer on loop 1 hot leg
  pipe([[220, 120], [220, L0(loops).yHot]], 'hot', () => Math.abs(ctx.num('PZR.SURGE.FLOW')) > 0.5, 4);
  const pzr = tank(200, 10, 40, 110, 18, () => ctx.num('PZR.LEVEL') / 100, 'pzr');
  clickable(pzr, 'primary', 'Pressurizer');
  text(192, 40, () => val('PZR.PRESS'), 'ms', 'end');
  text(192, 55, () => `Level ${val('PZR.LEVEL')}`, 'ms', 'end');
  label(192, 22, 'Pressurizer', 'end');

  // ---------------------------------------------------------------- Secondary
  const steamFlow1 = flows('SG.1.STEAM');
  const steamFlow2 = flows('SG.2.STEAM');
  pipe([[358, 40], [358, 25], [520, 25], [520, 160]], 'steam', steamFlow1);
  pipe([[358, 255], [358, 240], [440, 240], [520, 240], [520, 160]], 'steam', steamFlow2);
  valve(450, 25, () => ctx.num('MSIV.1.POS') > 50);
  valve(450, 240, () => ctx.num('MSIV.2.POS') > 50);
  label(450, 15, 'MSIV');
  text(530, 145, () => val('STEAM.HEADER.PRESS'), 'ms', 'start');

  // Turbine and generator
  pipe([[520, 160], [610, 160]], 'steam', flows('TURB.STEAM'));
  const turbine = svg('path', { d: 'M610 130 L720 100 L720 220 L610 190 Z', class: 'turbine' });
  layerParts.append(turbine);
  clickable(turbine, 'secondary', 'Turbine-generator');
  label(665, 92, 'Turbine');
  text(665, 165, () => `${formatValue(ctx.value('TURB.SPEED'), { precision: 0 })} rpm`, 'ms');
  layerPipes.append(svg('line', { x1: 720, y1: 160, x2: 765, y2: 160, class: 'shaft' }));
  const gen = svg('circle', { cx: 805, cy: 160, r: 40, class: 'generator' });
  layerParts.append(gen);
  clickable(gen, 'secondary', 'Generator');
  label(805, 110, 'Generator');
  text(805, 158, () => `${formatValue(ctx.value('GEN.MWE'), { precision: 0 })}`, 'mv big');
  text(805, 176, () => 'MWe', 'ms');
  const grid = svg('path', { d: 'M845 160 L900 160 L900 130 M890 130 L910 130 M886 124 L914 124', class: 'gridline' });
  layerPipes.append(grid);
  text(905, 185, () => (ctx.value('GEN.BREAKER') ? 'On line' : 'Off line'), 'ms', 'middle');
  ups.push(() => {
    turbine.classList.toggle('on', ctx.num('TURB.SPEED') > 10);
    gen.classList.toggle('on', Boolean(ctx.value('GEN.BREAKER')));
    grid.classList.toggle('on', Boolean(ctx.value('GEN.BREAKER')));
  });

  // Steam dumps to the condenser
  pipe([[520, 240], [520, 300], [600, 300]], 'steam', flows('DUMP.FLOW'));
  valve(555, 300, () => ctx.num('DUMP.FLOW') > 1);
  label(555, 287, 'Dumps');
  pipe([[665, 220], [665, 280]], 'steam', flows('TURB.STEAM'), 10);
  const cond = svg('rect', { x: 600, y: 280, width: 130, height: 60, rx: 6, class: 'condenser' });
  layerParts.append(cond);
  label(665, 315, 'Condenser');

  // Feedwater: condenser → main feed pumps → SGs; AFW from the CST
  const feedFlow = () => ctx.num('SG.1.FEED') + ctx.num('SG.2.FEED') > 1;
  pipe([[665, 340], [665, 400], [480, 400], [480, 175], [386, 175]], 'feed', feedFlow);
  pipe([[480, 390], [386, 390]], 'feed', feedFlow);
  pump(560, 400, () => Boolean(ctx.value('MFP.1.RUNNING')), 'secondary', 'Main feedwater pumps');
  label(560, 428, 'Main feed');
  text(560, 443, () => `${val('FW.TEMP')}`, 'ms');
  const afwFlow = () => ctx.num('SG.1.AFW') + ctx.num('SG.2.AFW') > 0.5;
  pipe([[492, 450], [492, 182], [386, 182]], 'afw', afwFlow, 3);
  pipe([[492, 397], [386, 397]], 'afw', afwFlow, 3);
  pump(492, 450, () => Boolean(ctx.value('AFW.RUNNING')), 'secondary', 'Auxiliary feedwater pumps');
  label(512, 455, 'AFW', 'start');

  // Safety injection indicator near the vessel
  const si = text(105, 30, () => (ctx.value('ESF.SI.ACTIVE') ? 'SAFETY INJECTION' : ''), 'mv alarm');
  void si;

  return {
    el: root as unknown as HTMLElement,
    update() {
      for (const u of ups) u();
    },
  };
}

const L0 = <T>(a: T[]) => a[0]!;
