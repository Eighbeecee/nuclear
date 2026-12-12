/**
 * Crew areas in a grid session (C4): the dispatcher, then each unit's own
 * areas. A unit's controls and commands carry its prefix in the combined
 * model; a person at a unit desk sends them that way.
 */
import type { AreaDef, SessionConfig } from '../../engine/session/policy';
import { SESSION_CONFIG as PWR } from '../pwr/sessionAreas';
import { SESSION_CONFIG as RBMK } from '../rbmk/sessionAreas';
import { SESSION_CONFIG as FUSION } from '../fusion/sessionAreas';
import type { GridUnitId } from '../../sim/grid/types';

const unitAreas = (cfg: SessionConfig, id: GridUnitId, label: string): AreaDef[] =>
  cfg.areas.map((a) => ({
    id: `${id}.${a.id}`,
    label: `${label}: ${a.label}`,
    groups: a.groups.map((g) => `${label} · ${g}`),
    commands: a.commands?.map((c) => `${id}.${c}`),
  }));

export const SESSION_CONFIG: SessionConfig = {
  areas: [
    {
      id: 'dispatcher',
      label: 'Dispatcher',
      groups: ['Dispatch'],
      commands: ['sys.gen.', 'sys.agc', 'sys.ufls', 'sys.tie.', 'sys.order', 'sys.shed', 'sys.restore', 'sys.auto'],
    },
    ...unitAreas(PWR, 'u1', 'Unit 1'),
    ...unitAreas(RBMK, 'u2', 'Unit 2'),
    ...unitAreas(FUSION, 'u3', 'Unit 3'),
  ],
  openInputs: [...PWR.openInputs.map((i) => `U1.${i}`), ...RBMK.openInputs.map((i) => `U2.${i}`), ...FUSION.openInputs.map((i) => `U3.${i}`)],
  // Each unit's crew acknowledges the dispatcher's orders; scenarios stay with the host.
  openCommands: ['sys.order.ack', ...(PWR.openCommands ?? []).map((c) => `u1.${c}`), ...(RBMK.openCommands ?? []).map((c) => `u2.${c}`), ...(FUSION.openCommands ?? []).map((c) => `u3.${c}`)],
};
