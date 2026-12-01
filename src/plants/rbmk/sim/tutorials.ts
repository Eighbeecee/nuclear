/**
 * Unit 2 tutorials: heat-up and circulation, the approach to criticality,
 * raising power and putting a turbine on line, shutting down, and the
 * operational reactivity margin with xenon. Each step's check reads the
 * plant's tags once a second; steps without a check wait for Next.
 */
import type { TagValues } from '../../../engine/types';
import type { TutorialDef } from '../../../sim/game/tutorial';
import { preTest1986 } from './history';
import type { Unit2State } from './state';

const n = (t: TagValues, id: string) => Number(t[id]);
const b = (t: TagValues, id: string) => Boolean(t[id]);
const between = (v: number, lo: number, hi: number) => v >= lo && v <= hi;
const pumps = (t: TagValues, loop: 1 | 2) => [1, 2, 3, 4].filter((k) => n(t, `MCP.${(loop - 1) * 4 + k}.SPEED`) > 90).length;
const levelsOk = (t: TagValues, lo = 35, hi = 65) => between(n(t, 'DRUM.1.LEVEL'), lo, hi) && between(n(t, 'DRUM.2.LEVEL'), lo, hi);
const steady = (t: TagValues, s = 120) => Math.abs(n(t, 'NI.PERIOD.S')) > s;

const levelWarning = {
  text: 'A drum level is outside 35–65 %. AZ-5 trips below 20 % and above 80 %: adjust the feed or the blowdown.',
  check: (t: TagValues) => !levelsOk(t),
};
const cavitationWarning = {
  text: 'Pump suction margin is under 1 K: the pumps are close to cavitating. Keep feedwater flowing (its cold water subcools the suction).',
  check: (t: TagValues) => n(t, 'LOOP.1.CAV') < 1 || n(t, 'LOOP.2.CAV') < 1,
};
const periodWarning = {
  text: 'The period is under 60 s. Stop withdrawing; insert a little if it keeps shortening. Withdrawal blocks below 30 s and AZ-5 trips below 20 s.',
  check: (t: TagValues) => n(t, 'NI.PERIOD.S') > 0 && n(t, 'NI.PERIOD.S') < 60,
};
const ormWarning = {
  text: 'The operational reactivity margin is below its limit. Insert manual rods, or reduce the withdrawal you are planning.',
  check: (t: TagValues) => n(t, 'ROD.ORM') < n(t, 'ROD.ORM.LIMIT'),
};

