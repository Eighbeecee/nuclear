/**
 * Unit 2's core: the original 1986 core or the upgraded one, side by side,
 * with a button to restart the plant with the other (`core.design`).
 */
import type { UiContext } from '../../../ui/context';
import { h } from '../../../ui/dom';
import type { Rendered } from '../../../ui/modern/widgets';

interface DesignInfo {
  id: string;
  label: string;
  voidCoeff: number;
  displacerGap: number;
  scramSpeed: number;
  ormLimit: number;
}

const ROWS: { label: string; get(d: DesignInfo): string }[] = [
  { label: 'Void effect (water to steam, no absorber)', get: (d) => `+${(d.voidCoeff * 100).toFixed(1)} % Δk (about ${(d.voidCoeff / 0.0048).toFixed(1)} β)` },
  { label: 'Water below the displacers', get: (d) => `${d.displacerGap} m${d.displacerGap > 1 ? ' (a positive scram at first)' : ''}` },
  { label: 'Scram speed', get: (d) => `${d.scramSpeed} m/s (AZ-5 in about ${Math.round(7 / d.scramSpeed)} s)` },
  { label: 'Least operating margin (ORM)', get: (d) => `${d.ormLimit} rods` },
];

export function coreDesignWidget(ctx: UiContext): Rendered {
  const designs = ((ctx.meta.extras as { designs?: DesignInfo[] } | undefined)?.designs ?? []).slice();
  const now = h('div', { className: 'w-control' }, h('span', { className: 'w-label' }, 'This plant has'), h('b', {}));
  const table = h(
    'table',
    { className: 'core-designs' },
    h('thead', {}, h('tr', {}, h('th', {}, ''), ...designs.map((d) => h('th', {}, d.label)))),
    h('tbody', {}, ...ROWS.map((r) => h('tr', {}, h('td', {}, r.label), ...designs.map((d) => h('td', {}, r.get(d)))))),
  );
  const buttons = designs.map((d) => {
    const b = h('button', { type: 'button', className: 'w-btn' }, `Restart with the ${d.label.toLowerCase()}`);
    b.onclick = () => {
      const ic = ctx.frame().initialCondition;
      if (confirm(`Rebuild Unit 2 with the ${d.label.toLowerCase()}? The plant restarts at its starting state (${ic}); restarts keep this core until you change it.`))
        ctx.client.command('core.design', { design: d.id, ic });
    };
    return { d, b };
  });
  const el = h(
    'div',
    { className: 'w-core-design' },
    now,
    table,
    h('div', { className: 'core-design-btns' }, ...buttons.map((x) => x.b)),
    h('p', { className: 'w-note' }, 'The 1986 core is the one of the accident: a large positive void effect, and absorber rods whose graphite displacers first push water out of the bottom of the core. The upgraded core, as rebuilt after 1986, has extra absorbers, longer displacers and faster rods.'),
  );
  return {
    el,
    update() {
      const label = String(ctx.value('CORE.DESIGN') ?? '');
      (now.lastElementChild as HTMLElement).textContent = label;
      for (const { d, b } of buttons) b.hidden = d.label === label;
    },
  };
}
