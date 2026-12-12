/**
 * Unit 3's tutorials (C6 stage 4): the magnets, a first plasma, H-mode, the
 * burn and the generator, and a soft landing. Each step's check reads the
 * plant's tags once a second; steps without a check wait for Next.
 */
import type { TagValues } from '../../../engine/types';
import type { TutorialDef } from '../../../sim/game/tutorial';
import { newBalance } from './balance';
import type { FusionState } from './plasma';

const n = (t: TagValues, id: string) => Number(t[id]);
const disruptWarning = { text: 'The disruptivity is above 0.5: back off the nearest limit (the Plasma screen shows which).', check: (t: TagValues) => Boolean(t['PLASMA.ON']) && n(t, 'DISRUPT.INDEX') > 0.5 };
const divertorWarning = { text: 'The divertor is above 1000 °C: more neon seeding, or less power.', check: (t: TagValues) => n(t, 'DIV.TPEAK') > 1000 };

export const TUTORIALS: TutorialDef<FusionState>[] = [
  {
    id: 'fx-magnets',
    title: '1. The vessel and the magnets',
    summary: 'Learn the screens, then energise the 16 superconducting field coils from cold and watch the cryoplant hold them at 20 K.',
    ic: 'cold-shutdown',
    minutes: 'about 6 minutes',
    warnings: [],
    steps: [
      {
        title: 'Welcome to Unit 3',
        text: 'This is the Overview: the unit status strip across the top, the plasma cross-section (empty now), and the burn, current, limits and protection panels. Number keys switch screens: 1 Overview, 2 Plasma, 3 Magnets & cryo, 4 Heating & CD, 5 Fuel cycle, 6 Blanket & power, 7 Divertor & protection, 8 Trends.',
        why: 'The status strip is the one-line summary of the unit: grey is normal, blue is running, amber and red need attention.',
        focus: ['MAG.STATE'],
        screen: 'overview',
      },
      {
        title: 'The magnets are cold',
        text: 'Open Magnets & cryo. The coils sit at about 20 K with both refrigerator trains running, but carry no current: the field is off. The ring shows each coil coloured by its margin to a quench.',
        why: 'These are high-temperature superconductors: they stay superconducting below about 32 K at full field. The margin is how far each coil is from that.',
        focus: ['MAG.T.MAX', 'MAG.MARGIN', 'CRYO.A.RUN', 'CRYO.B.RUN'],
        screen: 'magnets',
      },
      {
        title: 'Energise the field coils',
        text: 'Switch "Energise the field coils" on. The field ramps at 0.02 T a second towards 6 T.',
        why: 'The field holds the plasma. Ramping slowly keeps the voltages across the coils low; at full field they store 40 GJ.',
        check: (t) => n(t, 'MAG.B') > 0.2,
        focus: ['TF.ON', 'MAG.B'],
        screen: 'magnets',
      },
      {
        title: 'Wait for full field',
        text: 'Run at 20× until the field reaches 6.00 T. Quench protection stays armed: if any coil leaves its superconducting state, the field is dumped into resistors in seconds.',
        why: 'A plasma can only form at full field: the breakdown checks it.',
        check: (t) => n(t, 'MAG.B') >= 5.99,
        focus: ['MAG.B', 'QP.ARMED'],
        screen: 'magnets',
        speed: 20,
      },
      {
        title: 'Ready for a plasma',
        text: 'The field is at 6 T and the coils have more than 10 K of margin. The next tutorial makes a plasma.',
        focus: ['MAG.MARGIN'],
        screen: 'magnets',
      },
    ],
  },
  {
    id: 'fx-plasma',
    title: '2. A first plasma',
    summary: 'Break the gas down with the gyrotrons, ramp the current to 6 MA, and watch the solenoid pay for it.',
    ic: 'hot-standby',
    minutes: 'about 5 minutes',
    warnings: [disruptWarning],
    steps: [
      {
        title: 'Gyrotrons on',
        text: 'Set the electron-cyclotron heating to 10 MW (Overview, Current and heating). Breakdown needs at least 5 MW delivered.',
        why: 'The gyrotrons heat the electrons of the thin gas until it ionises: without them, breakdown would need a much larger voltage.',
        check: (t) => n(t, 'HEAT.ECRH.ACT') >= 5,
        focus: ['ECRH.P'],
        screen: 'overview',
      },
      {
        title: 'Breakdown',
        text: 'Press Breakdown. A plasma forms at 0.5 MA.',
        why: 'The central solenoid drives the current by induction, like a transformer whose secondary is the plasma.',
        check: (t) => Boolean(t['PLASMA.ON']),
        focus: ['PLASMA.BREAKDOWN'],
        screen: 'overview',
      },
      {
        title: 'Ramp the current',
        text: 'Right away, set the current setpoint to 6 MA. Density control follows the current up, keeping clear of the density limit.',
        why: 'With the setpoint left at zero, the young plasma\'s current falls away and it fades out.',
        check: (t) => n(t, 'PLASMA.IP') > 5.9,
        focus: ['IP.SP', 'PLASMA.IP'],
        screen: 'overview',
      },
      {
        title: 'The flux budget',
        text: 'Look at the solenoid flux: the ramp-up used tens of webers. At low temperature the plasma\'s resistance is high, and the flux lasts minutes. Hotter plasmas, the bootstrap current and current drive make it last.',
        why: 'The solenoid can only store so much flux. This is the fusion plant\'s slow budget, as xenon is Unit 2\'s.',
        focus: ['CS.FLUX', 'CS.MINUTES', 'CD.FNI'],
        screen: 'heating',
      },
      {
        title: 'Hold the plasma',
        text: 'Hold the plasma at 6 MA in L-mode for half a minute.',
        check: (t) => Boolean(t['PLASMA.ON']) && n(t, 'PLASMA.IP') > 5.9,
        hold: 30,
        focus: ['PLASMA.MODE', 'PLASMA.IP'],
        screen: 'plasma',
      },
      {
        title: 'A plasma of your own',
        text: 'You have made a plasma and held it. The next tutorial heats it into H-mode.',
        focus: ['PLASMA.MODE'],
        screen: 'overview',
      },
    ],
  },
  {
    id: 'fx-hmode',
    title: '3. H-mode',
    summary: 'Raise the current to 11 MA, seed neon, heat the plasma through the L–H transition and raise the density.',
    ic: 'low-power',
    minutes: 'about 5 minutes',
    warnings: [disruptWarning, divertorWarning],
    steps: [
      {
        title: 'Full current',
        text: 'Set the current setpoint to 11 MA.',
        why: 'More current means a higher density limit and better confinement; q95 stays above 3.',
        check: (t) => n(t, 'PLASMA.IP') > 10.9,
        focus: ['IP.SP', 'PLASMA.IP'],
        screen: 'overview',
      },
      {
        title: 'Seed neon first',
        text: 'Set the neon seeding to 20 % (Divertor & protection) before the power goes up.',
        why: 'Neon radiates most of the edge power before it reaches the divertor. Without it, the tungsten targets overheat in seconds at high power.',
        check: (t) => n(t, 'PLASMA.FIMP') > 0.2,
        focus: ['SEED.RATE', 'PLASMA.FIMP'],
        screen: 'protection',
      },
      {
        title: 'Heat to H-mode',
        text: 'Raise the electron-cyclotron heating to 40 MW and the beams to 20 MW. When the power crossing the edge passes the L–H threshold, the plasma jumps to H-mode.',
        why: 'H-mode builds a transport barrier at the edge: confinement roughly doubles.',
        check: (t) => t['PLASMA.MODE'] === 'H-mode',
        focus: ['ECRH.P', 'NBI.P', 'PLASMA.LHMARGIN'],
        screen: 'heating',
      },
      {
        title: 'Raise the density',
        text: 'Set the density setpoint to 1.2. Watch the operating envelope: the point moves up towards the Greenwald line but stays under the control guard.',
        check: (t) => n(t, 'PLASMA.N') > 1.15,
        focus: ['DENS.SP', 'PLASMA.NGFRAC'],
        screen: 'plasma',
      },
      {
        title: 'ELMs',
        text: 'The RMP coils are on, so there are no ELMs. Switch them off for a moment on Divertor & protection and watch the ELM frequency and the surface spikes, then switch them back on.',
        why: 'ELMs are bursts of edge plasma onto the divertor. The coils suppress them at a small cost to confinement.',
        focus: ['ELM.RMP', 'ELM.FREQ', 'DIV.TPEAK'],
        screen: 'protection',
      },
    ],
  },
  {
    id: 'fx-burn',
    title: '4. Igniting the burn',
    summary: 'Put tritium in a hot H-mode plasma, hand it to burn control, run up and synchronise the turbine, and go to full power.',
    ic: 'power-50',
    minutes: 'about 12 minutes',
    setup: (s, inputs) => {
      // A deuterium H-mode plasma at 11 MA: no tritium, no burn, the turbine stopped.
      s.fT = 0;
      // Less neon and density than at power, so the plasma stays in H-mode on its 60 MW of heating alone.
      s.fImp = 0.0016;
      Object.assign(inputs, { 'FUEL.TFRAC': 0, 'DENS.MODE': 1, 'DENS.SP': 0.9, 'SEED.RATE': 10, 'BURN.SP': 1000, 'TG.RUN': false, 'GEN.SYNC': false });
      s.b = newBalance(false);
    },
    warnings: [disruptWarning, divertorWarning],
    steps: [
      {
        title: 'Tritium in',
        text: 'Set the tritium in the fuel to 50 % (Fuel cycle).',
        why: 'Deuterium–tritium burns about a hundred times more readily than deuterium alone at these temperatures; an even mix burns best.',
        check: (t) => n(t, 'PLASMA.FT') > 45,
        focus: ['FUEL.TFRAC', 'PLASMA.FT'],
        screen: 'fuel',
      },
      {
        title: 'Alpha heating',
        text: 'Fusion power is rising. A fifth of it, in the alpha particles, stays in the plasma and heats it: the gain Q climbs past 10.',
        check: (t) => n(t, 'FUS.P') > 500,
        focus: ['FUS.P', 'FUS.PALPHA', 'FUS.Q'],
        screen: 'overview',
      },
      {
        title: 'Burn control',
        text: 'Set fuelling control to Burn control with a setpoint of 1000 MW. It holds fusion power by the density.',
        why: 'A burning plasma\'s power rises with the square of its pressure: holding it by hand is hard. Burn control does it slowly, inside a guard below the density limit.',
        check: (t) => n(t, 'FUS.P') > 900 && n(t, 'FUS.P') < 1100,
        hold: 20,
        focus: ['DENS.MODE', 'BURN.SP'],
        screen: 'overview',
      },
      {
        title: 'Run up the turbine',
        text: 'On Blanket & power, switch the turbine to Run. It runs up to 3000 rpm in about a minute on the hot helium.',
        check: (t) => n(t, 'TG.RPM') > 2970,
        focus: ['TG.RUN', 'TG.RPM'],
        screen: 'plant',
      },
      {
        title: 'Synchronise',
        text: 'Switch "Synchronise the generator" on. The breaker closes and the output ramps up to what the heat allows.',
        check: (t) => Boolean(t['TG.BREAKER']),
        focus: ['GEN.SYNC', 'TG.BREAKER'],
        screen: 'plant',
      },
      {
        title: 'Full power',
        text: 'Set the neon seeding back to 20 % first, then raise the burn setpoint to 2000 MW. Watch the power flow: about 1060 MWe gross, 260 MWe for the plant itself, 800 MWe to the grid.',
        why: 'Twice the fusion power puts twice the power across the edge: without more neon radiating it away, the divertor overheats and protection ends the plasma.',
        check: (t) => n(t, 'FUS.P') > 1900 && n(t, 'PLANT.NET') > 600,
        hold: 30,
        focus: ['SEED.RATE', 'BURN.SP', 'PLANT.NET'],
        screen: 'plant',
        speed: 5,
      },
      {
        title: 'Burning on line',
        text: 'Unit 3 is burning at 2000 MW and exporting. Keep an eye on the status strip: the coils, the divertor, the blanket and the disruptivity all move with the burn.',
        focus: ['FUS.P', 'PLANT.NET'],
        screen: 'overview',
      },
    ],
  },
  {
    id: 'fx-landing',
    title: '5. A soft landing',
    summary: 'Bring a full-power burn down to standby without a disruption.',
    ic: 'power-100',
    minutes: 'about 6 minutes',
    warnings: [disruptWarning],
    steps: [
      {
        title: 'Lower the burn',
        text: 'Set the burn setpoint to 500 MW.',
        check: (t) => n(t, 'FUS.P') < 600,
        focus: ['BURN.SP'],
        screen: 'overview',
      },
      {
        title: 'Tritium out',
        text: 'First set fuelling control to Density control with a setpoint of 1.0, and the neon seeding to 5 %. Then set the tritium in the fuel to 0 %: the burn dies away as the tritium is pumped out.',
        why: 'Without the alpha heating the plasma falls back to L-mode on its 60 MW of heating. Burn control would push the density up to win back its power, and with the neon still in, the radiation would overwhelm the heating: a radiative collapse.',
        check: (t) => n(t, 'FUS.P') < 50,
        focus: ['DENS.MODE', 'DENS.SP', 'SEED.RATE', 'FUEL.TFRAC'],
        screen: 'fuel',
        speed: 5,
      },
      {
        title: 'Take the generator off',
        text: 'Switch "Synchronise the generator" off, then the turbine off.',
        check: (t) => !t['TG.BREAKER'],
        focus: ['GEN.SYNC', 'TG.RUN'],
        screen: 'plant',
      },
      {
        title: 'Ramp the current down',
        text: 'Set the current setpoint to 0. Density control brings the density down with the current; the plasma ends cleanly below 0.5 MA.',
        why: 'The density limit falls with the current: ramping the current down at full density is a disruption.',
        check: (t) => !t['PLASMA.ON'],
        focus: ['IP.SP'],
        screen: 'overview',
      },
      {
        title: 'Heating off',
        text: 'Set the electron-cyclotron heating and the beams to 0. The unit is at standby: the field on, no plasma, the solenoid recharging.',
        check: (t) => n(t, 'HEAT.PAUX') < 1,
        focus: ['ECRH.P', 'NBI.P'],
        screen: 'heating',
      },
      {
        title: 'Standby',
        text: 'A soft landing: no disruption, no wall life used. From here NOP-START makes the next plasma.',
        focus: ['WALL.LIFE'],
        screen: 'overview',
      },
    ],
  },
];
