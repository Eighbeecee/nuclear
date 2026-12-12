/**
 * Desks in a grid session (C4). The system model carries the units with
 * prefixed tags and controls; a desk view, applied in the window's client,
 * shows one unit as its own plant (the plant's own screens and widgets work
 * unchanged), or the whole system to the dispatcher.
 *
 * A view rewrites what the window sends (adding the unit's prefix) and what
 * it receives (removing it, and keeping only that unit's messages and the
 * grid's messages about it).
 */
import type { ClientView } from '../../engine/client';
import type { Series } from '../../engine/history';
import type { Frame, ModelMeta, ToSim } from '../../engine/protocol';
import type { SimEvent, TagValues } from '../../engine/types';
import { UNIT_LABEL as LABEL, type GridUnitId } from '../../sim/grid/types';
import type { UnitMeta } from './sim/system';

export type Desk = 'grid' | GridUnitId;

export const DESKS: { id: Desk; label: string }[] = [
  { id: 'grid', label: 'Dispatcher' },
  { id: 'u1', label: 'Unit 1 (PWR)' },
  { id: 'u2', label: 'Unit 2 (RBMK)' },
  { id: 'u3', label: 'Unit 3 (fusion)' },
];

export function isDesk(v: string | null | undefined): v is Desk {
  return DESKS.some((d) => d.id === v);
}

/** The dispatcher sees everything, with each unit's messages labelled. */
function dispatcherView(): ClientView {
  return {
    meta: (m) => m,
    frame: (f) => (f.events.length ? { ...f, events: f.events.map((e) => (e.kind === 'message' && e.source && e.source in LABEL ? { ...e, text: `${LABEL[e.source as GridUnitId]}: ${e.text}` } : e)) } : f),
    out: (msg) => msg,
    history: (s) => s,
  };
}

/** Grid messages a unit's crew hears: those about it, and the ones that matter to everyone. */
const forUnit = (e: SimEvent, desk: GridUnitId) =>
  e.kind !== 'message' || e.source === desk || (e.source === 'sys' && (e.text.includes(LABEL[desk]) || /COLLAPSE|island|black|energised|Tie-line/i.test(e.text)));

export function deskView(desk: Desk): ClientView {
  if (desk === 'grid') return dispatcherView();
  let unit: UnitMeta | undefined;
  const P = `${desk.toUpperCase()}.`;
  const C = `${desk}.`;
  const strip = <V>(rec: Record<string, V>): Record<string, V> => {
    const out: Record<string, V> = {};
    for (const [k, v] of Object.entries(rec)) if (k.startsWith(P)) out[k.slice(P.length)] = v;
    return out;
  };
  const add = (id: string) => (id === 'SIM.TIME' ? id : P + id);
  return {
    meta(m: ModelMeta): ModelMeta {
      unit = (m.extras as { units?: Record<string, UnitMeta> } | undefined)?.units?.[desk];
      // Not a grid session: the plant as it is.
      if (!unit) return m;
      return {
        modelId: unit.modelId,
        modelName: unit.modelName,
        dt: m.dt,
        tags: unit.tags,
        inputs: unit.inputs,
        historyChannels: ['SIM.TIME', ...m.historyChannels.filter((c) => c.startsWith(P)).map((c) => c.slice(P.length))],
        initialConditions: unit.initialConditions,
        extras: unit.extras,
      };
    },
    frame(f: Frame): Frame {
      if (!unit) return f;
      const tags: TagValues = strip(f.tags);
      tags['SIM.TIME'] = f.tags['SIM.TIME'] ?? f.simTime;
      // The dispatcher's order to this unit, and the grid it feeds.
      tags['ORDER.STATE'] = f.tags[`SYS.ORDER.${desk.toUpperCase()}`] ?? '';
      tags['GRID.FREQ'] = f.tags['SYS.FREQ'] ?? 0;
      tags['GRID.F0'] = f.tags['SYS.F0'] ?? 50;
      return { ...f, tags, inputs: strip(f.inputs), events: f.events.filter((e) => forUnit(e, desk)) };
    },
    out(msg: ToSim): ToSim | string {
      if (!unit) return msg;
      switch (msg.type) {
        case 'setInput':
          return { ...msg, id: P + msg.id };
        case 'command':
          if (msg.name === 'order.ack') return { type: 'command', name: 'sys.order.ack', args: { unit: desk } };
          return { ...msg, name: C + msg.name };
        case 'getHistory':
          return { ...msg, channels: msg.channels.map(add) };
        case 'reset':
        case 'load':
        case 'save':
          return 'In a grid session the whole system is restarted, saved and loaded from the dispatcher desk';
        default:
          return msg;
      }
    },
    history(s: Series): Series {
      if (!unit) return s;
      const values: Record<string, number[]> = {};
      for (const [k, v] of Object.entries(s.values)) values[k === 'SIM.TIME' ? k : k.startsWith(P) ? k.slice(P.length) : k] = v;
      return { ...s, values };
    },
  };
}