export const TUTORIALS: TutorialDef<Unit2State>[] = [
  // ------------------------------------------------------------------ 1
  {
    id: 'tut-heatup',
    title: '1. Heat-up and circulation',
    summary: 'Learn the screens, start the main circulation pumps and heat the loops from 50 °C to hot standby on pump heat, holding drum level as the water expands.',
    ic: 'cold-shutdown',
    minutes: 'about 10 minutes at 100×',
    warnings: [levelWarning, cavitationWarning],
    steps: [
      {
        title: 'Welcome to Unit 2',
        text: 'This is the Overview: the reactor in the middle, the two circulation loops either side (each with its drum separators and four main circulation pumps), the turbines and the steam header above. Alarms are on the right, the event log below them, the clock and speed controls at the top.',
        why: 'Number keys switch screens: 1 Overview, 2 Reactor, 3 Rods, 4 Circulation, 5 Turbines & feed, 6 Protection, 7 Trends, 8 Learn & scenarios.',
        focus: ['mimic'],
        screen: 'overview',
      },
      {
        title: 'Check the starting conditions',
        text: 'Open the Circulation screen. One pump runs on each loop, the water is at about 50 °C and the drums are at almost no pressure. The cooldown circuit holds the temperature by removing pump heat and decay heat.',
        why: 'An RBMK has no steam generators: the water boils in the fuel channels and the steam is separated in the drums. Each loop cools one half of the core.',
        focus: ['DRUM.1.TEMP', 'DRUM.1.PRESS', 'COOLDOWN.RUN', 'MCP.1.RUN'],
        screen: 'circulation',
      },
      {
        title: 'Start the circulation pumps',
        text: 'Start pumps 2 and 3 on loop 1 and pumps 6 and 7 on loop 2, so three run on each loop. The fourth pump on each loop is the standby.',
        why: 'Full flow is needed before the reactor can make power. The pumps also add about 5.5 MW of heat each, which is what will heat the plant.',
        check: (t) => pumps(t, 1) >= 3 && pumps(t, 2) >= 3,
        focus: ['MCP.2.RUN', 'MCP.3.RUN', 'MCP.6.RUN', 'MCP.7.RUN'],
        screen: 'circulation',
        hint: 'Flip the switches for MCP 2, 3, 6 and 7 on the Circulation screen.',
      },
      {
        title: 'Line up feedwater and blowdown',
        text: 'On Turbines & feed, start the main feed pumps and put both loops’ feed control in Auto. On Circulation, set the drum blowdown to 20 kg/s.',
        why: 'As the water heats it expands and the drum level rises; AZ-5 trips above 80 %. Blowdown lets water down to the purification circuit, and the feed controller tops the drums up with cold feedwater, which also keeps the pump suction subcooled.',
        check: (t) => n(t, 'PANEL.MFP') > 0 && n(t, 'PANEL.FW1_MODE') === 1 && n(t, 'PANEL.FW2_MODE') === 1 && n(t, 'PANEL.BLOWDOWN') >= 10,
        focus: ['MFP.RUN', 'FW.1.MODE', 'FW.2.MODE', 'BLOWDOWN'],
        screen: 'turbines',
        hint: 'Main feed pumps on, FW 1 and FW 2 control to Auto, then the blowdown slider on the Circulation screen to 20.',
      },
      {
        title: 'Set the hot standby pressure',
        text: 'Set the drum pressure setpoint to 5.5 MPa (Turbines & feed). BRU-K, the steam dump to the condenser, will hold that pressure once the water is hot enough to reach it.',
        why: 'At 5.5 MPa the water boils at 270 °C: hot standby. Normal operating pressure is 6.9 MPa, but at full pressure with no power the pumps are close to cavitating.',
        check: (t) => between(n(t, 'PANEL.PRESS_SP'), 5.3, 5.7),
        focus: ['PRESS.SP'],
        screen: 'turbines',
      },
      {
        title: 'Take the cooldown circuit out of service',
        text: 'Switch the cooldown circuit off. The heat-up starts at about 60 K an hour.',
        why: 'Pump heat now has nowhere to go but into the water and the steel.',
        check: (t) => n(t, 'PANEL.COOLDOWN') === 0,
        focus: ['COOLDOWN.RUN'],
        screen: 'circulation',
      },
      {
        title: 'Heat to 150 °C',
        text: 'Run at 100×. Watch the drum temperature and pressure climb and the drum level hold near 50 %.',
        why: 'The drums are a saturated volume: pressure follows temperature. The feed controller replaces what the blowdown takes.',
        check: (t) => n(t, 'DRUM.1.TEMP') > 150,
        focus: ['DRUM.1.TEMP', 'DRUM.1.PRESS', 'DRUM.1.LEVEL'],
        screen: 'circulation',
        speed: 100,
      },
      {
        title: 'Reach hot standby',
        text: 'Keep heating. At 270 °C the drums reach 5.5 MPa and BRU-K opens to hold them there, which stops the heat-up.',
        why: 'Hot standby is the starting point for a reactor startup: the loops hot, the pumps running, pressure held by BRU-K.',
        check: (t) => between(n(t, 'DRUM.1.PRESS'), 5.35, 5.65) && n(t, 'BRUK.POS') > 0.2 && levelsOk(t),
        hold: 60,
        focus: ['DRUM.1.PRESS', 'BRUK.POS'],
        screen: 'turbines',
        speed: 100,
      },
      {
        title: 'Tutorial complete',
        text: 'The plant is at hot standby. Next: tutorial 2, the approach to criticality.',
      },
    ],
  },

  // ------------------------------------------------------------------ 2
  {
    id: 'tut-startup',
    title: '2. Approach to criticality',
    summary: 'Withdraw rods from hot standby in short pulls, bring the reactor critical and level off at minimum controllable power.',
    ic: 'hot-standby',
    minutes: 'about 10 minutes at 1×',
    warnings: [periodWarning],
    steps: [
      {
        title: 'The rods',
        text: 'Open the Rods screen. Every one of the 211 rods is shown in its place in the core: manual rods (RR), automatic regulators (AR, LAR), short absorbers from below (USP) and the emergency rods (AZ), which must be cocked (fully withdrawn) before any other rod can come out.',
        why: 'The reactor is subcritical by about 2 % at hot standby, with xenon long gone. Withdrawing rods adds reactivity; the period tells you how fast power is rising.',
        focus: ['rodMap', 'AZ.COCKED'],
        screen: 'rods',
      },
      {
        title: 'Select all manual rods',
        text: 'Under Rods to drive, choose All manual rods (ALL on the retro desk; G steps through the choices).',
        why: 'Far from criticality, moving every manual rod together keeps the power shape even and saves time.',
        check: (t) => n(t, 'PANEL.ROD_GROUP') === 9,
        focus: ['ROD.GROUP'],
        screen: 'rods',
      },
      {
        title: 'Withdraw towards criticality',
        text: 'Pull in short bursts: half a second on Withdraw (or W), then wait 15 seconds and watch the wide-range power settle. Each pull raises it a little more than the last. Once power has risen about fourfold you are close: change to Selected rods, click up to four manual rods in different parts of the core, and carry on with quarter-second pulls.',
        why: 'Subcritical, the neutron source holds power at a level set by how far from critical you are. The RBMK core is large and loosely coupled, so near criticality the whole manual set is worth far too much per pull: a few rods at a time keep the steps small.',
        check: (t) => n(t, 'NI.POWER.PCT') > 0.5 && n(t, 'NI.PERIOD.S') > 0,
        focus: ['NI.POWER.WR', 'NI.PERIOD.S', 'ROD.OUT', 'rodMap'],
        screen: 'rods',
        hint: 'Near criticality, pull only when the period is negative or longer than 200 s. If it drops below 60 s, stop and wait; below 30 s withdrawal is blocked and below 20 s AZ-5 trips.',
        hintAfter: 600,
      },
      {
        title: 'Level off at minimum controllable power',
        text: 'Hold power between 1 and 5 %: insert a little (S) as you approach the band so the period lengthens, and wait for it to settle.',
        why: 'Minimum controllable power is where the instruments read reliably and the reactor responds to the rods without the source. From here power is raised in controlled steps.',
        check: (t) => between(n(t, 'NI.POWER.PCT'), 1, 5) && steady(t),
        hold: 120,
        focus: ['NI.POWER.PCT', 'NI.PERIOD.S', 'ROD.IN'],
        screen: 'rods',
      },
      {
        title: 'Tutorial complete',
        text: 'The reactor is critical at minimum controllable power. Next: tutorial 3, raising power and putting a turbine on line.',
      },
    ],
  },

  // ------------------------------------------------------------------ 3
  {
    id: 'tut-power',
    title: '3. Raising power and putting a turbine on line',
    summary: 'From 5 % with BRU-K holding pressure: roll and synchronise turbine 1, hand pressure control to it, and raise power to half on the local regulators.',
    ic: 'low-power',
    minutes: 'about 15 minutes at 5×',
    warnings: [periodWarning, levelWarning],
    steps: [
      {
        title: 'Roll turbine 1',
        text: 'On Turbines & feed, press Latch / roll for turbine 1. It accelerates towards 3000 rpm on its speed control.',
        why: 'At 5 % the reactor makes about 160 MW of steam, which BRU-K dumps to the condenser. A turbine can use it instead.',
        check: (t) => n(t, 'TG.1.SPEED') > 2990,
        focus: ['TG.1.LATCH', 'TG.1.SPEED'],
        screen: 'turbines',
        speed: 5,
      },
      {
        title: 'Synchronise',
        text: 'Press Synchronise. The generator breaker closes and the turbine picks up a little load.',
        why: 'Synchronising locks the generator to the 50 Hz grid; from then on its speed is fixed and its steam makes electricity.',
        check: (t) => b(t, 'TG.1.ONLINE'),
        focus: ['TG.1.SYNC', 'TG.1.MWE'],
        screen: 'turbines',
      },
      {
        title: 'Give the turbine pressure control',
        text: 'Set the pressure regulator to Turbines. The turbine’s governor valves now hold drum pressure, and BRU-K closes.',
        why: 'With the turbine holding pressure it takes whatever steam the reactor makes: raise reactor power and the output follows.',
        check: (t) => n(t, 'PANEL.PRESS_MODE') === 0 && String(t['PRESS.REG']).includes('urbine'),
        focus: ['PRESS.MODE', 'PRESS.REG'],
        screen: 'turbines',
      },
      {
        title: 'Raise power to 20 % on manual rods',
        text: 'Withdraw manual groups a little at a time to about 20 %, letting the period settle between pulls.',
        why: 'Below about 30 % the local regulators are not used. Above it, they hold each zone at its share of the setpoint.',
        check: (t) => between(n(t, 'NI.POWER.PCT'), 18, 30) && steady(t, 60),
        hold: 30,
        focus: ['NI.POWER.PCT', 'NI.PERIOD.S', 'ROD.OUT'],
        screen: 'rods',
        speed: 5,
      },
      {
        title: 'Hand over to the local regulators',
        text: 'On the Reactor screen, set the power setpoint to the present power, then switch the power regulator to LAR.',
        why: 'LAR, the local automatic regulator, drives 12 rods to hold both total power and the power in each zone.',
        check: (t) => n(t, 'PANEL.REG_MODE') === 2,
        focus: ['REG.MODE', 'REG.SP'],
        screen: 'reactor',
      },
      {
        title: 'Raise power to 50 %',
        text: 'Set the power setpoint to 1600 MW. The regulator ramps power at the ramp rate (60 MW a minute).',
        why: 'Watch the ORM as power rises: the regulators withdraw rods to make up for the growing void, temperature and xenon effects.',
        check: (t) => between(n(t, 'NI.POWER.PCT'), 45, 55) && steady(t) && levelsOk(t),
        hold: 120,
        focus: ['REG.SP', 'NI.POWER.MW', 'ROD.ORM', 'GEN.MWE'],
        screen: 'reactor',
        speed: 5,
      },
      {
        title: 'Tutorial complete',
        text: 'Unit 2 is at half power on one turbine. Turbine 2 can be rolled the same way before going above 50 %.',
      },
    ],
  },

  // ------------------------------------------------------------------ 4
  {
    id: 'tut-shutdown',
    title: '4. Shutting down',
    summary: 'Reduce power on the regulators, take the turbines off in the right order, and shut the reactor down.',
    ic: 'power-100',
    minutes: 'about 15 minutes at 5×',
    warnings: [levelWarning],
    steps: [
      {
        title: 'Reduce power to 30 %',
        text: 'On the Reactor screen, set the power setpoint to 1000 MW. The local regulators reduce power at the ramp rate and the turbines follow.',
        why: 'With the pressure regulator on Turbines, the turbines unload as the reactor makes less steam.',
        check: (t) => between(n(t, 'NI.POWER.PCT'), 26, 34) && steady(t, 60),
        hold: 30,
        focus: ['REG.SP', 'NI.POWER.MW'],
        screen: 'reactor',
        speed: 5,
      },
      {
        title: 'Hand pressure control to BRU-K',
        text: 'Set the pressure regulator to BRU-K. BRU-K now holds drum pressure while the turbines follow their own load setpoints.',
        why: 'Before taking the turbines off, the steam needs another path that holds pressure.',
        check: (t) => n(t, 'PANEL.PRESS_MODE') === 1,
        focus: ['PRESS.MODE', 'BRUK.POS'],
        screen: 'turbines',
      },
      {
        title: 'Reduce power below 10 % on manual rods',
        text: 'Switch the power regulator Off, then insert manual groups (select a group, hold Insert or S) until power is below 10 %.',
        why: 'AZ-5 trips if both turbines are lost above 10 % power. Get below it before taking the turbines off.',
        check: (t) => n(t, 'NI.POWER.PCT') < 10 && n(t, 'PANEL.REG_MODE') === 0,
        focus: ['REG.MODE', 'ROD.GROUP', 'ROD.IN', 'NI.POWER.PCT'],
        screen: 'rods',
        speed: 5,
      },
      {
        title: 'Trip both turbines',
        text: 'Trip turbine 1 and turbine 2 (lift the covers in the retro theme). BRU-K takes all the steam.',
        why: 'Below 10 % power no power reduction or AZ-5 follows; the drum pressure barely moves because BRU-K was already in control.',
        check: (t) => !b(t, 'TG.1.ONLINE') && !b(t, 'TG.2.ONLINE'),
        focus: ['TG.1.TRIP', 'TG.2.TRIP'],
        screen: 'turbines',
      },
      {
        title: 'Shut the reactor down',
        text: 'Insert the remaining manual groups, or press AZ-5: in the upgraded core it inserts every rod safely. Wait until power is below 0.1 %.',
        why: 'With the upgraded core AZ-5 adds no reactivity on the way in. In the 1986 core, from a low margin, it did (see the 26 April 1986 scenario).',
        check: (t) => n(t, 'NI.POWER.PCT') < 0.1,
        hold: 30,
        focus: ['AZ5.MANUAL', 'NI.POWER.WR'],
        screen: 'protection',
      },
      {
        title: 'Tutorial complete',
        text: 'The reactor is shut down at hot standby, pressure held by BRU-K. To cool down: stop the feed and blowdown as needed and put the cooldown circuit in service.',
      },
    ],
  },

  // ------------------------------------------------------------------ 5
  {
    id: 'tut-orm',
    title: '5. Reactivity margin and xenon',
    summary: 'See how the operational reactivity margin (ORM) is measured and why it falls after a power reduction as xenon builds.',
    ic: 'power-100',
    minutes: 'about 10 minutes at 100×',
    warnings: [ormWarning],
    steps: [
      {
        title: 'The operational reactivity margin',
        text: 'On the Reactor screen, find the ORM: about 50 rods at full power. It is the reactivity held in all the inserted rods, counted as the number of fully inserted manual rods it equals.',
        why: 'The margin is what lets the operator shut the reactor down quickly and what keeps the void coefficient small. The upgraded core needs at least 30 rods; the 1986 core’s rules required 15.',
        focus: ['ROD.ORM', 'ROD.ORM.LIMIT'],
        screen: 'reactor',
      },
      {
        title: 'Ask SKALA for a fresh value',
        text: 'Press Request ORM (or R). The plant computer, SKALA, recalculates the margin every 5 minutes, or about 2 minutes after a request.',
        why: 'In 1986 the operators had no live margin: they saw it on printouts minutes old.',
        check: (t) => n(t, 'ROD.ORM.PENDING') > 0,
        focus: ['ORM.REQUEST', 'ROD.ORM.AGE'],
        screen: 'reactor',
      },
      {
        title: 'Reduce power to 50 %',
        text: 'Set the power setpoint to 1600 MW and let the regulator bring power down.',
        why: 'Less power means less neutron flux burning xenon away, while iodine made at full power keeps decaying into xenon. Xenon builds for several hours.',
        check: (t) => between(n(t, 'NI.POWER.PCT'), 45, 55) && steady(t, 60),
        hold: 30,
        focus: ['REG.SP', 'NI.POWER.PCT'],
        screen: 'reactor',
        speed: 5,
      },
      {
        title: 'Watch the xenon build',
        text: 'Run at 100× and watch xenon (Reactivity panel) and the regulator rod positions. Switch on Show ORM live to follow the margin as it falls.',
        why: 'To hold power against the growing xenon, the regulators withdraw their rods: each one withdrawn is margin spent.',
        check: (t) => n(t, 'RX.XENON.REL') > 115 && n(t, 'PANEL.ORM_LIVE') > 0,
        focus: ['RX.RHO.XENON', 'RX.XENON.REL', 'ORM.LIVE', 'ROD.ORM'],
        screen: 'reactor',
        speed: 100,
        hint: 'Switch Show ORM live on (Reactor screen), then wait at 100×.',
        hintAfter: 120,
      },
      {
        title: 'The xenon pit',
        text: 'The margin is lower than at full power, though power is lower too. Returning to full power now means withdrawing more rods still: in a deep pit the margin rule may forbid it, and after a trip a restart may be impossible for a day.',
        why: 'On 26 April 1986 Unit 4 of Chernobyl was in exactly such a pit, running far below its margin limit.',
        focus: ['ROD.ORM', 'RX.RHO.XENON'],
        screen: 'trends',
      },
      {
        title: 'Tutorial complete',
        text: 'Try the scenarios “Load following and the xenon pit” and “Restart in a xenon pit”, then the 26 April 1986 test.',
      },
    ],
  },
  // ------------------------------------------------------------------ Replay
  {
    id: 'replay-1986',
    title: 'Replay: 26 April 1986',
    summary: 'The last minute of Chernobyl Unit 4, replayed on Unit 2 with the 1986 core. The replay works the controls itself; a narration explains each moment as it is reached: what the operators did, what the plant did, and why it mattered.',
    ic: 'low-power',
    minutes: 'about a minute of plant time, pausing at each moment',
    replay: true,
    setup: (s, inputs) => {
      const from = preTest1986();
      Object.assign(s, from.state);
      Object.assign(inputs, from.inputs);
    },
    warnings: [],
    steps: [
      {
        clock: '01:22:54',
        title: 'Where the night has led',
        text: 'The test was planned for the afternoon of 25 April at 700–1000 MW. The grid controller kept the unit at half power until 23:10. At 00:28, changing regulators, power fell to about 30 MW. The operators brought it back to about 200 MW by pulling rods out against a deepening xenon pit. That is where the unit stands now: 6 % power, held by the automatic regulator.',
        why: 'At 200 MW the reactor was well below the programme’s range, and at the power where the 1986 core’s power coefficient was positive (chapter 5).',
        focus: ['NI.POWER.MW', 'NI.POWER.PCT'],
        screen: 'reactor',
        speed: 1,
        after: 3,
      },
      {
        clock: '01:22:57',
        title: 'A margin of seven rods',
        text: 'The SKALA computer printed the operational reactivity margin at 01:22:30: the equivalent of about seven rods in the core. The operating rules required at least 15, and the reactor to be shut down below that. Almost every rod is at its upper limit.',
        why: 'Rods withdrawn to the top are far from where the neutrons are, so AZ-5 needs seconds before they bite. And with few rods in, the void effect is at its strongest (chapters 4 and 8).',
        focus: ['ROD.ORM', 'ROD.ORM.LIMIT'],
        screen: 'rods',
        speed: 1,
        after: 3,
      },
      {
        clock: '01:23:00',
        title: 'Eight pumps, water near boiling',
        text: 'All eight circulation pumps are running at 6 % power. The flow is very high for so little heat, so the water reaches the channels only a degree or so below boiling. Per the programme, emergency core cooling is isolated, and the trips on losing both turbines and on drum level and pressure are blocked.',
        why: 'Water this close to boiling turns to steam at the first change in flow or pressure. With a positive void effect, steam means power.',
        focus: ['LOOP.1.CAV', 'LOOP.2.CAV', 'LOOP.1.FLOW'],
        screen: 'circulation',
        speed: 1,
        after: 4,
      },
      {
        clock: '01:23:04',
        title: 'The test begins',
        text: 'The turbine’s stop valves close (turbine 8 at Chernobyl; turbine 2 here). Four of the eight pumps are fed from its generator: as it coasts down, so do they. The trip on losing both turbines would have shut the reactor down now, but it is blocked.',
        why: 'The test asked whether a coasting turbine could run the pumps for the 40–60 seconds the diesels need to start. It was an electrical test; nobody planned for it to touch the reactor.',
        focus: ['TG.2.SPEED', 'RUNDOWN.FREQ'],
        screen: 'turbines',
        press: ['TG.2.TRIP'],
        speed: 1,
        after: 12,
      },
      {
        clock: '01:23:16',
        title: 'Less flow, more steam',
        text: 'The pumps on the coasting turbine slow, and the flow through the core falls. The near-boiling water now boils sooner and the steam fraction rises. In this core more steam means more reactivity: watch the void part of the reactivity climb. The regulator drives its rods in to hold the power.',
        why: 'This is the positive void coefficient at work (chapter 2), made large by the low margin and the low power.',
        focus: ['LOOP.1.FLOW', 'CORE.VOID.AVG', 'RX.RHO.VOID'],
        screen: 'reactor',
        speed: 1,
        after: 12,
      },
      {
        clock: '01:23:28',
        title: 'A slow creep',
        text: 'Power edges up, a fraction of a per cent. The total reactivity is now slightly positive, and the regulator rods are nearly all the way in. Nothing on the panel looks alarming. The test is going as planned.',
        why: 'The danger is not on the meters: it is in the margin, the water at the bottom of the channels, and the rods waiting at the top.',
        focus: ['NI.POWER.PCT', 'RX.RHO.TOTAL'],
        screen: 'reactor',
        speed: 1,
        after: 12,
      },
      {
        clock: '01:23:40',
        title: 'AZ-5',
        text: 'The shift supervisor orders AZ-5, the emergency shutdown, as the programme planned at the end of the rundown. Every rod starts down from wherever it is, at about 0.4 m/s.',
        why: 'AZ-5 was designed to shut the reactor down. In this core, in this state, its first seconds did the opposite.',
        focus: ['AZ5.ACTIVE', 'NI.POWER.PCT'],
        screen: 'reactor',
        press: ['AZ5.MANUAL'],
        speed: 1,
        check: (t) => n(t, 'NI.POWER.PCT') > 25,
      },
      {
        clock: '01:23:42',
        title: 'The positive scram',
        text: 'Under each rod hung a graphite displacer, with a column of water below it. As the rods start down, the displacers push that water out of the bottom of the channels before any absorber gets there. At the bottom of the core, where the power is, the rods add reactivity. Power is already several times what it was.',
        why: 'With almost every rod at the top, almost every rod did this at once. The design flaw had been seen at Ignalina in 1983, but not fixed.',
        focus: ['NI.POWER.PCT', 'RX.RHO.TOTAL'],
        screen: 'reactor',
        speed: 1,
        check: (t) => n(t, 'NI.POWER.PCT') > 150,
      },
      {
        clock: '01:23:43',
        title: 'Runaway',
        text: 'More power boils more water; more steam adds more reactivity. The reactor passes prompt critical: past one dollar the delayed neutrons no longer pace it, and power multiplies in fractions of a second. The rods are barely a metre in.',
        why: 'Chapter 3’s prompt runaway, fed by chapter 2’s void effect, with nothing left to stop it.',
        focus: ['NI.POWER.PCT', 'RX.RHO.VOID', 'CORE.VOID.AVG'],
        screen: 'reactor',
        speed: 1,
        check: (t) => b(t, 'CORE.DESTROYED'),
      },
      {
        clock: '01:23:45',
        title: 'The reactor is destroyed',
        text: 'The fuel overheats in an instant and shatters. Fuel channels burst, and the steam lifts the reactor’s 1000-tonne upper plate. A second explosion follows seconds later. The graphite burns for ten days.',
        why: 'The simulator stops here: there is no plant left to model.',
        focus: ['CORE.PEAK_POWER', 'AZ5.ACTIVE'],
        screen: 'reactor',
      },
      {
        title: 'What changed afterwards',
        text: 'Every RBMK was changed: a minimum margin of 30 rods (more fixed absorbers in the core), fuel enriched to 2.4 % and more, longer displacers with no water below them, a faster AZ-5 (12 seconds instead of 18), and trip blocks that the operators can no longer set. Unit 2’s upgraded core has these. Choose it with Unit 2 on the start menu (it is the default), restart at low power and press AZ-5: power falls from the first second. The 1986 core, chosen the same way, at low power with its full margin: a brief rise, then down. It took the low margin and the near-boiling water to turn that rise into a runaway.',
        why: 'Defence in depth means not relying on any one thing: not on the rules being followed, not on the operators, not on the shutdown system. In 1986 all three failed together.',
        focus: ['CORE.DESIGN'],
        screen: 'reactor',
      },
    ],
  },
];

/** Tutorials in which a reactor trip is part of the lesson. */
export const TRIP_ALLOWED_IN = ['tut-shutdown'];
