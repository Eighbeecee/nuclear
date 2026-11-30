/**
 * Alarm panel: the annunciator tiles, and an alarm list (C1).
 *
 * Tiles keep the panel's fixed layout and show each window's state, its
 * priority (a coloured band), first-out ("1st") and whether it is a
 * consequence of another alarm, expected by the plant's mode, or shelved.
 * Clicking a tile shelves it (the supervisor, in a crew session).
 *
 * The list has three views: alarms present, grouped by cause with their
 * consequences folded underneath; the history of alarm events (with who
 * acknowledged, in a crew session); and the sequence of events around the
 * last trip. Priority and group filters apply to the first two.
 */
import type { UiContext } from '../context';
import { h } from '../dom';
import { formatSimTime } from '../format';

const STATE_CLASS = ['', 'alert', 'acked', 'ringback', 'expected', 'shelved'];
/** Flash periods (must match the CSS animation durations) for alert and ringback. */
export const FLASH_PERIOD_MS: Record<number, number> = { 1: 800, 3: 1600 };

interface AlarmMeta {
  id: string;
  label: string;
  group: string;
  priority: number;
}
interface FirstOutMeta {
  id: string;
  label: string;
  trigger: string;
}
interface AlarmEvent {
  seq: number;
  t: number;
  id: string;
  kind: 'in' | 'out' | 'ack' | 'shelve' | 'unshelve';
}

/** Sim time with tenths, for the alarm list. */
export function alarmTime(t: number): string {
  const tenths = Math.floor((t * 10) % 10);
  return `${formatSimTime(Math.floor(t)).replace('Day ', 'D')}.${tenths}`;
}

