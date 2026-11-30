/**
 * Plant commands (from the rod panel):
 * - `rods.toggle` { i }: select or deselect rod i for individual drive (up to four).
 * - `rods.clear`: clear the selection.
 * - `rods.manual` { i, manual }: take a regulator rod out of automatic (or return it).
 * Returns true when handled.
 */
import { newProcState, procedureCommand } from '../../../sim/procedures/runtime';
import { PROCEDURES } from '../procedures';
import type { StepContext, TagValues } from '../../../engine/types';
import { readPlant } from './read';
import { alarmCommand } from '../../../control/annunciator';
import { ALARMS } from './alarms';
import { regulatorRods, toggleSelection } from './control';
import { RODS } from './lattice';
import type { Unit2State } from './state';

export function plantCommand(s: Unit2State, name: string, args: unknown, ctx: StepContext): boolean {
  const a = (args ?? {}) as { i?: number; manual?: boolean };
  const say = (text: string) => ctx.emit({ kind: 'message', text });
  const ctl = s.ctl;
  if (alarmCommand(s.ann, ALARMS, name, args, s.time, ctx.emit)) return true;
  if (
    procedureCommand((s.procs ??= newProcState()), PROCEDURES, name, args, s.time, ctx.emit, () => {
      const out: TagValues = {};
      readPlant(s, out);
      return out;
    })
  )
    return true;
  switch (name) {
    case 'rods.toggle': {
      const msg = toggleSelection(ctl, Number(a.i));
      if (msg) say(msg);
      return true;
    }
    case 'rods.clear':
      ctl.selected = [];
      return true;
    case 'rods.manual': {
      const i = Number(a.i);
      const r = RODS[i];
      if (!r || !regulatorRods(ctl.reg.mode).includes(i)) {
        say('Only regulator rods of the active regulator can be switched between automatic and manual');
        return true;
      }
      if (a.manual) {
        if (!ctl.manualRegs.includes(i)) ctl.manualRegs.push(i);
        say(`${r.kind} rod ${r.label} in manual`);
      } else {
        ctl.manualRegs = ctl.manualRegs.filter((x) => x !== i);
        ctl.selected = ctl.selected.filter((x) => x !== i);
        say(`${r.kind} rod ${r.label} back in automatic`);
      }
      return true;
    }
    default:
      return false;
  }
}
