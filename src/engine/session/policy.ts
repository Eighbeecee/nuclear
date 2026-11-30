/**
 * Shared sessions: who may do what. The host enforces this on every message a
 * joiner sends; a joiner's window checks it too, so refused controls answer at
 * once instead of after a round trip.
 *
 * The host is the shift supervisor: time, restarts, saves, scenarios, faults,
 * grid sessions and tutorials. Operators hold control areas; an area's
 * controls are live only for whoever holds it, and every screen is visible
 * to everyone. Observers watch.
 */
import type { ToSim } from '../protocol';
import type { InputDef } from '../types';
import type { Access, SessionRules } from './wire';

export interface AreaDef {
  id: string;
  label: string;
  /** Input groups (InputDef.group) whose controls belong to this area. */
  groups: string[];
  /** Model commands (by name prefix) that belong to this area, e.g. rod selection. */
  commands?: string[];
}

/** A plant's session layout. */
export interface SessionConfig {
  areas: AreaDef[];
  /** Controls any operator may use whatever they hold (alarm acknowledge, the manual trip). */
  openInputs: string[];
  /** Commands (by name prefix) any operator may send, e.g. procedure placekeeping. */
  openCommands?: string[];
}

/** The area an input belongs to, if any. */
export function inputArea(cfg: SessionConfig, def: InputDef): AreaDef | undefined {
  return cfg.areas.find((a) => a.groups.includes(def.group));
}

/** The area a model command belongs to; undefined means it is the supervisor's. */
export function commandArea(cfg: SessionConfig, name: string): AreaDef | undefined {
  return cfg.areas.find((a) => a.commands?.some((p) => name.startsWith(p)));
}

/** Operators and the crew's supervisor operate controls; observers watch. */
export const operates = (access: Access): boolean => access.role === 'operator' || access.role === 'supervisor';

/** Commands the crew's supervisor may send besides an operator's (alarm shelving). */
const SUPERVISOR_COMMANDS = ['alarm.'];

/** May this person operate this input? */
export function mayOperate(cfg: SessionConfig, access: Access, rules: SessionRules, def: InputDef): boolean {
  if (!operates(access)) return false;
  if (rules.freeForAll || cfg.openInputs.includes(def.id)) return true;
  const area = inputArea(cfg, def);
  return area !== undefined && access.areas.includes(area.id);
}

/**
 * Check one message from a joiner. Returns null if it may go through, or the
 * reason it is refused.
 */
export function refusal(
  cfg: SessionConfig,
  access: Access,
  rules: SessionRules,
  inputs: ReadonlyMap<string, InputDef>,
  msg: ToSim,
): string | null {
  const host = rules.instructor ? 'the instructor' : 'the supervisor (the host)';
  switch (msg.type) {
    case 'getHistory':
    case 'bye':
      return null;
    case 'save':
      // A saved plant shows its faults and malfunctions.
      return rules.instructor ? 'Saving is for the instructor in this session' : null;
    case 'identify':
      return 'Names are set when you join';
    case 'setTimeScale':
    case 'setPaused':
    case 'step':
      return `Only ${host} controls time`;
    case 'snapshot':
    case 'backtrack':
      return `Only ${host} can take snapshots or go back`;
    case 'reset':
    case 'load':
      return `Only ${host} can restart or load the plant`;
    case 'setInput': {
      const def = inputs.get(msg.id);
      if (!def) return `Unknown control ${msg.id}`;
      // Letting go of a button is always allowed: it only ends this person's own hold.
      if (def.kind === 'button' && !msg.value) return null;
      if (mayOperate(cfg, access, rules, def)) return null;
      if (access.role === 'observer') return 'Observers cannot operate controls';
      const area = inputArea(cfg, def);
      return area ? `${def.label}: the ${area.label} area is not yours` : `${def.label}: only ${host} can use this`;
    }
    case 'command': {
      if (cfg.openCommands?.some((p) => msg.name.startsWith(p))) return operates(access) ? null : 'Observers cannot operate controls';
      if (access.role === 'supervisor' && SUPERVISOR_COMMANDS.some((p) => msg.name.startsWith(p))) return null;
      const area = commandArea(cfg, msg.name);
      if (!area) {
        if (msg.name.startsWith('instr.')) return 'That is for the instructor';
        return rules.instructor ? 'Scenarios, faults and the rest are for the instructor' : 'Scenarios, faults, grid sessions and tutorials are for the supervisor (the host)';
      }
      if (!operates(access)) return 'Observers cannot operate controls';
      if (rules.freeForAll || access.areas.includes(area.id)) return null;
      return `The ${area.label} area is not yours`;
    }
  }
}

/** Give `areas` to one person and take them from everyone else (an area has one holder). */
export function assignAreas(holders: Map<string, Access>, id: string, areas: string[]): void {
  for (const [other, acc] of holders) {
    if (other !== id) acc.areas = acc.areas.filter((a) => !areas.includes(a));
  }
  const mine = holders.get(id);
  if (mine) mine.areas = [...areas];
}