const KIND_TEXT: Record<AlarmEvent['kind'], string> = { in: 'In', out: 'Clear', ack: 'Acknowledged', shelve: 'Shelved', unshelve: 'Unshelved' };
const parse = <T,>(v: unknown, fallback: T): T => {
  try {
    return typeof v === 'string' && v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};

export interface Annunciator {
  el: HTMLElement;
  update(): void;
  /** Event-log messages from a frame, to tell who acknowledged (crew sessions). */
  noteEvents(texts: string[], simTime: number): void;
}

export function createAnnunciator(ctx: UiContext): Annunciator {
  const extras = (ctx.meta.extras ?? {}) as { alarms?: AlarmMeta[]; firstOutGroups?: FirstOutMeta[] };
  const tagWindows = ctx.meta.tags.filter((t) => t.id.startsWith('ALM.'));
  const meta = new Map<string, AlarmMeta>();
  for (const t of tagWindows) {
    const id = t.id.slice(4);
    const m = extras.alarms?.find((a) => a.id === id);
    meta.set(id, m ?? { id, label: t.label, group: t.group.replace('Annunciator: ', ''), priority: 2 });
  }
  const triggers = new Set((extras.firstOutGroups ?? []).map((g) => g.trigger));

  // ---------------------------------------------------------------- tiles
  const groups = new Map<string, AlarmMeta[]>();
  for (const m of meta.values()) {
    if (!groups.has(m.group)) groups.set(m.group, []);
    groups.get(m.group)!.push(m);
  }
  const tiles: { id: string; el: HTMLElement; key: string }[] = [];
  const tilesBody = h('div', { className: 'ann-body' });
  for (const [g, list] of groups) {
    const grid = h('div', { className: 'ann-grid' });
    for (const a of list) {
      const el = h('button', { type: 'button', className: 'ann-tile', title: a.label }, a.label);
      el.onclick = () => openMenu(a.id, el);
      tiles.push({ id: a.id, el, key: '' });
      grid.append(el);
    }
    tilesBody.append(h('div', { className: 'ann-group' }, h('div', { className: 'ann-group-title' }, g), grid));
  }

  // Shelving menu (a small popover on a tile).
  const menu = h('div', { className: 'ann-menu', hidden: true, role: 'dialog' });
  const closeMenu = () => (menu.hidden = true);
  function openMenu(id: string, at: HTMLElement): void {
    const m = meta.get(id)!;
    const state = ctx.num(`ALM.${id}`) | 0;
    const shelved = parse<Record<string, number>>(ctx.value('ALARM.SHELVED'), {});
    const act = (label: string, name: string, args: unknown) => {
      const b = h('button', { type: 'button', className: 'w-btn' }, label);
      const refusal = ctx.client.refusal({ type: 'command', name, args });
      if (refusal) {
        b.disabled = true;
        b.title = refusal;
      }
      b.onclick = () => {
        ctx.client.command(name, args);
        closeMenu();
      };
      return b;
    };
    const left = shelved[id];
    menu.replaceChildren(
      h('div', { className: 'ann-menu-title' }, m.label),
      h('div', { className: 'ann-menu-sub' }, `Priority ${m.priority} · ${m.group}${state === 4 ? ' · expected in this mode' : ''}${left !== undefined ? ` · shelved, ${Math.ceil(left / 60)} min left` : ''}`),
      left !== undefined
        ? act('Unshelve now', 'alarm.unshelve', { id })
        : h('div', { className: 'ann-menu-row' }, act('Shelve 30 min', 'alarm.shelve', { id, minutes: 30 }), act('Shelve 2 h', 'alarm.shelve', { id, minutes: 120 })),
      h('small', {}, 'A shelved window is silent until the time runs out, then alerts again if its condition is still present.'),
    );
    menu.hidden = false;
    const r = at.getBoundingClientRect();
    const host = el.getBoundingClientRect();
    menu.style.top = `${r.bottom - host.top + 4}px`;
    menu.style.left = `${Math.max(0, Math.min(r.left - host.left, host.width - 230))}px`;
  }
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !menu.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.ann-tile')) closeMenu();
  });

  // ---------------------------------------------------------------- list
  const history: AlarmEvent[] = [];
  let lastSeq = 0;
  const ackBy: { t: number; name: string }[] = [];
  const pBoxes = [1, 2, 3].map((p) => h('input', { type: 'checkbox', checked: true, title: `Priority ${p}` }));
  const groupSel = h('select', { className: 'hdr-select', ariaLabel: 'Alarm group' }, h('option', { value: '' }, 'All groups'), ...[...groups.keys()].map((g) => h('option', { value: g }, g)));
  const filters = h(
    'div',
    { className: 'ann-filters' },
    ...pBoxes.map((b, i) => h('label', { className: `ann-pf p${i + 1}` }, b, `P${i + 1}`)),
    groupSel,
  );
  const listTabs = (['present', 'history', 'trip'] as const).map((v) => {
    const b = h('button', { type: 'button', className: 'ann-subtab' }, v === 'present' ? 'Present' : v === 'history' ? 'History' : 'Trip sequence');
    b.onclick = () => {
      listView = v;
      lastRender = '';
      renderList();
    };
    return { v, b };
  });
  let listView: 'present' | 'history' | 'trip' = 'present';
  const listBody = h('div', { className: 'ann-list' });
  const stats = h('div', { className: 'ann-stats' });
  const listEl = h('div', { className: 'ann-listview', hidden: true }, h('div', { className: 'ann-subtabs' }, ...listTabs.map((t) => t.b)), filters, listBody, stats);
  for (const b of pBoxes) b.onchange = () => ((lastRender = ''), renderList());
  groupSel.onchange = () => ((lastRender = ''), renderList());

  const passes = (m: AlarmMeta | undefined) => !!m && pBoxes[m.priority - 1]!.checked && (!groupSel.value || m.group === groupSel.value);
  const who = (t: number) => ackBy.find((a) => Math.abs(a.t - t) < 0.6)?.name;
  const prio = (m: AlarmMeta) => h('span', { className: `ann-p p${m.priority}` }, `P${m.priority}`);

  function eventRow(e: AlarmEvent, first?: string): HTMLElement {
    const m = meta.get(e.id);
    const by = e.kind === 'ack' ? who(e.t) : undefined;
    return h(
      'div',
      { className: `ann-row ev-${e.kind}${first === e.id ? ' first' : ''}` },
      h('time', {}, alarmTime(e.t)),
      m ? prio(m) : '',
      h('span', { className: 'ann-row-label' }, m?.label ?? e.id),
      h('span', { className: 'ann-row-kind' }, `${KIND_TEXT[e.kind]}${by ? ` by ${by}` : ''}${first === e.id ? ' · 1st' : ''}`),
    );
  }

  let lastRender = '';
  function renderList(): void {
    if (listEl.hidden) return;
    for (const t of listTabs) t.b.classList.toggle('on', t.v === listView);
    filters.hidden = listView === 'trip';
    const firstOut = parse<Record<string, string>>(ctx.value('ALARM.FIRSTOUT'), {});
    const firstIds = new Set(Object.values(firstOut));
    const csq = parse<Record<string, string>>(ctx.value('ALARM.CSQ'), {});
    const shelved = parse<Record<string, number>>(ctx.value('ALARM.SHELVED'), {});
    const states = [...meta.keys()].map((id) => `${id}:${ctx.num(`ALM.${id}`) | 0}`).join(',');
    const key = `${listView}|${lastSeq}|${states}|${JSON.stringify(csq)}|${JSON.stringify(firstOut)}|${Object.keys(shelved).join()}|${ackBy.length}`;
    if (key === lastRender) return;
    lastRender = key;
    const rows: Node[] = [];
    if (listView === 'present') {
      const present = [...meta.values()].filter((m) => (ctx.num(`ALM.${m.id}`) | 0) !== 0);
      const shown = present.filter((m) => passes(m));
      const state = (m: AlarmMeta) => ctx.num(`ALM.${m.id}`) | 0;
      const live = shown.filter((m) => state(m) !== 4 && state(m) !== 5);
      // Causes (not consequences) first, most urgent first.
      const causes = live.filter((m) => !csq[m.id]).sort((a, b) => a.priority - b.priority);
      for (const c of causes) {
        const kids = live.filter((m) => csq[m.id] === c.id);
        const head = h(
          'div',
          { className: `ann-row st-${STATE_CLASS[state(c)]}${firstIds.has(c.id) ? ' first' : ''}` },
          prio(c),
          h('span', { className: 'ann-row-label' }, c.label),
          firstIds.has(c.id) ? h('span', { className: 'ann-badge' }, '1st') : '',
          h('span', { className: 'ann-row-kind' }, state(c) === 1 ? 'new' : state(c) === 3 ? 'cleared' : ''),
        );
        rows.push(head);
        if (kids.length)
          rows.push(
            h(
              'details',
              { className: 'ann-csq' },
              h('summary', {}, `+ ${kids.length} consequential`),
              ...kids.map((k) => h('div', { className: `ann-row sub st-${STATE_CLASS[state(k)]}` }, prio(k), h('span', { className: 'ann-row-label' }, k.label))),
            ),
          );
      }
      // Consequences whose cause is filtered out still show, on their own.
      for (const k of live.filter((m) => csq[m.id] && !causes.some((c) => c.id === csq[m.id]))) rows.push(h('div', { className: `ann-row st-${STATE_CLASS[state(k)]}` }, prio(k), h('span', { className: 'ann-row-label' }, k.label)));
      if (!causes.length && !rows.length) rows.push(h('p', { className: 'ann-empty' }, 'No alarms.'));
      const expected = shown.filter((m) => state(m) === 4);
      const shelf = shown.filter((m) => state(m) === 5);
      if (expected.length) rows.push(h('details', { className: 'ann-quiet' }, h('summary', {}, `Expected in this mode (${expected.length})`), ...expected.map((m) => h('div', { className: 'ann-row sub' }, prio(m), h('span', { className: 'ann-row-label' }, m.label)))));
      if (shelf.length)
        rows.push(
          h(
            'details',
            { className: 'ann-quiet', open: true },
            h('summary', {}, `Shelved (${shelf.length})`),
            ...shelf.map((m) => h('div', { className: 'ann-row sub' }, prio(m), h('span', { className: 'ann-row-label' }, m.label), h('span', { className: 'ann-row-kind' }, `${Math.ceil((shelved[m.id] ?? 0) / 60)} min left`))),
          ),
        );
    } else if (listView === 'history') {
      const list = history.filter((e) => passes(meta.get(e.id))).slice(-150).reverse();
      rows.push(...(list.length ? list.map((e) => eventRow(e)) : [h('p', { className: 'ann-empty' }, 'No alarm events yet.')]));
    } else {
      // The last trip: the arrival of a first-out trigger, and the half minute either side.
      const trip = [...history].reverse().find((e) => e.kind === 'in' && triggers.has(e.id));
      if (!trip) rows.push(h('p', { className: 'ann-empty' }, 'No trip since this window opened.'));
      else {
        const first = Object.values(firstOut)[0];
        rows.push(h('p', { className: 'ann-note' }, `${meta.get(trip.id)?.label ?? trip.id} at ${alarmTime(trip.t)}; first out: ${meta.get(first ?? '')?.label ?? '—'}`));
        rows.push(...history.filter((e) => e.t >= trip.t - 30 && e.t <= trip.t + 30).map((e) => eventRow(e, first)));
      }
    }
    listBody.replaceChildren(...rows);
    const rate = ctx.num('ALARM.RATE');
    stats.textContent = `Rate ${Number.isFinite(rate) ? rate.toFixed(1) : '—'} per 10 min (last hour) · largest flood ${ctx.num('ALARM.FLOOD.PEAK') | 0} in 10 s`;
  }

  // ---------------------------------------------------------------- head
  const count = h('span', { className: 'ann-count' });
  const flood = h('span', { className: 'ann-flood', hidden: true, title: 'More than ten alarms in ten seconds: work from the first-out and the causes in the list' }, 'FLOOD');
  const viewBtn = h('button', { type: 'button', className: 'w-btn ann-view', title: 'Switch between the tiles and the alarm list' }, 'List');
  viewBtn.onclick = () => {
    const toList = listEl.hidden;
    listEl.hidden = !toList;
    tilesBody.hidden = toList;
    viewBtn.textContent = toList ? 'Tiles' : 'List';
    lastRender = '';
    renderList();
  };
  const ack = h('button', { type: 'button', className: 'w-btn primary', title: 'Acknowledge alarms (A)' }, 'Acknowledge');
  ctx.bindHold(ack, 'ALARM.ACK');
  const el = h('aside', { className: 'annunciator', ariaLabel: 'Alarms' }, h('div', { className: 'ann-head' }, h('h2', {}, 'Alarms'), count, flood, viewBtn, ack), tilesBody, listEl, menu);

  return {
    el,
    noteEvents(texts, simTime) {
      for (const text of texts) {
        const m = /^(.+): Acknowledge alarms$/.exec(text);
        if (m) {
          ackBy.push({ t: simTime, name: m[1]! });
          if (ackBy.length > 200) ackBy.shift();
        }
      }
    },
    update() {
      // New alarm events.
      for (const e of parse<AlarmEvent[]>(ctx.value('ALARM.EVENTS'), [])) {
        if (e.seq <= lastSeq) continue;
        history.push(e);
        lastSeq = e.seq;
      }
      if (history.length > 600) history.splice(0, history.length - 600);
      // Tiles.
      const firstOut = new Set(Object.values(parse<Record<string, string>>(ctx.value('ALARM.FIRSTOUT'), {})));
      const csq = parse<Record<string, string>>(ctx.value('ALARM.CSQ'), {});
      for (const t of tiles) {
        const s = ctx.num(`ALM.${t.id}`) | 0;
        const m = meta.get(t.id)!;
        const first = firstOut.has(t.id);
        const key = `${s}|${first}|${csq[t.id] ?? ''}`;
        if (key === t.key) continue;
        t.key = key;
        t.el.className = `ann-tile p${m.priority} ${STATE_CLASS[s] ?? ''}${first ? ' first' : ''}${csq[t.id] ? ' csq' : ''}`;
        t.el.title = `${m.label} (priority ${m.priority})${first ? ' · first out' : ''}${csq[t.id] ? ` · consequence of ${meta.get(csq[t.id]!)?.label ?? csq[t.id]}` : ''}${s === 4 ? ' · expected in this mode' : ''}${s === 5 ? ' · shelved' : ''}`;
        // Phase-lock the flash to the wall clock so every window (and tab) on this computer flashes in step.
        const period = FLASH_PERIOD_MS[s];
        t.el.style.animationDelay = period ? `-${Date.now() % period}ms` : '';
      }
      const n = ctx.num('ALARM.UNACKED');
      const nCsq = Object.keys(csq).length;
      count.textContent = n > 0 ? `${n} new` : '';
      count.title = nCsq ? `${nCsq} of the alarms present are consequences of others (see the list)` : '';
      el.classList.toggle('has-new', n > 0);
      flood.hidden = !ctx.value('ALARM.FLOOD');
      renderList();
    },
  };
}
