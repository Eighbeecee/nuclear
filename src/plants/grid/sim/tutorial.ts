/**
 * The grid control centre's tutorial: the dispatcher's job, step by step,
 * on the live system. It uses the shared tutorial engine (`sim/game/tutorial`)
 * and the shell's tutorial panel; the system model keeps the run.
 */
import type { TutorialDef } from '../../../sim/game/tutorial';
import type { TagValues } from '../../../engine/types';
import type { SystemState } from './system';

const n = (t: TagValues, id: string) => Number(t[id]);
const gen = (s: SystemState, id: string) => s.sys.gens.find((g) => g.id === id);
const devHz = (t: TagValues) => Math.abs(n(t, 'SYS.FREQ.DEV'));

export const GRID_TUTORIALS: TutorialDef<SystemState>[] = [
  {
    id: 'dispatcher-basics',
    title: 'The dispatcher’s job',
    summary: 'Frequency, the area control error, starting a gas turbine, orders to a unit, the tie-line schedule, and riding through a lost generator.',
    ic: 'power-100',
    minutes: '25–35',
    warnings: [
      { text: 'Frequency is more than 0.2 Hz off nominal: more generation if low, less if high.', check: (t) => devHz(t) > 0.2 },
      { text: 'Spinning reserve is below 600 MW: the area could not cover the loss of a unit. Start a gas turbine or lower a unit.', check: (t) => n(t, 'SYS.RESERVE') < 600 },
    ],
    steps: [
      {
        title: 'Generation must match load, every second',
        text: 'Electricity is not stored on the grid: at every moment the generators must produce exactly what the customers use. You are the dispatcher for this area: two nuclear units, coal, hydro, gas, wind and solar, and a tie-line to a neighbour.',
        why: 'The power stations are hundreds of kilometres apart, but they all turn in step. The grid is one big machine.',
        focus: ['SYS.LOAD', 'SYS.GEN'],
        screen: 'dispatch',
      },
      {
        title: 'Frequency is the gauge',
        text: 'Every generator turns in step with the grid frequency (50 Hz here). If generation is short, the machines give up some of their spinning energy and slow down: the frequency falls. If there is too much, it rises. Keep it within ±0.2 Hz.',
        why: 'The rotating machines are a small energy store. Frequency tells you, within a second, whether the balance is right. The 60 Hz Unit 1 simply turns at its own rated speed times the same per-unit frequency.',
        focus: ['SYS.FREQ'],
        screen: 'dispatch',
      },
      {
        title: 'The area control error',
        text: 'The area control error (ACE) adds two things: how far the tie-line flow is from its schedule, and the frequency deviation times a bias. A negative ACE means this area is short and is borrowing from the neighbour. Automatic generation control (AGC) works it back to zero on the generators ticked "AGC".',
        why: 'With a tie-line, a shortage here barely moves the frequency: the neighbour covers it. The ACE shows it anyway, so each area fixes its own imbalance.',
        focus: ['SYS.ACE', 'SYS.TIE', 'SYS.TIE.SCHED'],
        screen: 'dispatch',
      },
      {
        title: 'Start a gas turbine',
        text: 'Reserve is what you could add quickly if something failed. Start Gas turbine 4 from the generation table ("Start"). It takes ten minutes to come on line.',
        why: 'Gas turbines are fast and expensive: you keep them for peaks and emergencies.',
        check: (_t, s) => Boolean(gen(s, 'gas4')?.online || gen(s, 'gas4')?.starting !== undefined),
        focus: ['SYS.RESERVE'],
        screen: 'dispatch',
        hint: 'Find the "Gas turbine 4" row in the generation table and press Start.',
        hintAfter: 60,
      },
      {
        title: 'Wait for it at 20×',
        text: 'Speed the plant up to 20× and watch the generation table until Gas turbine 4 is on line. The reserve goes up by about 120 MW.',
        check: (_t, s) => Boolean(gen(s, 'gas4')?.online),
        speed: 20,
        focus: ['SYS.RESERVE'],
        screen: 'dispatch',
      },
      {
        title: 'Give Unit 2 an order',
        text: 'Order Unit 2 down to 850 MW within 10 minutes: type 850 in its row, 10 in the minutes, and press Order. The automatic crew acknowledges and follows it. With people at the unit desks, they would acknowledge and do it themselves.',
        why: 'Nuclear units are cheap to run but slow and careful to move. They take orders well ahead of time.',
        check: (_t, s) => s.sys.orders.some((o) => o.unit === 'u2' && o.target <= 900 && o.status !== 'replaced'),
        focus: ['SYS.U2.MWE'],
        screen: 'dispatch',
        hint: 'In the Unit 2 (RBMK) row: target 850, minutes 10, then Order.',
        hintAfter: 90,
      },
      {
        title: 'Watch the unit follow',
        text: 'Unit 2 lowers its reactor power and its turbines follow. As its output falls, AGC raises the hydro and gas to keep the ACE near zero. Wait until Unit 2 is below 900 MW.',
        check: (t) => n(t, 'SYS.U2.MWE') < 900,
        hold: 5,
        speed: 20,
        focus: ['SYS.U2.MWE', 'SYS.ACE'],
        screen: 'dispatch',
      },
      {
        title: 'Sell to the neighbour',
        text: 'Set the tie-line schedule to export 200 MW (Area controls, "Set schedule"). The ACE jumps to −200: AGC now raises generation until 200 MW flows out.',
        check: (_t, s) => s.sys.tie.scheduled >= 150,
        focus: ['SYS.TIE.SCHED', 'SYS.ACE'],
        screen: 'dispatch',
        hint: 'Type 200 in "Tie schedule (export +)" and press Set schedule.',
        hintAfter: 60,
      },
      {
        title: 'Let AGC deliver it',
        text: 'Wait until the tie-line carries its schedule (within 50 MW) and the ACE is back near zero.',
        check: (t) => Math.abs(n(t, 'SYS.TIE') - n(t, 'SYS.TIE.SCHED')) < 50 && Math.abs(n(t, 'SYS.ACE')) < 60,
        hold: 20,
        speed: 5,
        focus: ['SYS.TIE', 'SYS.ACE'],
        screen: 'dispatch',
      },
      {
        title: 'Lose a generator',
        text: 'Now take Coal B off line (Stop in its row) and watch the frequency meter. This is what a trip looks like from the control centre.',
        check: (_t, s) => gen(s, 'coal2')?.online === false,
        focus: ['SYS.FREQ'],
        screen: 'dispatch',
      },
      {
        title: 'Ride it through',
        text: 'Three things act in turn. The spinning machines slow (inertia); within seconds every governor opens a little (droop), and the neighbour helps through the tie; over minutes AGC restores the schedule. Wait until the ACE is within 100 MW again. If AGC runs out of room, raise Coal A or start more generation.',
        check: (t) => Math.abs(n(t, 'SYS.ACE')) < 100 && devHz(t) < 0.05,
        hold: 20,
        speed: 5,
        hint: 'AGC can only use the headroom of the generators ticked AGC. Raise Coal A towards 600 MW, or start any gas turbine still off line.',
        hintAfter: 600,
        focus: ['SYS.ACE', 'SYS.FREQ', 'SYS.RESERVE'],
        screen: 'dispatch',
      },
      {
        title: 'The one-line diagram',
        text: 'The One-line screen shows the area as a diagram: every generator, its breaker (filled when closed), the load and the tie-line. In the retro theme it is the wall board of a 1970s control centre.',
        screen: 'oneline',
      },
      {
        title: 'Plan ahead',
        text: 'The Forecast screen shows the next six hours of load, wind and solar. Starts take time: a gas turbine ten minutes, a nuclear unit hours. A dispatcher always works against the forecast.',
        screen: 'forecast',
      },
      {
        title: 'The unit desks',
        text: 'Plant ▾ → Desk moves this window to Unit 1 or Unit 2: that plant’s own control room, with your orders in its header. In a crew session each desk can have its own operators. Try the scenarios next: a morning ramp, a unit trip at the peak, a wind collapse, an island, a black start.',
        screen: 'scenarios',
      },
    ],
  },
];
