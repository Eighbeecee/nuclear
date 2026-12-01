/**
 * Reactor school chapters (C5). Chapters 1–3 are written; the rest are
 * listed so the course can be seen whole, and open as they are written.
 *
 * Numbers quoted here are the simulators' own: β = 650 pcm in Unit 1's
 * fuel and 480 pcm in Unit 2's (the plants' kinetics data), the void effects
 * from the models (Unit 2's from its core designs).
 */
import type { Chapter } from './types';

export const CHAPTERS: Chapter[] = [
  {
    id: 'chain',
    number: 1,
    title: 'Fission and the chain reaction',
    short: 'Chain reaction',
    question: 'What keeps a reactor going, and what keeps it steady?',
    summary: 'Neutrons, fission, the multiplication factor k, and what critical really means.',
    bench: 'chain',
    cards: [
      {
        title: 'Splitting an atom',
        diagram: 'fission',
        text: `A uranium-235 nucleus that absorbs a neutron usually splits in two. The two fragments fly apart and stop within a hair's breadth in the fuel, turning their energy into heat. Each fission releases about 200 MeV, some fifty million times more than burning one carbon atom.

The fission also throws out two or three *new neutrons*. If at least one of them goes on to cause another fission, the process can continue by itself. That is a *chain reaction*, and it is the whole of what a reactor's core does.`,
        deeper: `Energy per fission ≈ 200 MeV ≈ 3.2 × 10⁻¹¹ J. Full power in Unit 1 (3000 MW of heat) is therefore about 9 × 10¹⁹ fissions every second, which burns roughly 3 kg of uranium-235 a day.`,
      },
      {
        title: 'Where the neutrons go',
        text: `Not every new neutron causes another fission. Some escape from the core altogether. Some are absorbed by something that does not split: the uranium-238 that makes up most of the fuel, the water or graphite, the steel, the control rods, the fission products.

So it is a matter of bookkeeping. Count the neutrons in one *generation*, follow them, and count the fissions they cause and the neutrons those produce.`,
      },
      {
        title: 'The multiplication factor k',
        diagram: 'generations',
        text: `The ratio of one generation to the one before is the *multiplication factor*, k.

- k = 1: each generation is the same size as the last. The reactor is *critical*, and power is steady, whatever the power.
- k < 1: the chain dies away. *Subcritical.*
- k > 1: the chain grows. *Supercritical.*

Critical does not mean dangerous. It means balanced. A reactor at full power and one at a thousandth of a percent are both critical when steady.`,
        deeper: `After g generations, N_g = N₀ · k^g. With k = 1.001, 1000 generations multiply the population by e¹ ≈ 2.7. With k = 0.999 they shrink it by the same factor.`,
      },
      {
        title: 'Reactivity',
        text: `Operators rarely talk about k itself; they use *reactivity*, ρ, how far k is from 1: ρ = (k − 1)/k.

Reactivity is small, so it is counted in *pcm* (per cent mille, 0.001 %). A control rod might be worth a few hundred pcm; a tutorial asks you to add reactivity "a few tens of pcm at a time".

Both units speak this language. In the reactivity balance on Unit 1, and the reactivity breakdown on Unit 2, every effect (rods, boron, temperature, steam, xenon) is a number of pcm, and their sum is the reactor's reactivity.`,
        deeper: `ρ = (k − 1)/k ≈ k − 1 for k near 1. 100 pcm = 0.001 Δk/k, so k = 1.001.`,
      },
      {
        title: 'A source, and subcritical multiplication',
        diagram: 'multiplication',
        text: `A shut-down core is subcritical, but it is not quite dark. A *neutron source* (a small capsule placed in the core, and the core's own spontaneous fissions) keeps adding neutrons. In a subcritical core each of them starts a short chain that dies out, so the population settles at a level well above the source alone.

That settled level is S/(1 − k). As k approaches 1 it grows without limit. This is how operators *see* a reactor approach criticality from shutdown: the source-range count rate climbs higher for each step of rod withdrawal, faster and faster as k nears 1. Chapter 3 turns it into a measurement (the 1/M plot).`,
        deeper: `Each source neutron starts a chain 1 + k + k² + … = 1/(1 − k) long. With a steady source S per generation, the population settles at N = S/(1 − k). The *multiplication* is M = 1/(1 − k): with k = 0.95 it is 20; with k = 0.99, 100.`,
      },
    ],
    checks: [
      { id: 'c1-critical', kind: 'choice', text: 'A reactor is steady at 2 % power. It is…', options: ['subcritical', 'critical', 'supercritical'], answer: 1, explain: 'Steady means k = 1: critical, at any power.' },
      { id: 'c1-rho', kind: 'number', text: 'A core has k = 1.002. What is its reactivity, in pcm?', answer: 200, tolerance: 5, unit: 'pcm', explain: 'ρ = (k − 1)/k = 0.002/1.002 ≈ 0.001996, about 200 pcm.' },
      {
        id: 'c1-settle',
        kind: 'bench',
        text: 'On the bench: switch the source on, set k = 0.950 and press Start again. Watch where the population settles, and hold it there for ten generations.',
        check: { all: [{ tag: 'CHAIN.K', op: '>=', value: 0.949 }, { tag: 'CHAIN.K', op: '<=', value: 0.951 }, { tag: 'CHAIN.N', op: '>=', value: 1900 }, { tag: 'CHAIN.N', op: '<=', value: 2100 }] },
        hold: 10,
        explain: 'With 100 neutrons a generation from the source and k = 0.95, the population settles at 100 / (1 − 0.95) = 2000.',
      },
      { id: 'c1-mult', kind: 'choice', text: 'During an approach to criticality, the count rate doubles after each of two equal rod withdrawals. What does that tell you?', options: ['k is moving away from 1', 'k is getting closer to 1, and faster with each step', 'the source has become stronger'], answer: 1, explain: 'The settled count is S/(1 − k): halving (1 − k) doubles it. Equal withdrawals that double the count each time mean 1 − k is halving each time.' },
    ],
    compare: [
      { topic: 'Fuel', pwr: 'Uranium oxide pellets enriched to a few % U-235, in sealed rods bundled into assemblies', rbmk: 'Uranium oxide pellets at about 2 % U-235, in rods bundled into assemblies inside pressure tubes' },
      { topic: 'Source and shutdown counts', pwr: 'Source-range detectors outside the vessel (counts per second)', rbmk: 'Start-up range channels (wide-range power and period)' },
      { topic: 'Reactivity accounting', pwr: 'Reactivity balance: rods, boron, Doppler, moderator, xenon', rbmk: 'Reactivity breakdown: rods, Doppler, void, graphite, xenon' },
    ],
    bridges: [
      { id: 'b1-pwr', plant: 'pwr', screen: 'reactor', focus: ['NI.SR.CPS', 'CORE.KEFF'], label: 'Unit 1: the source range', text: 'Open Unit 1 at hot standby. The source range counts the neutrons of a subcritical core multiplied from its source: the bench with the source on. Note k-effective beside it.' },
      { id: 'b1-rbmk', plant: 'rbmk', screen: 'reactor', focus: ['RX.RHO.TOTAL', 'CORE.KEFF'], label: 'Unit 2: the reactivity breakdown', text: 'Open Unit 2 and find the reactivity breakdown: every effect in the core as a number of pcm, adding up to the reactor’s reactivity.' },
    ],
  },
  {
    id: 'moderation',
    number: 2,
    title: 'Slowing neutrons down: moderation',
    short: 'Moderation',
    question: 'Why do both reactors need a moderator, and what happens when the water boils?',
    summary: 'Water and graphite, the moderator-to-fuel ratio, and the root of the void effect.',
    bench: 'moderation',
    cards: [
      {
        title: 'Fast neutrons, slow neutrons',
        text: `Fission neutrons are born fast, at about 20 000 km/s. Uranium-235 is far more likely to absorb a slow one: a *thermal* neutron, moving at about 2 km/s, at the speed of the atoms around it.

So both reactors slow their neutrons down, with a *moderator*: light atoms the neutrons bounce off, losing energy at each collision, like a billiard ball hitting others of its own size.`,
        deeper: `A U-235 nucleus is about 600 times as likely to absorb a thermal neutron as a fast one. A neutron slows from 2 MeV to 0.025 eV, a factor of about 10⁸ in energy, in some 18 collisions with hydrogen or 115 with carbon.`,
      },
      {
        title: 'Water or graphite',
        diagram: 'moderation',
        text: `Hydrogen in water is the best at slowing neutrons (a hydrogen nucleus weighs about the same as a neutron), but it also absorbs a few. Carbon in graphite needs more collisions, but hardly absorbs at all.

- In Unit 1 the *same water* is coolant and moderator. It flows between the fuel rods in the vessel.
- In Unit 2 the moderator is a 1700-tonne *graphite stack*. The cooling water flows in pressure tubes through the graphite. The graphite does the slowing down whatever the water does.`,
      },
      {
        title: 'The moderator-to-fuel ratio',
        diagram: 'lattices',
        text: `A lattice can have too little moderator for its fuel (neutrons are still fast when they reach the next fuel rod, and too many are caught by uranium-238 on the way down), or too much (the moderator's own absorption wins). Somewhere between is the most reactive mix.

Designers choose which side of that peak a reactor sits on, and that choice decides what happens when the coolant boils.`,
        deeper: `In the four-factor picture, k∞ = η · ε · p · f. More moderator raises the resonance-escape probability p (fewer neutrons caught while slowing) and lowers the thermal utilisation f (more absorbed in the moderator). Their product has a maximum.`,
      },
      {
        title: 'When the water boils: the void effect',
        text: `Steam is much less dense than water. When coolant turns to steam (*voids*) in the core, the reactor loses water. What that does depends on what the water was doing.

- **Unit 1**: the water is the moderator, and the lattice is designed *under-moderated*. Losing water means less slowing down, so k falls. Boiling *shuts the reaction down*: a strongly negative void effect.
- **Unit 2**: the graphite does the moderating, so losing water mostly removes an *absorber*. Fewer neutrons are absorbed, so k rises. The void effect is *positive*: more steam, more power, more steam.

How big that positive effect is depends on the core. In the 1986 core it was large, worth several times β (see chapter 3), and largest when few control rods were in the core. The upgraded core, rebuilt after the accident with extra absorbers and richer fuel, has cut it to about one β.`,
      },
      {
        title: 'Two answers to one question',
        text: `Neither design is "wrong" about moderation; each made a choice. But the choice decides the reactor's character.

A reactor whose steam takes reactivity away corrects itself: any surge of power makes steam, and the steam pulls power back. A reactor whose steam adds reactivity must be held steady by its control systems, and becomes fragile when they have little in hand. Chapter 5 (feedback) builds on this.`,
      },
    ],
    checks: [
      { id: 'c2-why', kind: 'choice', text: 'Why do both reactors use a moderator?', options: ['To cool the fuel', 'Because U-235 is far more likely to absorb slow neutrons', 'To absorb spare neutrons'], answer: 1, explain: 'Slow (thermal) neutrons are hundreds of times more likely to be absorbed by U-235 and cause fission.' },
      { id: 'c2-sign', kind: 'choice', text: 'In Unit 2, coolant boils off in a channel. What does that do to reactivity?', options: ['Lowers it: less moderation', 'Raises it: less absorption by the water', 'Nothing: the graphite moderates'], answer: 1, explain: 'The graphite still moderates, so the main loss is the water’s absorption: reactivity rises.' },
      {
        id: 'c2-bench',
        kind: 'bench',
        text: 'On the bench, set the steam to 50 % and compare the three cores. Hold it for five seconds.',
        check: { all: [{ tag: 'MOD.VOID', op: '>=', value: 49 }, { tag: 'MOD.VOID', op: '<=', value: 51 }] },
        hold: 5,
        explain: 'At 50 % steam Unit 1 has lost thousands of pcm; Unit 2’s 1986 core has gained about 1350 pcm (nearly 3 β), its upgraded core about 250 pcm (half a β).',
      },
    ],
    compare: [
      { topic: 'Moderator', pwr: 'The coolant water itself', rbmk: 'A graphite stack, separate from the coolant' },
      { topic: 'Coolant', pwr: 'Water at 15.5 MPa that never boils in the core', rbmk: 'Water at 7 MPa that boils as it rises through the channels' },
      { topic: 'Void effect', pwr: 'Strongly negative: steam shuts it down', rbmk: 'Positive: about 6 β in the 1986 core with no absorber nearby, about 1 β after the upgrade' },
    ],
    bridges: [
      { id: 'b2-rbmk', plant: 'rbmk', screen: 'reactor', focus: ['RX.RHO.VOID', 'CORE.VOID.AVG'], label: 'Unit 2: the void reactivity, both cores', text: 'On Unit 2’s Reactor screen, read the void reactivity at power. Then use the Core panel to restart with the 1986 core and read it again: same steam, more reactivity.' },
    ],
  },
  {
    id: 'kinetics',
    number: 3,
    title: 'Delayed neutrons and the reactor period',
    short: 'Delayed neutrons',
    question: 'If a generation lasts a fraction of a millisecond, how can anyone control a reactor?',
    summary: 'Prompt and delayed neutrons, β, the period and startup rate, a dollar of reactivity, and the approach to criticality.',
    bench: 'kinetics',
    cards: [
      {
        title: 'Too fast to control?',
        text: `A neutron lives only a very short time from birth to absorption: about 0.02 milliseconds in Unit 1's water, under a millisecond in Unit 2's graphite. If every neutron came straight from fission, a reactivity of just 100 pcm would multiply the power by e every few hundredths of a second: thousands of times over in under a second.

No operator, and no control rod, could keep up. Try it on the bench: switch the delayed neutrons off, add 100 pcm, and watch.`,
        deeper: `With prompt neutrons only, dn/dt = (ρ/Λ) · n, where Λ is the prompt generation time: 2 × 10⁻⁵ s in Unit 1, 8 × 10⁻⁴ s in Unit 2 (neutrons take longer to slow down and die in graphite). The period is Λ/ρ: 0.02 s in Unit 1 for ρ = 100 pcm.`,
      },
      {
        title: 'Delayed neutrons',
        diagram: 'delayed',
        text: `Nature provides a brake. A small fraction of fission neutrons, β, are not born at the fission but come out later, seconds to a minute afterwards, from the decay of certain fission products.

- In Unit 1's fuel β is about 650 pcm (0.65 %).
- In Unit 2's, with its plutonium build-up, about 480 pcm.

They are few, but every chain has to wait for them. While the reactivity stays below β, the population can only grow as fast as the delayed neutrons arrive, and the reactor's response slows from milliseconds to seconds and minutes.`,
        deeper: `The point-kinetics equations, with six delayed groups i:
dn/dt = (ρ − β)/Λ · n + Σ λᵢCᵢ
dCᵢ/dt = βᵢ/Λ · n − λᵢCᵢ
The precursors Cᵢ decay with half-lives from 0.2 s to 56 s; their weighted mean life is about 13 s.`,
      },
      {
        title: 'The period, and the startup rate',
        diagram: 'period',
        text: `After a step of reactivity, power settles into steady exponential growth: it is multiplied by e (2.718) every *period* T.

- Small reactivity, long period: in Unit 1, +50 pcm gives a period of about two minutes, +100 pcm about one minute.
- Operators also read the *startup rate*: decades per minute, DPM = 26/T. A one-minute period is about 0.43 DPM.
- Both units watch for a short period: Unit 1 alarms above 1 DPM, and Unit 2 trips (AZ-5) on a period under 20 s.`,
        deeper: `The stable period comes from the inhour relation:
ρ = Λω + Σ βᵢω/(ω + λᵢ), with T = 1/ω.
For small ρ, T ≈ (Σ βᵢ/λᵢ)/ρ: about 137 s at 50 pcm and 55 s at 100 pcm in Unit 1's fuel; 96 s and 36 s in Unit 2's. Startup rate: DPM = 60 / (T · ln 10) = 26.06 / T.`,
      },
      {
        title: 'A dollar, and prompt critical',
        text: `Reactivity measured against β is counted in *dollars*: ρ = β is one dollar.

Below a dollar the reactor waits for its delayed neutrons and stays controllable. At a dollar it is *prompt critical*: the prompt neutrons alone sustain the chain, and the period collapses to milliseconds.

Notice that one dollar is a different number of pcm in the two units. Unit 2's smaller β means the same pcm is more dollars: it is closer to prompt critical.`,
        deeper: `$1 = β: 650 pcm in Unit 1, 480 pcm in Unit 2. Near and above $1 the stable period is dominated by Λ: T ≈ Λ/(ρ − β).`,
      },
      {
        title: 'The approach to criticality',
        text: `Starting a reactor up joins this chapter to the first. From shutdown, operators withdraw rods (and in Unit 1, dilute boron) in steps, waiting each time for the count rate to settle (subcritical multiplication, chapter 1).

The count multiplies by 1/(1 − k). So its *inverse*, 1/M, falls in a straight line towards zero as k approaches 1. Plotting 1/M after each step and drawing the line on shows where criticality will come, before it does. That is the *1/M plot* on Unit 1's Reactor screen.

Once critical, the operator lets the period settle at about a minute and power rises a decade every two minutes or so, until heat appears.`,
        deeper: `1/M = (1 − k)/(1 − k₀) relative to the first count. Extrapolating the line through the last two points to 1/M = 0 predicts the critical rod position.`,
      },
    ],
    checks: [
      { id: 'c3-why', kind: 'choice', text: 'What makes a reactor controllable?', options: ['The control rods are fast', 'A small fraction of neutrons are delayed by seconds', 'The moderator slows the reaction'], answer: 1, explain: 'Below one dollar, growth is paced by the delayed neutrons, seconds instead of milliseconds.' },
      { id: 'c3-dollars', kind: 'number', text: 'What is 240 pcm in Unit 2’s fuel (β = 480 pcm), in dollars?', answer: 0.5, tolerance: 0.02, unit: '$', explain: '240 / 480 = $0.50.' },
      { id: 'c3-sur', kind: 'number', text: 'A period of 60 s is a startup rate of how many DPM?', answer: 0.43, tolerance: 0.02, unit: 'DPM', explain: 'DPM = 26.06 / T = 26.06 / 60 ≈ 0.43.' },
      {
        id: 'c3-period',
        kind: 'bench',
        text: 'On the bench (Unit 1 fuel, delayed neutrons on), find the reactivity that gives a stable period of about one minute (50 to 70 s), and hold it.',
        check: { all: [{ tag: 'KIN.PERIOD', op: '>=', value: 50 }, { tag: 'KIN.PERIOD', op: '<=', value: 70 }, { tag: 'KIN.BETA', op: '>', value: 600 }] },
        hold: 3,
        explain: 'About +85 to +100 pcm. Try the same reactivity with Unit 2’s fuel: a shorter period (about 36 s at 100 pcm), because the same pcm is more dollars.',
      },
    ],
    compare: [
      { topic: 'β (delayed fraction)', pwr: '650 pcm', rbmk: '480 pcm (plutonium makes fewer delayed neutrons)' },
      { topic: 'Short-period protection', pwr: 'Startup-rate alarm above 1 DPM; power-range trips', rbmk: 'AZ-5 on a period shorter than 20 s' },
      { topic: 'Approach to criticality', pwr: 'Rod banks and boron dilution, with the 1/M plot', rbmk: 'Rod groups by hand, with the start-up range and period' },
    ],
    bridges: [
      { id: 'b3-pwr', plant: 'pwr', tutorial: 'tut-startup', screen: 'reactor', label: 'Unit 1: approach to criticality (tutorial)', text: 'The Unit 1 start-up tutorial: withdraw the banks in steps, watch subcritical multiplication on the source range, plot 1/M, and go critical on a one-minute period. Done when the tutorial is complete.' },
      { id: 'b3-rbmk', plant: 'rbmk', tutorial: 'tut-startup', screen: 'reactor', label: 'Unit 2: start-up (tutorial)', text: 'The Unit 2 start-up tutorial: the same approach with rod groups, watching the period. Done when the tutorial is complete.' },
    ],
  },
  ...(
    [
      [4, 'control', 'Control: rods, boron and margins', 'How do operators hold a reactor exactly critical, and how much margin do they keep?'],
      [5, 'feedback', 'Feedback: how the core answers back', 'What does the core do by itself when its power or temperature changes?'],
      [6, 'heat', 'Taking the heat away', 'How is the heat carried out of the fuel, and what limits it?'],
      [7, 'grid', 'From steam to the grid', 'How does heat become electricity, and how does a unit follow the grid?'],
      [8, 'poisons', 'Poisons: xenon and samarium', 'Why does a reactor fight back after a power change or a shutdown?'],
      [9, 'decay', 'Decay heat', 'Why does a shut-down reactor still need cooling?'],
      [10, 'safety', 'Safety: defence in depth, and 1986', 'How are the barriers kept, and what went wrong at Unit 4?'],
      [11, 'operator', 'At the controls', 'How does an operator run a plant, from a full shift to the final check?'],
    ] as const
  ).map(([number, id, title, question]) => ({ id, number, title, question, summary: '', coming: true, cards: [], checks: [], compare: [], bridges: [] }) satisfies Chapter),
];

export const chapterById = (id: string) => CHAPTERS.find((c) => c.id === id);
