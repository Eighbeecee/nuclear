/**
 * Reactor school chapters (C5): eleven chapters, the eleventh with the
 * course's final check; chapter 12 (C6) is fusion, for Unit 3.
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
      { id: 'b2-rbmk', plant: 'rbmk', screen: 'reactor', core: 'both', focus: ['RX.RHO.VOID', 'CORE.VOID.AVG'], label: 'Unit 2: the void reactivity, both cores', text: 'Open Unit 2 with the upgraded core and read the void reactivity at power on the Reactor screen. Then open it with the 1986 core and read it again: same steam, more reactivity.' },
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
  {
    id: 'control',
    number: 4,
    title: 'Control: rods, boron and margins',
    short: 'Control',
    question: 'How do operators hold a reactor exactly critical, and how much margin do they keep?',
    summary: 'Excess reactivity, control rods and their worth, soluble boron, and the margins that keep a reactor safe to stop.',
    bench: 'rods',
    cards: [
      {
        title: 'More fuel than it needs',
        text: `A reactor is loaded with enough fuel to run for a year or more. Fresh, that fuel could make k well above 1: the core has *excess reactivity*, several thousand pcm of it.

To hold the reactor exactly critical, something must soak up that excess, and give it back little by little as the fuel burns. That is *control*: putting absorbers into the core (boron, cadmium, hafnium) and taking them out.`,
      },
      {
        title: 'Control rods and their worth',
        diagram: 'rodworth',
        text: `A control rod is a column of absorber that moves into the core. Its *worth* is the reactivity it takes away.

A rod's worth is not even along its travel. Neutrons are most plentiful in the middle of the core, so the middle of the rod's travel is worth the most. Near the top and bottom it hardly matters. The worth against insertion is an *S-curve*.

Operators read two things from it: the *integral* worth (all the reactivity of the rod inserted so far) and the *differential* worth (what the next step of insertion is worth).`,
        deeper: `With a cosine-shaped flux along the core, a rod inserted a fraction f of the height has worth
W(f) = W_total · (f − sin(2πf) / 2π),
and the differential worth is dW/df = W_total · (1 − cos 2πf), largest at f = ½.`,
      },
      {
        title: 'Soluble boron: Unit 1',
        text: `Unit 1 also dissolves *boric acid* in its cooling water. Boron-10 is a strong neutron absorber, and in the water it reaches every part of the core evenly.

- Each ppm of boron is worth about −10 pcm here.
- At the start of a fuel cycle the water holds well over a thousand ppm. It is diluted step by step as the fuel burns, to near zero at the end.
- Changing boron is slow (minutes to hours, through the chemical and volume control system), so it handles the slow changes: fuel burn-up and xenon.

The rods handle the quick changes and the trip. Unit 1 has two *shutdown banks*, kept fully out and ready, and four *control banks* that move in an overlapping sequence.`,
      },
      {
        title: 'Rods only: Unit 2',
        text: `Unit 2 has no boron. Its 211 rods do all the work:

- manual rods (RR), set by the operator;
- automatic regulators (AR and LAR), which hold power, zone by zone;
- short absorbers from below (USP), to shape the power along the core's height;
- emergency rods (AZ), for shutdown.

A core 12 metres across behaves like several loosely joined reactors, so the rods must also hold the power *even* across it. Holding a reactor critical with rods alone means that, at any moment, a good number of them must be partly in the core.`,
      },
      {
        title: 'Margins',
        text: `Control is also about what is kept in hand.

- **Unit 1** keeps a *shutdown margin*: how far below critical the core would be with every rod in, even assuming the most valuable rod stuck out. It must stay above a limit at all times, and boron is adjusted to keep it.
- **Unit 2** keeps an *operating reactivity margin* (ORM): the reactivity of the rods that are in the core, counted as an equivalent number of fully inserted manual rods. The limit is 30 rods in the upgraded core, and was 15 in 1986.

The ORM matters twice over. Those rods are what AZ-5 can add most quickly, because they start in the core. And absorber near the fuel channels weakens the positive void effect (chapter 2). On the night of the accident the ORM had fallen to about half its limit.`,
        deeper: `On the bench: net reactivity = excess − rod worth − boron worth. With the bank half in (500 pcm) and no other change, critical boron = (4000 − 500) / 10 = 350 ppm. Shutdown margin with every rod in (7000 pcm in Unit 1) = 7000 + 10 · ppm − 4000.`,
      },
    ],
    checks: [
      { id: 'c4-middle', kind: 'choice', text: 'Why is a control rod worth most in the middle of its travel?', options: ['It moves faster there', 'That is where the neutrons are most plentiful', 'The absorber is thicker in the middle'], answer: 1, explain: 'Worth follows the neutron population, which peaks in the middle of the core.' },
      { id: 'c4-boron', kind: 'number', text: 'On the bench core (4000 pcm excess, −10 pcm/ppm), what boron makes it critical with bank D half in (500 pcm)?', answer: 350, tolerance: 5, unit: 'ppm', explain: '(4000 − 500) / 10 = 350 ppm.' },
      {
        id: 'c4-crit',
        kind: 'bench',
        text: 'On the bench: make the core critical (within ±25 pcm) with bank D between 40 % and 60 % inserted, and hold it.',
        check: { all: [{ tag: 'RODS.CRIT', op: '==', value: true }, { tag: 'RODS.INSERT', op: '>=', value: 40 }, { tag: 'RODS.INSERT', op: '<=', value: 60 }] },
        hold: 3,
        explain: 'Boron sets the coarse balance; the bank, near the middle of its travel where its worth is greatest, trims it.',
      },
      { id: 'c4-orm', kind: 'choice', text: 'Unit 2’s ORM falls below its limit. What has been lost?', options: ['Fuel for the rest of the cycle', 'Rods already in the core: quick shutdown reactivity, and the absorber that tames the void effect', 'Boron'], answer: 1, explain: 'The ORM counts the rods in the core: they are both the fastest shutdown and a brake on the positive void effect.' },
    ],
    compare: [
      { topic: 'Reactivity control', pwr: 'Rods for fast changes, soluble boron for slow ones', rbmk: 'Rods only: manual, automatic regulators, short absorbers, emergency' },
      { topic: 'Shutdown', pwr: 'Every rod drops in by gravity in a couple of seconds', rbmk: 'AZ-5 drives every rod in: about 12 s (upgraded), 18 s (1986)' },
      { topic: 'Margin kept', pwr: 'Shutdown margin (subcritical with every rod in)', rbmk: 'Operating reactivity margin: 30 rods (15 in 1986)' },
    ],
    bridges: [
      { id: 'b4-pwr', plant: 'pwr', screen: 'reactor', focus: ['RX.RHO.RODS', 'RX.RHO.BORON'], label: 'Unit 1: rods and boron in the balance', text: 'On Unit 1’s Reactor screen, find the rods’ and the boron’s parts of the reactivity balance, and the bank positions. Withdraw a control bank a few steps and watch its worth change.' },
      { id: 'b4-rbmk', plant: 'rbmk', tutorial: 'tut-orm', label: 'Unit 2: the ORM (tutorial)', text: 'The Unit 2 ORM tutorial: how the margin is measured, and why it falls after a power reduction. Done when the tutorial is complete.' },
    ],
  },
  {
    id: 'feedback',
    number: 5,
    title: 'Feedback: how the core answers back',
    short: 'Feedback',
    question: 'What does the core do by itself when its power or temperature changes?',
    summary: 'Doppler, moderator and void feedback, the power coefficient, and why a positive one needs holding.',
    bench: 'feedback',
    cards: [
      {
        title: 'The core answers back',
        text: `Change a core's power and its temperatures change: the fuel, the water, the amount of steam. Each of those changes the reactivity in turn. That is *feedback*.

A *reactivity coefficient* says how much: pcm per kelvin of fuel temperature, per kelvin of water, per % of steam, or, adding everything up, pcm per % of power, the *power coefficient*.

Negative feedback opposes a change; positive feedback amplifies it. Which one a reactor has decides its character more than anything else.`,
        deeper: `A power coefficient α_P (pcm per % power) after a step of reactivity ρ: if α_P < 0 the power settles at ΔP = −ρ / α_P above where it started. If α_P > 0 there is no new balance: the power keeps rising until something (a regulator, a trip) stops it.`,
      },
      {
        title: 'Doppler: the fuel’s own brake',
        text: `When fuel heats up, its uranium-238 atoms jiggle faster. That smears out the narrow energies at which U-238 catches neutrons (the *resonances*), so more neutrons are caught on their way to being slowed down, and reactivity falls.

This *Doppler* effect is negative in both units and acts within a second or two: as fast as the fuel heats. It is the first thing that holds a power surge, in any thermal reactor.`,
      },
      {
        title: 'Water: Unit 1 corrects itself',
        text: `In Unit 1 the water is the moderator. Warmer water is less dense and moderates less: the *moderator temperature coefficient* is negative, typically −10 to −40 pcm per kelvin. Steam, if it appeared, would be strongly negative (chapter 2).

So Unit 1 follows its turbine by itself. Take more steam and the water returning to the core is cooler; cooler water adds reactivity; power rises to match. Let the water heat up and power falls back. Its power coefficient is negative at every power.`,
      },
      {
        title: 'Steam: Unit 2',
        text: `In Unit 2 more power makes more steam, and steam *adds* reactivity (chapter 2). Doppler and the hotter fuel push the other way. Which wins depends on the core and on the power:

- In the **upgraded core** the void effect is small; the power coefficient is negative, about −6 pcm per %.
- In the **1986 core** at full power Doppler just won (about −2 pcm per %). But at low power, with little steam and the fuel cool, the void effect won: about +1 to +2 pcm per % between 5 % and 60 % power. The less absorber in the core (a low ORM), the larger the void effect.`,
      },
      {
        title: 'Holding a positive coefficient',
        text: `A reactor with a positive power coefficient has no natural balance. Any small rise in power makes more steam, which raises the power further. Its regulators must catch every wander, and its operators must not let it run where that is hard: at low power, with few rods in.

On the bench, three cores start at the same power and get the same small step of reactivity. Unit 1 settles a little higher; the upgraded core settles higher still; at low power the 1986 core keeps climbing until its protection trips it. That is the root of chapter 10's story.`,
      },
    ],
    checks: [
      { id: 'c5-doppler', kind: 'choice', text: 'The Doppler coefficient is…', options: ['negative in Unit 1, positive in Unit 2', 'negative in both units', 'positive in both units'], answer: 1, explain: 'Hotter fuel catches more neutrons in U-238 resonances: negative, in any uranium-fuelled thermal reactor.' },
      { id: 'c5-settle', kind: 'number', text: 'A core with a power coefficient of −10 pcm per % gets +30 pcm. How many % does its power rise before it settles?', answer: 3, tolerance: 0.1, unit: '%', explain: 'ΔP = −ρ / α_P = 30 / 10 = 3 %.' },
      {
        id: 'c5-trip',
        kind: 'bench',
        text: 'On the bench, start at 20 % power and add a +20 pcm step. Watch the three cores until one of them trips.',
        check: { all: [{ tag: 'FB.U286.TRIP', op: '==', value: true }, { tag: 'FB.P0', op: '==', value: 20 }] },
        explain: 'At low power the 1986 core’s power coefficient is positive: the power keeps rising until its protection trips it. The other two settle.',
      },
      { id: 'c5-lowpower', kind: 'choice', text: 'Why was low power the dangerous place for the 1986 core?', options: ['The pumps were slow', 'There its power coefficient was positive, and more so with few rods in', 'The turbine was disconnected'], answer: 1, explain: 'At low power the void effect beat Doppler, and a low ORM made the void effect larger still.' },
    ],
    compare: [
      { topic: 'Doppler', pwr: 'Negative, fast', rbmk: 'Negative, fast' },
      { topic: 'Water and steam', pwr: 'Warmer water and steam take reactivity away', rbmk: 'Steam adds reactivity (positive void effect)' },
      { topic: 'Power coefficient', pwr: 'Strongly negative at every power', rbmk: 'Upgraded core about −6 pcm/%; 1986 core about +2 pcm/% at low power, −2 at full' },
    ],
    bridges: [
      { id: 'b5-rbmk', plant: 'rbmk', screen: 'reactor', core: 'both', focus: ['RX.RHO.VOID', 'RX.RHO.DOPPLER', 'CORE.DESIGN'], label: 'Unit 2: void and Doppler, both cores', text: 'Open Unit 2 with each core and read the void and Doppler parts of the reactivity on the Reactor screen. Restart the 1986 core at low power and watch how hard the regulators work to hold it.' },
      { id: 'b5-pwr', plant: 'pwr', screen: 'reactor', focus: ['RX.MTC', 'RX.DTC'], label: 'Unit 1: its coefficients', text: 'On Unit 1’s Reactor screen, read the moderator temperature and Doppler coefficients. Change the turbine load a little and watch the reactor follow without touching the rods.' },
    ],
  },
  {
    id: 'heat',
    number: 6,
    title: 'Taking the heat away',
    short: 'Heat removal',
    question: 'How is the heat carried out of the fuel, and what limits it?',
    summary: 'From fuel centre to coolant; pressurised and boiling coolant; subcooling and steam quality; the boiling crisis; flow and natural circulation.',
    bench: 'channel',
    cards: [
      {
        title: 'From the fuel to the water',
        text: `The heat is made inside the fuel pellets. It must cross the pellet, a thin gas gap and the zirconium-alloy *cladding* before the water can carry it away. Each step costs temperature:

- the fuel centre runs at around 1000 °C, hotter in the hottest rods;
- the cladding surface sits only a few tens of degrees above the water;
- the water is near 300 °C.

Two limits follow: the fuel centre must stay well below its melting point (about 2800 °C), and the cladding must stay cool enough to stay strong and gas-tight.`,
        deeper: `Coolant heat balance: Q = ṁ · Δh, so the enthalpy rise along a channel Δh = Q/ṁ grows with power and falls with flow. Fuel temperature rise is roughly proportional to the linear heat rate (kW per metre of rod).`,
      },
      {
        title: 'Pressurised: Unit 1',
        text: `Unit 1 keeps its water at 15.5 MPa, about 150 times atmospheric pressure. At that pressure water boils only at 345 °C. The coolant enters the core at about 292 °C and leaves at about 324 °C, still well short of boiling.

The gap between the water's temperature and its boiling point is the *subcooling margin*, one of the first things a Unit 1 operator checks. The steam is made elsewhere, in the steam generators, from a second water circuit.`,
      },
      {
        title: 'Boiling: Unit 2',
        text: `Unit 2 runs at 7 MPa, where water boils at 286 °C. Water enters each channel at about 270 °C and boils on the way up: by the top, around 14 % of it by mass is steam (the *steam quality*). Drums above the core separate the steam, which goes straight to the turbines.

Boiling carries a great deal of heat per kilogram (the latent heat), which is why a boiling reactor needs less flow for the same power, and why its steam quality, not its temperature, measures how hard a channel is working.`,
      },
      {
        title: 'The boiling crisis',
        text: `Boiling on the cladding is good for heat transfer, up to a point. Past a *critical heat flux* the bubbles merge into a film of vapour that insulates the surface, and the cladding temperature jumps by hundreds of degrees in seconds.

- In a pressurised core it is called *departure from nucleate boiling* (DNB).
- In a boiling channel the liquid film on the wall dries out: *dryout*.

Both units are run with a margin to it, which shrinks with more power, less flow, less subcooling or more steam. The bench shows a simple version of that margin: keep it above 1.`,
        deeper: `The bench's margin is illustrative: nominal margin × √flow × (subcooling factor) × (1 − quality/critical quality) ÷ power, scaled to 1.9 for Unit 1 and 1.5 for Unit 2 at nominal conditions. Real plants use measured correlations for their fuel.`,
      },
      {
        title: 'Flow, and natural circulation',
        text: `Pumps drive the flow: two reactor coolant pumps in Unit 1 (one per loop), eight main circulation pumps (six running, two on standby) in Unit 2. Lose flow at power and the margin to the boiling crisis collapses within seconds, which is why both units are protected against losing flow at power: Unit 1 trips, Unit 2 cuts its power.

With the pumps stopped, water still moves: hot water rising from the core and cooler water falling back drive *natural circulation*. Both plants are built with their heat sinks (steam generators, drums) above the core so that natural circulation can carry away the decay heat after shutdown (chapter 9).`,
      },
    ],
    checks: [
      { id: 'c6-subcool', kind: 'number', text: 'At 15.5 MPa water boils at 345 °C. Unit 1’s coolant leaves the core at 324 °C. What is the subcooling margin?', answer: 21, tolerance: 1, unit: 'K', explain: '345 − 324 = 21 K below boiling.' },
      { id: 'c6-margin', kind: 'choice', text: 'Which raises the margin to the boiling crisis?', options: ['More power', 'Less flow', 'More flow'], answer: 2, explain: 'More flow carries the heat away with less temperature rise and less steam: the margin grows.' },
      {
        id: 'c6-dryout',
        kind: 'bench',
        text: 'On the bench, choose Unit 2’s channel at 100 % power and lower the flow until the channel dries out.',
        check: { all: [{ tag: 'CH.CRISIS', op: '==', value: true }, { tag: 'CH.TSAT', op: '<', value: 300 }, { tag: 'CH.POWER', op: '>=', value: 99 }, { tag: 'CH.POWER', op: '<=', value: 101 }] },
        explain: 'Around 70 % flow the steam quality passes 23 % and the margin falls below 1: the cladding temperature leaps. This is why losing circulation pumps at power matters so much.',
      },
      { id: 'c6-pressure', kind: 'choice', text: 'Why does Unit 1’s coolant not boil in the core?', options: ['It flows too fast', 'At 15.5 MPa its boiling point (345 °C) is above the coolant temperature', 'Boron stops it boiling'], answer: 1, explain: 'High pressure raises the boiling point above the core outlet temperature.' },
    ],
    compare: [
      { topic: 'Pressure and temperatures', pwr: '15.5 MPa; 292 °C in, 324 °C out; boils at 345 °C', rbmk: '7 MPa; 270 °C in; boils at 286 °C; about 14 % steam out' },
      { topic: 'Where the steam is made', pwr: 'In steam generators, from a second circuit', rbmk: 'In the core; separated in drums; straight to the turbines' },
      { topic: 'Heat-transfer limit', pwr: 'Departure from nucleate boiling (DNB)', rbmk: 'Dryout of the channel wall' },
    ],
    bridges: [
      { id: 'b6-pwr', plant: 'pwr', screen: 'primary', focus: ['CORE.SUBCOOLING'], label: 'Unit 1: the subcooling margin', text: 'On Unit 1’s Primary screen, find the core exit subcooling margin. Lower the pressurizer pressure setpoint a little and watch the margin shrink.' },
      { id: 'b6-rbmk', plant: 'rbmk', screen: 'circulation', focus: ['LOOP.1.QUALITY', 'LOOP.1.FLOW'], label: 'Unit 2: steam quality and flow', text: 'On Unit 2’s Circulation screen, read the outlet steam quality and the loop flow. Close one pump’s flow valve a little and watch the quality rise.' },
    ],
  },
  {
    id: 'grid',
    number: 7,
    title: 'From steam to the grid',
    short: 'To the grid',
    question: 'How does heat become electricity, and how does a unit follow the grid?',
    summary: 'The steam cycle, efficiency, the grid’s frequency, governors and droop, and following load.',
    bench: 'droop',
    cards: [
      {
        title: 'Heat into work',
        text: `A nuclear plant is a steam plant: the reactor is its boiler. Steam spins a turbine, the turbine turns a generator, and the spent steam is condensed back to water in a *condenser*, cooled by a river, the sea or cooling towers, and pumped back to be heated again.

- **Unit 1** makes its steam in two steam generators, at about 6.8 MPa, from a second water circuit that never touches the core.
- **Unit 2** sends steam from its drums straight to two turbines (a *direct cycle*), so its turbine hall is part of the radioactive circuit.`,
      },
      {
        title: 'Why only a third',
        text: `Unit 1 makes about 996 MW of electricity from 3000 MW of heat: an *efficiency* of about 33 %. Unit 2 makes about 971 MW from 3200 MW, about 30 %. The rest, around two thirds, leaves through the condenser as warm water.

This is not waste through carelessness. A heat engine can only turn part of its heat into work, and the cooler its steam compared with its condenser, the smaller that part. Water-cooled reactors make relatively cool steam (under 300 °C), so their efficiency is lower than a coal or gas plant's.`,
        deeper: `The upper limit is the Carnot efficiency, 1 − T_cold/T_hot in kelvin. With steam at about 285 °C (558 K) and a condenser at about 35 °C (308 K): 1 − 308/558 ≈ 45 %. Real cycles reach about three quarters of that.`,
      },
      {
        title: 'One machine the size of a country',
        text: `Every generator on a grid turns in step, at the grid's *frequency*: 50 Hz in Europe and most of Asia, 60 Hz in the Americas. That is why Unit 1's turbine turns at 1800 rpm and Unit 2's at 3000 rpm: each is matched to its grid.

If customers suddenly use more power than the generators make, the difference is drawn from the spinning machines themselves. They slow down, and the frequency falls. Frequency is the grid's balance meter, read everywhere at once.`,
      },
      {
        title: 'Governors and droop',
        diagram: 'droop',
        text: `Each turbine's *governor* answers a frequency change by opening or closing its steam valves. With a *droop* of 5 %, a 5 % fall in frequency (2.5 Hz at 50 Hz) would open the valves by the unit's whole rating; a 0.1 Hz fall opens them by 4 %.

Every unit with a governor shares the load change in proportion to its size, within seconds. The frequency then settles a little low. The grid's control centre (this chapter's bridge) brings it back by raising the units' setpoints: this is *automatic generation control*.

In the real plants, Unit 1's governor does this. Unit 2 usually runs its turbines on *pressure* control (the turbines take whatever steam the reactor makes), so it hardly answers frequency at all. The bench gives both units a governor to show the principle.`,
        deeper: `In steady state a load step ΔP is shared by the governors (Σ rating/R) and the load's own damping (D · load):
Δf/f₀ = −ΔP / (Σ Pᵣ/R + D · P_L).
On the bench, +100 MW with 5 % droop settles about 0.12 Hz low; with no governors it would sag over 2 Hz.`,
      },
      {
        title: 'Following the load, reactor and all',
        text: `A turbine that takes more steam needs a reactor that makes more heat.

- **Unit 1** follows by itself: more steam cools the water returning to the core; the negative moderator coefficient adds reactivity; the rods trim the average temperature back to its programme.
- **Unit 2** is driven the other way round: the operator (or the regulator) raises the reactor power setpoint, and the turbines take the extra steam to hold the pressure.

Either way, each MW of electricity needs about three MW of heat from the core.`,
      },
    ],
    checks: [
      { id: 'c7-eff', kind: 'number', text: 'Unit 1 makes 996 MW of electricity from 3000 MW of heat. What is its efficiency, in %?', answer: 33.2, tolerance: 0.5, unit: '%', explain: '996 / 3000 = 0.332, about 33 %.' },
      { id: 'c7-freq', kind: 'choice', text: 'Customers suddenly use more power than the generators make. What happens first?', options: ['The voltage rises', 'The machines slow down and the frequency falls', 'Nothing until a dispatcher acts'], answer: 1, explain: 'The difference comes from the spinning machines’ energy, so they slow: frequency falls.' },
      {
        id: 'c7-droop',
        kind: 'bench',
        text: 'On the bench, with 5 % droop, add 100 MW of load and let the frequency settle.',
        check: { all: [{ tag: 'CY.DROOPV', op: '==', value: 5 }, { tag: 'CY.LOAD', op: '>=', value: 1670 }, { tag: 'CY.DEV', op: '<=', value: -0.1 }, { tag: 'CY.DEV', op: '>=', value: -0.14 }] },
        hold: 5,
        explain: 'About 0.12 Hz low: both governors share the 100 MW. Now set droop to Off and start again: without governors only the load’s own damping holds it, over 2 Hz down.',
      },
      { id: 'c7-droopdef', kind: 'choice', text: 'A unit has 5 % droop. The frequency falls by 1 %. Its governor raises output by…', options: ['1 % of its rating', '5 % of its rating', '20 % of its rating'], answer: 2, explain: 'A 5 % fall would mean 100 %; a 1 % fall is a fifth of that: 20 %.' },
    ],
    compare: [
      { topic: 'Steam', pwr: 'Made in steam generators from a second circuit (about 6.8 MPa)', rbmk: 'Made in the core, separated in drums, sent straight to the turbines' },
      { topic: 'Turbines and grid', pwr: 'One turbine, 1800 rpm, 60 Hz', rbmk: 'Two turbines, 3000 rpm, 50 Hz' },
      { topic: 'Efficiency', pwr: 'About 33 %', rbmk: 'About 30 %' },
      { topic: 'Answer to frequency', pwr: 'Turbine governor with droop; the reactor follows', rbmk: 'Turbines usually on pressure control: little direct answer' },
    ],
    bridges: [
      { id: 'b7-grid', plant: 'grid', tutorial: 'dispatcher-basics', label: 'The grid: the dispatcher’s job (tutorial)', text: 'The grid control centre’s tutorial: both units on one grid, with frequency, governors, AGC and orders to the units. Done when the tutorial is complete.' },
      { id: 'b7-pwr', plant: 'pwr', screen: 'secondary', focus: ['GEN.MWE'], label: 'Unit 1: load and the reactor', text: 'On Unit 1’s Secondary screen, change the turbine load setpoint by 50 MW and watch the reactor follow on its own.' },
    ],
  },
  {
    id: 'poisons',
    number: 8,
    title: 'Poisons: xenon and samarium',
    short: 'Xenon',
    question: 'Why does a reactor fight back after a power change or a shutdown?',
    summary: 'Fission products that absorb neutrons; xenon after a power change; the iodine pit; samarium; xenon across a large core.',
    bench: 'xenon',
    cards: [
      {
        title: 'Ash that absorbs neutrons',
        text: `Fission leaves fragments behind, hundreds of different nuclei. A few of them are fierce neutron absorbers, and as they build up in the fuel they take reactivity away. Two matter to an operator: *xenon-135* and *samarium-149*.

Xenon-135 is the strongest absorber known: a neutron passing near it is millions of times more likely to be caught than by uranium-238. At full power it holds about 2700 pcm of Unit 1's reactivity.`,
      },
      {
        title: 'Where xenon comes from, and where it goes',
        diagram: 'xenon',
        text: `Very little xenon comes straight from fission. Most comes from *iodine-135*, which fission makes plentifully and which decays into xenon with a half-life of about 6.6 hours.

Xenon is removed two ways: it decays itself (half-life about 9.2 hours), and at power it is *burned*, turned into harmless xenon-136 by catching a neutron. At full power the burning dominates.

So xenon's level is a race between iodine feeding it and neutrons burning it. Change the power, and the race takes hours to settle.`,
        deeper: `dI/dt = γ_I F − λ_I I
dXe/dt = γ_Xe F + λ_I I − λ_Xe Xe − σφ F Xe
with F the fission rate, λ the decay constants (I: 6.6 h, Xe: 9.2 h half-lives) and σφ the burn-out rate at full power. The bench uses Unit 1's own equations and data.`,
      },
      {
        title: 'After a shutdown: the iodine pit',
        text: `Shut the reactor down and the burning stops at once, but the iodine already made keeps decaying into xenon for hours. Xenon climbs to a peak around 8 to 11 hours after a shutdown from full power, at about twice its operating level, then decays away over two or three days.

If the extra xenon is more than the reactivity the operators have in hand, the reactor *cannot be restarted* until it decays: the *iodine pit* (or xenon dead time). It is worst late in a fuel cycle, when little excess is left.

Restart early, before the peak, and the climbing xenon must be chased with rods or boron as power comes up.`,
      },
      {
        title: 'After a power cut: the ORM falls',
        text: `Lower the power and the same happens, more gently: less burning, so xenon rises for several hours before settling at its new, lower level. The operators must withdraw rods (or dilute boron) to hold power while it rises.

In Unit 2 that withdrawal comes straight out of the *operating reactivity margin* (chapter 4). On 25 April 1986 the reactor was held at half power for about nine hours, then lowered further for the test. Xenon built up, the operators pulled rods to fight it, and the ORM fell far below its limit: the core was left with few rods in, a strong positive void effect, and little to stop it.`,
      },
      {
        title: 'Samarium, and xenon across a big core',
        text: `*Samarium-149* comes from promethium-149 (half-life about 53 hours), and it is stable: it is only removed by burning at power. It settles at a level that does not depend on the power. After a shutdown it rises by a few hundred pcm and stays there until the reactor runs again.

Xenon can also move *around* a large core. If one region runs a little hotter, it burns its xenon faster, which makes it hotter still, while the cooler region gathers xenon. The power can slosh from end to end over a day or so: a *xenon oscillation*. Unit 1 watches it along the core's height (axial offset). Unit 2, 12 metres across, watches it zone by zone, and its local regulators hold it.`,
      },
    ],
    checks: [
      { id: 'c8-why', kind: 'choice', text: 'Why does xenon rise after a shutdown?', options: ['Fission makes more of it at low power', 'Iodine keeps decaying into it, and nothing burns it any more', 'The coolant cools down'], answer: 1, explain: 'Iodine-135 made at power keeps feeding xenon, and without neutrons nothing burns it.' },
      { id: 'c8-peak', kind: 'choice', text: 'About when does xenon peak after a shutdown from full power?', options: ['Within an hour', 'About 8 to 11 hours later', 'After a week'], answer: 1, explain: 'Iodine (6.6 h) feeds xenon faster than it decays (9.2 h) for most of a day; the peak comes around 8–11 hours.' },
      {
        id: 'c8-pit',
        kind: 'bench',
        text: 'On the bench, start steady at full power, then shut the reactor down (power 0 %) and run the clock until a restart is no longer possible.',
        check: { all: [{ tag: 'XE.CANSTART', op: '==', value: false }, { tag: 'XE.POWER', op: '==', value: 0 }] },
        explain: 'A few hours after the shutdown the extra xenon outweighs the reactivity in hand: the iodine pit. Keep the clock running: it opens again after half a day or so.',
      },
      { id: 'c8-orm', kind: 'choice', text: 'Unit 2’s power is lowered and held there. What happens to its ORM over the next hours?', options: ['It rises, as xenon burns away', 'It falls, as rods are withdrawn to fight the rising xenon', 'It does not change'], answer: 1, explain: 'Xenon rises after a power cut; holding power means pulling rods, which is the margin.' },
    ],
    compare: [
      { topic: 'Xenon at full power', pwr: 'About 2700 pcm', rbmk: 'Several thousand pcm; read through the ORM' },
      { topic: 'Fighting xenon', pwr: 'Boron dilution and rods', rbmk: 'Rods only: the ORM falls' },
      { topic: 'Xenon moving in the core', pwr: 'Axial oscillations; axial offset kept in a band', rbmk: 'Zone-to-zone oscillations; local automatic regulators' },
    ],
    bridges: [
      { id: 'b8-rbmk', plant: 'rbmk', tutorial: 'tut-orm', label: 'Unit 2: xenon and the ORM (tutorial)', text: 'The Unit 2 ORM tutorial: lower the power and watch the margin fall as xenon builds. Done when the tutorial is complete.' },
      { id: 'b8-pwr', plant: 'pwr', screen: 'reactor', focus: ['RX.RHO.XENON', 'RX.XENON.REL'], label: 'Unit 1: xenon in the balance', text: 'On Unit 1’s Reactor screen, find xenon in the reactivity balance. Lower the turbine load by a fifth, speed time up, and watch xenon rise for hours before it settles.' },
    ],
  },
  {
    id: 'decay',
    number: 9,
    title: 'Decay heat',
    short: 'Decay heat',
    question: 'Why does a shut-down reactor still need cooling?',
    summary: 'Radioactive fission products keep heating the fuel after shutdown: how much, for how long, and how both units remove it.',
    bench: 'decay',
    cards: [
      {
        title: 'The fire you cannot put out',
        text: `Stopping the chain reaction stops fission within seconds. It does not stop the heat.

The fission fragments are radioactive, and their decay releases energy, around 6 % of the reactor's power while it runs. After shutdown that *decay heat* carries on, falling as the short-lived fragments die away, but never stopping all at once.`,
      },
      {
        title: 'How much, and for how long',
        diagram: 'decay',
        text: `After a shutdown from long running at full power:

- after a minute, about 2.5 % of full power;
- after an hour, about 1 %;
- after a day, about 0.45 %;
- after a week, about 0.25 %.

That sounds small. But 1 % of Unit 1's 3000 MW is 30 MW an hour after shutdown: as much as ten thousand electric kettles, all switched on, in one pressure vessel.`,
        deeper: `The bench uses the plants' eight decay-heat groups, D = Σ aₖ e^(−λₖ t), fitted to the Way–Wigner curve P/P₀ ≈ 0.066 · t^(−0.2) for long operation. The groups are good to about a month; real decay heat continues for years at lower levels.`,
      },
      {
        title: 'Unit 1: where the heat goes',
        text: `In Unit 1 the decay heat goes to the steam generators, by forced or natural circulation.

- The steam is dumped to the condenser, or to the air through relief valves.
- The steam generators are kept fed by the *auxiliary feedwater* pumps.
- Once the plant is cooler and depressurised, the *residual heat removal* system takes over.

If the steam generators can no longer take the heat (chapter 10), the emergency procedures restore a *heat sink* before anything else.`,
      },
      {
        title: 'Unit 2: where the heat goes',
        text: `In Unit 2 the decay heat boils water in the channels as it does at power, but far less of it.

- The steam goes to the condenser through the BRU-K valves, or to the air through the BRU-A valves.
- The drums are kept fed, by the *emergency feed* pumps if the main ones are lost.
- Circulation carries on by the pumps or by natural circulation.

The *emergency core cooling* system can flood the channels directly. In both units the long-term goal is the same: cool, and keep cool, for days.`,
      },
      {
        title: 'When cooling is lost',
        text: `The serious accidents at water reactors have come from decay heat with nowhere to go. In 1979 at Three Mile Island a stuck relief valve let the coolant out while operators, misreading the plant, cut back the cooling water: much of the core melted. In 2011 at Fukushima Daiichi the reactors shut down safely in the earthquake, but the tsunami took away the power for cooling, and three cores melted in the days that followed.

The bench shows the scale: an hour after shutdown, Unit 1's decay heat would bring 250 tonnes of water from 60 °C to boiling in about 23 minutes, and boil it all away in about five hours. Every hour of cooling buys time: a week later the same water lasts about a day.`,
      },
    ],
    checks: [
      { id: 'c9-mw', kind: 'number', text: 'An hour after shutdown decay heat is about 1 % of full power. How many MW is that for Unit 1 (3000 MW)?', answer: 30, tolerance: 2, unit: 'MW', explain: '1 % of 3000 MW = 30 MW.' },
      { id: 'c9-why', kind: 'choice', text: 'Why can’t cooling stop when the chain reaction does?', options: ['The coolant stays hot', 'Radioactive fission products keep releasing heat', 'The control rods heat up'], answer: 1, explain: 'Decay heat from the fission products continues: about 1 % after an hour.' },
      {
        id: 'c9-day',
        kind: 'bench',
        text: 'On the bench, run the clock to one day after shutdown (set the clock to 1 s = 1 h).',
        check: { tag: 'DH.HOURS', op: '>=', value: 24 },
        explain: 'About 0.45 %: 13.5 MW in Unit 1, still enough to boil off 250 tonnes of water in about half a day.',
      },
      { id: 'c9-sink', kind: 'choice', text: 'Unit 1’s turbine has tripped. Where does the decay heat go?', options: ['Into the turbine', 'Steam generators fed by auxiliary feedwater, dumping steam to the condenser or the air', 'Nowhere: it is too small to matter'], answer: 1, explain: 'The steam generators remain the heat sink, fed by auxiliary feedwater, with the steam dumped.' },
    ],
    compare: [
      { topic: 'A minute after shutdown', pwr: 'About 77 MW (2.5 % of 3000)', rbmk: 'About 82 MW (2.5 % of 3200)' },
      { topic: 'Heat sink after a trip', pwr: 'Steam generators: auxiliary feedwater, steam dumps or relief valves', rbmk: 'Drums and channels: emergency feed, BRU-K or BRU-A' },
      { topic: 'Long term', pwr: 'Residual heat removal system', rbmk: 'Cooldown circuit; emergency core cooling if needed' },
    ],
    bridges: [
      { id: 'b9-pwr', plant: 'pwr', tutorial: 'tut-shutdown', label: 'Unit 1: shutdown and cooldown (tutorial)', text: 'The Unit 1 shutdown tutorial: bring the reactor down and keep removing the decay heat. Done when the tutorial is complete.' },
      { id: 'b9-rbmk', plant: 'rbmk', screen: 'reactor', focus: ['CORE.DECAY_HEAT.MW'], label: 'Unit 2: decay heat after a trip', text: 'On Unit 2, press AZ-5 at full power and watch the decay heat on the Reactor screen fall over the following hour, while emergency feed keeps the drums supplied.' },
    ],
  },
  {
    id: 'safety',
    number: 10,
    title: 'Safety: defence in depth, and 1986',
    short: 'Safety',
    question: 'How are the barriers kept, and what went wrong at Unit 4?',
    summary: 'The three safety functions, the barriers, the layers of defence in depth, trips and emergency cooling, and the night they all failed together.',
    cards: [
      {
        title: 'What must never escape',
        text: `Everything so far has been about making heat. Safety is about one thing: keeping the radioactivity that the heat leaves behind inside the plant. A core that has run for a year holds an enormous inventory of fission products, and their decay heat (chapter 9) never stops.

Three *fundamental safety functions* keep it in, on both units and every reactor:

- *Control the reactivity*: be able to shut the chain reaction down and keep it down.
- *Cool the fuel*: remove the heat, including the decay heat, at all times.
- *Confine the radioactivity*: keep the barriers between the fuel and the outside whole.

Every safety system on the two plants serves one of these three.`,
      },
      {
        title: 'The barriers',
        text: `Between the fission products and the outside stand barriers, one inside the other.

- *The fuel pellet* itself holds most of the fission products in its ceramic.
- *The cladding*, the metal tube around the pellets. Chapter 6’s boiling crisis threatens it.
- *The coolant boundary*. In Unit 1, the steel vessel and loops at 15.5 MPa. In Unit 2, some 1600 pressure tubes, the drums and the pipework.
- *The containment*. Unit 1 sits in a steel-lined concrete building, built to hold the steam of the worst pipe break. Unit 2 has sealed compartments around its lower pipework, but nothing over the reactor that could hold a large release.

A barrier lost is a barrier fewer. The aim is never to lose even the first.`,
      },
      {
        title: 'Defence in depth',
        text: `No single thing is trusted to keep the plant safe. Instead there are layers, each meant to work even if the one before has failed:

- *Prevent*: a sound design with margins, and operating rules that keep the plant inside them.
- *Control deviations*: alarms, regulators and limits (Unit 2’s ORM is one) that catch a drift early.
- *Safety systems*: automatic trips and emergency cooling, for when control is lost.
- *Mitigate*: the containment, for when the fuel is damaged anyway.
- *Emergency response*: sheltering and evacuating people outside, if all else fails.

The strength of the idea is that the layers are *independent*: one decision, one fault or one mistake should not be able to defeat more than one of them.`,
        deeper: `If three independent layers each fail one time in 100 when called upon, all three fail together one time in 100³ = 1 000 000. That multiplication only holds if the failures are independent. A *common cause*, such as one decision that weakens several layers at once, collapses the product back towards 1 in 100. That is what happened on 26 April 1986.`,
      },
      {
        title: 'Trips and setpoints',
        text: `The protection system watches the plant’s vital measurements and shuts the reactor down by itself when one crosses its *setpoint*: power too high, the period too short, pressure or level out of range, coolant flow lost. It is built to fail safe: lose its power, and the rods go in.

The two units shut down differently. Unit 1’s rods hang on electromagnets: cut the current, and they drop into the core by gravity in about two seconds. Unit 2’s rods are driven in by their motors on AZ-5. That took about 18 seconds in 1986, and 12 since the upgrades.

Some trips are not needed at every power, and are blocked by *permissives* as the plant starts up (Unit 1’s P-6 to P-11 on its Protection screen). Blocking a trip that *is* needed is another matter.`,
        deeper: `A setpoint sits short of the real safety limit by the sum of the instrument’s error, the overshoot during the trip’s own delay, and a margin. A trip that takes 12–18 s to bite, as AZ-5 does, needs a much wider gap than one that bites in 2 s.`,
      },
      {
        title: 'After a trip: emergency cooling and the critical safety functions',
        text: `Once the reactor is shut down, the decay heat still has to go somewhere. *Emergency core cooling* injects water if the coolant is being lost: Unit 1’s safety injection pumps and accumulators, Unit 2’s ECCS into the channel headers. Auxiliary or emergency feed keeps the heat sink supplied (chapter 9).

Unit 1’s operators then check the *critical safety functions* in a fixed order: subcriticality, core cooling, heat sink, coolant boundary integrity, containment, and inventory. Each shows green, yellow, orange or red, and a red one sends them straight to its own recovery procedure, whatever else is happening.`,
      },
      {
        title: 'Two answers to one question',
        text: `When something goes wrong, what does the reactor do by itself?

Unit 1 answers with physics. Its feedback is negative (chapter 5): more heat or more steam means less moderation and less power. Lose the flow, and the reactor’s power falls before any system acts.

Unit 2 in 1986 answered with rules and systems. Its void effect was positive, more so at low power and with few rods in. Its safety rested on keeping enough rods in the core (the ORM), and on the protection system acting in time. Both depended on people following the rules.

The upgrades moved Unit 2 towards Unit 1’s answer: more absorbers and richer fuel to shrink the void effect, a minimum margin of 30 rods, a faster AZ-5, and rods with no water below their displacers.`,
      },
      {
        title: 'April 1986, layer by layer',
        text: `The night of 25–26 April took away the layers one at a time.

- *Prevent*: the reactor ran at 200 MW instead of the test’s 700–1000, and below the 15-rod margin the rules required for shutting down.
- *Control deviations*: the margin was a computer printout, not an alarm, and the regulators were left to hold a reactor that was barely controllable.
- *Safety systems*: the trips on losing both turbines and on drum level were blocked, and emergency cooling isolated. AZ-5 itself, in that state, first added reactivity.
- *Mitigate*: there was no containment over the reactor.

The replay on Unit 2 (below) shows the last minute, with the 1986 core, as it happened. The test programme’s live checks (TEST-1986 on Unit 2’s Procedures screen) show which of its conditions held that night.`,
      },
    ],
    checks: [
      { id: 'c10-barrier', kind: 'choice', text: 'Which of these is not one of Unit 1’s barriers to the fission products?', options: ['The fuel cladding', 'The reactor coolant boundary', 'The control rods', 'The containment'], answer: 2, explain: 'The rods control reactivity; the barriers are the pellet, the cladding, the coolant boundary and the containment.' },
      { id: 'c10-layer', kind: 'choice', text: 'An automatic reactor trip belongs to which layer of defence in depth?', options: ['Prevention', 'Control of deviations', 'Safety systems', 'Emergency response'], answer: 2, explain: 'Trips and emergency cooling are the safety systems: for when control has been lost.' },
      { id: 'c10-independent', kind: 'number', text: 'Three independent layers each fail one time in 100. All three fail together one time in how many?', answer: 1000000, tolerance: 1, explain: '100 × 100 × 100 = 1 000 000, but only if they are truly independent.' },
      { id: 'c10-scram', kind: 'choice', text: 'Why did AZ-5 at first raise Unit 4’s power?', options: ['The rods jammed at the top', 'The graphite displacers pushed water out of the bottom of the channels before the absorber arrived', 'It was pressed too late'], answer: 1, explain: 'With nearly every rod at the top, the displacers removed water (an absorber) from the lower core, where the power was: the positive scram effect.' },
    ],
    compare: [
      { topic: 'Containment', pwr: 'A steel-lined concrete building around the vessel and loops', rbmk: 'Sealed compartments around the lower pipework; nothing over the reactor able to hold a large release' },
      { topic: 'Fast shutdown', pwr: 'Rods dropped by gravity in about 2 s', rbmk: 'AZ-5 drives the rods in: about 18 s in 1986, 12 s after the upgrades' },
      { topic: 'If cooling falters', pwr: 'Negative feedback: less moderation, power falls by itself', rbmk: 'Positive void effect: relies on the rods in the core and the protection system' },
      { topic: 'After a trip', pwr: 'Safety injection and accumulators; the six critical safety functions', rbmk: 'ECCS into the channel headers; emergency feed to the drums' },
    ],
    bridges: [
      { id: 'b10-replay', plant: 'rbmk', tutorial: 'replay-1986', label: 'Unit 2: 26 April 1986 (replay)', text: 'The last minute of Unit 4, replayed on Unit 2 with the 1986 core. The replay works the controls; a narration explains each moment as it is reached. Done when you reach its end.' },
      { id: 'b10-azupgrade', plant: 'rbmk', screen: 'reactor', core: 'both', focus: ['CORE.DESIGN', 'NI.POWER.PCT', 'ROD.ORM'], label: 'Unit 2: AZ-5 in both cores', text: 'Open Unit 2 with the upgraded core, restart at low power and press AZ-5: power falls from the first second. Then open it with the 1986 core and do the same, with its full margin: a brief rise, then down.' },
      { id: 'b10-csf', plant: 'pwr', screen: 'protection', focus: ['RPS.TRIPPED', 'RPS.TRIP_CAUSE'], label: 'Unit 1: a trip and the safety functions', text: 'On Unit 1’s Protection screen, trip the reactor by hand at power and read the first-out trip cause. Then open the Procedures screen and watch the six critical safety functions as the plant settles.' },
    ],
  },
  {
    id: 'operator',
    number: 11,
    title: 'At the controls',
    short: 'At the controls',
    question: 'How does an operator run a plant, from a first shift to the final check?',
    summary: 'Reading a board, alarms, procedures and placekeeping, three-way communication, a shift’s rhythm, a guided first shift on both units, and the course’s final check.',
    cards: [
      {
        title: 'Reading a board',
        text: `Each screen of both plants is a *board*: the indications and controls of one part of the plant, grouped as the plant is built. The Overview shows the whole plant at a glance; the others go deeper.

Good habits, on either unit:

- *Know what you expect before you act*, and look for it after. A control you moved should show its effect within seconds.
- *Read trends, not just numbers.* A value in range but moving the wrong way is the early warning.
- *Check one indication against another.* Rising power should show a positive period; a rising drum or pressurizer level should match more water in than out. An instrument can fail (an instructor can fail one on purpose); two that disagree are a clue.`,
      },
      {
        title: 'Alarms',
        text: `Alarms are the plant asking for attention. Both units rank them by priority, and band their tiles by colour.

- *Acknowledge* says you have seen it. It does not mean the problem has gone.
- After a trip, dozens of alarms come in together: the *first-out* alarm, marked 1st, tells you what tripped first. Read it before anything else.
- Alarms that follow from the first (a pump stopping after its bus is lost) are marked as *consequential*.
- An alarm you expect in the current mode, or one under repair, can be *shelved* for a while, so the ones that matter stand out.`,
      },
      {
        title: 'Procedures and placekeeping',
        text: `Nothing important is done from memory. Normal operations, abnormal events and emergencies each have their written *procedure*, on each unit’s Procedures screen.

- Work *one step at a time*, and mark each step as done: this is *placekeeping*, so that you and anyone joining you know exactly where you are.
- Each step says what to do and what you should *expect* to see. If you do not see it, follow the step’s *response not obtained* instead of improvising.
- *Decision* steps branch on the plant’s state; the live checks show whether their conditions hold.

The 1986 test programme (TEST-1986) is written as a procedure: its live checks show which of its own conditions were met that night.`,
      },
      {
        title: 'Three-way communication',
        text: `An order given out loud is a chance for a misunderstanding. Control rooms remove it with *three-way communication*:

- The supervisor: “Start main circulation pump 6.”
- The operator repeats it back: “Start main circulation pump 6.”
- The supervisor confirms: “That is correct.” Only then does the operator act.

Before a significant action, a second person *peer-checks*: the right control, on the right unit, in the right direction. In a shared session the crew’s desks and the supervisor’s station work the same way.`,
      },
      {
        title: 'A shift',
        text: `A shift starts with a *turnover*: walk the boards with the operator going off shift, read the log, the open alarms and the work in progress, and agree what the plant is doing and what it is about to do.

During the shift, decisions are *conservative*: when the plant does something you do not understand, put it in a safer state (less power, or shut down) and then find out why. Never press on to finish a task with the plant outside its limits. On 26 April 1986 the test was pressed on with the margin far below the rules’ minimum.

The shift ends as it began: a log written, and a turnover given.`,
      },
      {
        title: 'Your first shift',
        text: `The tutorials below are a guided first shift on each unit, in order: heat-up, start-up, raising power and putting the turbine on line, and shutting down. On Unit 2, the ORM tutorial follows. The grid control centre’s tutorial shows the shift from the dispatcher’s side.

Each tutorial works the real plant with its real controls; a panel beside the boards tells you what to do and why, and checks that it is done.

Then take the *final check* (its own tab): questions from every chapter, answered once each, and four plant tasks. Pass it, and the course is complete.`,
      },
    ],
    checks: [
      { id: 'c11-firstout', kind: 'choice', text: 'After a trip, dozens of alarms come in. Which do you read first?', options: ['The loudest', 'The first-out alarm: what tripped first', 'The most recent'], answer: 1, explain: 'The first-out alarm tells you the cause; the rest mostly follow from it.' },
      { id: 'c11-threeway', kind: 'choice', text: 'The supervisor orders: “Start pump 6.” What do you do first?', options: ['Start it', 'Repeat “Start pump 6” back, and wait for “That is correct”', 'Ask which loop it is on'], answer: 1, explain: 'Three-way communication: order, repeat back, confirm, then act.' },
      { id: 'c11-rno', kind: 'choice', text: 'A procedure step’s expected response is not obtained. You…', options: ['Skip to the next step', 'Follow the step’s response-not-obtained instructions', 'Start the procedure again'], answer: 1, explain: 'The response-not-obtained column is written for exactly this.' },
      { id: 'c11-conservative', kind: 'choice', text: 'Unit 2’s ORM has fallen below its limit, and you are not sure why. The conservative decision is to…', options: ['Carry on and look into it later', 'Reduce power and restore the margin, or shut down as the rules require', 'Withdraw rods to hold the power'], answer: 1, explain: 'Put the plant in a safer state first, then find out why.' },
    ],
    compare: [
      { topic: 'Shutdown rods', pwr: 'Rods in banks moved by the rod control system; dropped by gravity on a trip', rbmk: '211 rods: manual groups, regulators and shortened rods from below, driven in and out; AZ-5 drives them all in' },
      { topic: 'The numbers to watch', pwr: 'Tavg on its programme, pressurizer pressure and level, boron, subcooling margin', rbmk: 'The ORM, drum levels and pressure, the period, the coolant’s margin to boiling' },
      { topic: 'Procedures', pwr: 'Emergency procedures led by the critical safety functions (E-0 and its branches)', rbmk: 'Operating rules with hard limits, such as the minimum margin' },
    ],
    bridges: [
      { id: 'b11-pwr-heatup', plant: 'pwr', tutorial: 'tut-heatup', label: 'Unit 1, 1: heat-up', text: 'From cold shutdown to hot standby on pump heat.' },
      { id: 'b11-pwr-startup', plant: 'pwr', tutorial: 'tut-startup', label: 'Unit 1, 2: start-up', text: 'The approach to criticality.' },
      { id: 'b11-pwr-power', plant: 'pwr', tutorial: 'tut-power', label: 'Unit 1, 3: power ascension', text: 'Raising power and putting the turbine on line.' },
      { id: 'b11-pwr-shutdown', plant: 'pwr', tutorial: 'tut-shutdown', label: 'Unit 1, 4: shutdown', text: 'Back down to hot standby, removing the decay heat.' },
      { id: 'b11-rbmk-heatup', plant: 'rbmk', tutorial: 'tut-heatup', label: 'Unit 2, 1: heat-up', text: 'Circulation pumps and heat-up on pump heat.' },
      { id: 'b11-rbmk-startup', plant: 'rbmk', tutorial: 'tut-startup', label: 'Unit 2, 2: start-up', text: 'Rods out, critical, and minimum controllable power.' },
      { id: 'b11-rbmk-power', plant: 'rbmk', tutorial: 'tut-power', label: 'Unit 2, 3: power and a turbine', text: 'Raising power and putting a turbine on line.' },
      { id: 'b11-rbmk-shutdown', plant: 'rbmk', tutorial: 'tut-shutdown', label: 'Unit 2, 4: shutdown', text: 'Shutting down.' },
      { id: 'b11-rbmk-orm', plant: 'rbmk', tutorial: 'tut-orm', label: 'Unit 2, 5: the ORM', text: 'The margin, and xenon after a power cut.' },
      { id: 'b11-grid', plant: 'grid', tutorial: 'dispatcher-basics', label: 'The grid: the dispatcher', text: 'The same shift from the control centre.' },
    ],
    final: {
      taskPoints: 2,
      pass: 0.8,
      questions: [
        { id: 'f-k', kind: 'choice', text: 'A reactor’s power is rising steadily. Its k is…', options: ['less than 1', 'exactly 1', 'slightly more than 1'], answer: 2, explain: 'Rising power means each generation is larger than the last: k > 1.' },
        { id: 'f-mod', kind: 'choice', text: 'Why does Unit 1’s power fall if its coolant heats up or boils?', options: ['The water is its moderator: less dense water moderates less', 'Hot water absorbs more neutrons', 'The rods drop in'], answer: 0, explain: 'In Unit 1 the water is the moderator: less of it, less moderation, less reactivity.' },
        { id: 'f-dollars', kind: 'number', text: 'How many dollars is 325 pcm in Unit 1’s fuel (β = 650 pcm)?', answer: 0.5, tolerance: 0.02, unit: '$', explain: '325 / 650 = $0.50.' },
        { id: 'f-prompt', kind: 'choice', text: 'What changes when reactivity passes one dollar?', options: ['The reactor trips itself', 'The prompt neutrons alone keep the chain growing: power multiplies in fractions of a second', 'Nothing: it is just a unit'], answer: 1, explain: 'Above one dollar the reactor is prompt critical: the delayed neutrons no longer pace it.' },
        { id: 'f-boron', kind: 'number', text: 'A core has 4000 pcm of excess reactivity with every rod out. Boron is worth −10 pcm/ppm. What boron makes it just critical?', answer: 400, tolerance: 5, unit: 'ppm', explain: '4000 / 10 = 400 ppm.' },
        { id: 'f-follow', kind: 'choice', text: 'Unit 1 at power: the turbine takes more steam and the coolant cools. Without the rods moving, the reactor…', options: ['raises its power to match', 'lowers its power', 'trips'], answer: 0, explain: 'Cooler, denser water adds reactivity (negative temperature coefficient): power rises to match the load.' },
        { id: 'f-crisis', kind: 'choice', text: 'Losing coolant flow at full power first threatens…', options: ['the margin to the boiling crisis, and the cladding', 'the containment', 'the xenon balance'], answer: 0, explain: 'Less flow means more steam and a hotter channel: the margin to the boiling crisis falls first.' },
        { id: 'f-droop', kind: 'number', text: 'A 1000 MW unit with 5 % droop sees the frequency fall by 0.5 %. How many MW does its governor add?', answer: 100, tolerance: 2, unit: 'MW', explain: '0.5 % is a tenth of 5 %: a tenth of 1000 MW, 100 MW.' },
        { id: 'f-pit', kind: 'choice', text: 'Why can a reactor be unable to restart for hours after a trip?', options: ['Its decay heat is too high', 'Xenon builds up from iodine and swallows the spare reactivity', 'The rods are too hot to move'], answer: 1, explain: 'The iodine pit: xenon peaks 8–11 hours after a shutdown and can exceed the reserve.' },
        { id: 'f-decay', kind: 'number', text: 'A day after shutdown, decay heat is about 0.5 % of full power. How many MW is that for Unit 2 (3200 MW)?', answer: 16, tolerance: 1, unit: 'MW', explain: '0.5 % of 3200 MW = 16 MW, still enough to boil off tonnes of water an hour.' },
        { id: 'f-depth', kind: 'choice', text: 'Defence in depth means…', options: ['one barrier made as strong as possible', 'several independent layers, none relied on alone', 'two of every pump'], answer: 1, explain: 'Independent layers, so that no single failure or decision defeats them all.' },
        { id: 'f-orm', kind: 'choice', text: 'Unit 2 (1986 rules): the margin reads 12 rods and is falling. The minimum is 15. You…', options: ['carry on and let the computer warn you', 'shut the reactor down, as the rules require below the minimum', 'withdraw rods to keep the power'], answer: 1, explain: 'Below 15 rods the rules required shutdown. In 1986 the reactor ran at about 7.' },
      ],
      tasks: [
        { id: 'f-task-pwr-startup', plant: 'pwr', tutorial: 'tut-startup', label: 'Unit 1: start-up', text: 'Take Unit 1 critical (the start-up tutorial).' },
        { id: 'f-task-pwr-shutdown', plant: 'pwr', tutorial: 'tut-shutdown', label: 'Unit 1: shutdown', text: 'Shut Unit 1 down and remove the decay heat (the shutdown tutorial).' },
        { id: 'f-task-rbmk-startup', plant: 'rbmk', tutorial: 'tut-startup', label: 'Unit 2: start-up', text: 'Take Unit 2 to minimum controllable power (the start-up tutorial).' },
        { id: 'f-task-rbmk-orm', plant: 'rbmk', tutorial: 'tut-orm', label: 'Unit 2: the ORM', text: 'Keep Unit 2’s margin through a power cut (the ORM tutorial).' },
      ],
    },
  },
  {
    id: 'fusion',
    number: 12,
    title: 'Fusion: the other reaction',
    short: 'Fusion',
    question: 'How does Unit 3 make power by joining nuclei instead of splitting them, and why does it fail so differently?',
    summary: 'Binding energy, why deuterium and tritium, Lawson’s criterion and the gain Q, magnetic confinement, and why a fusion plant’s bad days look nothing like a fission plant’s.',
    bench: 'burn',
    cards: [
      {
        title: 'Two ways down the same hill',
        text: `Every nucleus is held together by its *binding energy*. Per nucleon it is highest around iron: about 8.8 MeV. Heavy nuclei hold theirs a little less tightly, and light ones much less.

So there are two ways to release energy. Split a heavy nucleus into two middling ones (fission: Units 1 and 2), or join two light ones into a heavier one (fusion: Unit 3). Both move towards iron, and both turn a little mass into energy, as E = mc² says.

Fission of uranium-235 gives about 200 MeV, about 0.85 MeV for each nucleon. Fusing deuterium with tritium gives 17.6 MeV from five nucleons: 3.5 MeV each, four times as much per kilogram of fuel.`,
      },
      {
        title: 'Why deuterium and tritium',
        text: `Nuclei are positively charged and push each other apart. To fuse, they must meet fast enough to get close despite that push, which takes temperatures of a hundred million degrees or more. At that temperature the fuel is a *plasma*: electrons and nuclei apart.

Of all the possible pairs, deuterium and tritium (two isotopes of hydrogen) fuse most readily, at the lowest temperature. At Unit 3's 15 keV (about 170 million kelvin) the D–T reaction is about a hundred times more likely than D–D.

  D + T → helium-4 (3.5 MeV) + neutron (14.1 MeV)

Deuterium comes from water. Tritium is radioactive (half-life 12.3 years) and almost absent in nature, so Unit 3 *breeds* it: the neutron is caught in a lithium blanket around the plasma, and lithium-6 splits into tritium and helium. A breeding ratio above 1 makes more tritium than the burn uses; Unit 3's runs from 0.98 to 1.18 with the lithium-6 enrichment.`,
        deeper: `Reaction rate per volume = n_D n_T ⟨σv⟩, with ⟨σv⟩ the reactivity averaged over the ions' speeds. The bench and Unit 3 use the Bosch–Hale fit: ⟨σv⟩ ≈ 1.1 × 10⁻²² m³/s at 10 keV, 2.7 × 10⁻²² at 15 keV, peaking near 8.5 × 10⁻²² at about 65 keV. With a 50:50 mix, P_fus = ¼ n² ⟨σv⟩ E_fus V, times Unit 3's profile peaking of 2. 1 keV is 11.6 million kelvin.`,
      },
      {
        title: 'Keeping it hot: Lawson and Q',
        text: `The 14 MeV neutron has no charge and leaves the plasma at once: its energy heats the blanket, and makes the steam (in Unit 3, hot helium for a gas turbine). The alpha particle (the helium nucleus) is charged, stays, and heats the plasma: a fifth of the fusion power.

The plasma loses heat all the time, by conduction across the field and by X-rays. How long it keeps its heat is the *energy confinement time* τE. In 1955 John Lawson worked out what it takes: a plasma *ignites* (the alphas alone keep it hot) when the product of density, temperature and confinement time, n T τE, reaches about 3 × 10²¹ keV·s/m³.

Short of ignition, heating from outside makes up the rest. The *gain* is Q = fusion power ÷ heating power:

- Q = 1: as much fusion as heating (*breakeven*);
- Q = 5: the alphas heat as much as the outside does: a *burning plasma*;
- Q = ∞: ignition.

Unit 3 runs at Q ≈ 33: 2000 MW of fusion from 60 MW of heating. On the bench, find ignition yourself.`,
        deeper: `Power balance: dW/dt = P_α + P_heat − P_brems − W/τE, with W = 3 n T V and P_α = P_fus / 5. Ignition (P_heat = 0, steady): ¼ n² ⟨σv⟩ E_α = 3 n T / τE (bremsstrahlung aside), so n τE = 12 T / (⟨σv⟩ E_α); multiplying by T, n T τE = 12 T² / (⟨σv⟩ E_α), which is smallest near 14 keV: about 3 × 10²¹ keV·s/m³ for flat profiles. A peaked profile (hotter, denser in the middle) burns better: with Unit 3's peaking of 2 the bench ignites nearer 2 × 10²¹. The bench lets τE fall as the heating rises (τE ∝ P^−0.69, the IPB98 scaling), which is why an ignited burn settles instead of running away.`,
      },
      {
        title: 'Confinement: a magnetic bottle',
        text: `No wall can touch a plasma at 170 million kelvin. A *tokamak* holds it in a magnetic field instead: charged particles spiral along field lines and cannot easily cross them.

- 16 superconducting coils make the *toroidal* field (6 tesla on axis in Unit 3) around the ring.
- A current of 11 million amperes in the plasma itself, driven at first by the central solenoid like a transformer, makes the *poloidal* field. Together the field lines twist into helices.
- Above a heating threshold the plasma jumps to *H-mode*, an edge barrier that roughly doubles τE.

The field and the current set the limits on the Plasma screen: the *density limit* (the Greenwald density), the *pressure limit* (β, against the field), and the *current limit* (the safety factor q). Cross one and the plasma *disrupts*: it loses its heat in a millisecond and its current in tens of milliseconds.`,
      },
      {
        title: 'Why fusion fails differently',
        text: `A fission core holds years of fuel and a chain reaction that must be held in check; its fission products keep heating it after shutdown (chapter 9). Unit 3 is different in each of those:

- *No chain reaction.* The vessel holds well under a gram of fuel at any moment. Stop the fuelling, or let the plasma touch the wall, and the burn ends within seconds. There is nothing to run away.
- *Little decay heat.* No fission products: only the neutron-activated structure, a small fraction of the plant's heat, falling fast.
- *Its own dangers.* The magnets store 40 GJ, the energy of ten tonnes of TNT, to be dumped safely if a coil quenches. A disruption hits the wall with heat and force, and can make a beam of *runaway electrons*; Unit 3 fires shattered pellets to mitigate it. And the plant holds about a kilogram of tritium, which is radioactive and gets into everything.

So Unit 3's operators protect the *machine* above all: the magnets, the first wall, the divertor. Losing the plasma costs time and money. A plant like Unit 3 cannot melt down.`,
      },
    ],
    checks: [
      {
        id: 'c12-ignite',
        kind: 'bench',
        text: 'On the bench, light a burn and then switch the heating off: the plasma must stay ignited for 10 seconds with no heating at all. (Better confinement helps; so does a little patience.)',
        check: { all: [{ tag: 'FB.IGNITED', op: '==', value: true }, { tag: 'FB.PHEAT', op: '==', value: 0 }] },
        hold: 10,
        explain: 'Ignition: the alphas alone balance the losses. With a confinement time of about 2 s at 100 MW and the bench’s density, n T τE passes about 2 × 10²¹ keV·s/m³ and the burn holds itself.',
      },
      { id: 'c12-q', kind: 'number', text: 'Unit 3 makes 2000 MW of fusion power with 60 MW of heating. What is its gain Q?', answer: 33, tolerance: 1.5, explain: 'Q = 2000 ÷ 60 ≈ 33.' },
      { id: 'c12-alpha', kind: 'choice', text: 'Which part of the D–T reaction’s energy stays in the plasma and heats it?', options: ['The neutron’s (14.1 MeV)', 'The alpha particle’s (3.5 MeV)', 'All of it'], answer: 1, explain: 'The charged alpha is held by the field and heats the plasma; the neutron leaves for the blanket.' },
      { id: 'c12-tritium', kind: 'choice', text: 'Where does Unit 3 get its tritium?', options: ['Mined with the uranium', 'Bred from lithium in the blanket by the fusion neutrons', 'Separated from seawater'], answer: 1, explain: 'Lithium-6 catches a neutron and splits into tritium and helium; a breeding ratio above 1 keeps the store full.' },
      { id: 'c12-stop', kind: 'choice', text: 'Unit 3’s fuelling stops. What happens?', options: ['The burn runs away', 'The burn dies within seconds, with little heat left behind', 'Decay heat must be removed for days, as in a fission core'], answer: 1, explain: 'There is no chain reaction and almost no fuel in the vessel; only the activated structure stays a little warm.' },
    ],
    compare: [
      { topic: 'Reaction', pwr: 'Fission of uranium-235 in water-cooled fuel', rbmk: 'Fission of uranium-235 in graphite-moderated channels', fusion: 'Fusion of deuterium and tritium in a magnetically confined plasma' },
      { topic: 'Fuel in the reactor', pwr: 'About 80 tonnes of uranium: years of energy', rbmk: 'About 190 tonnes of uranium', fusion: 'Under a gram in the plasma; about a kilogram of tritium in the plant' },
      { topic: 'Energy per reaction', pwr: 'About 200 MeV', rbmk: 'About 200 MeV', fusion: '17.6 MeV (3.5 MeV to the plasma, 14.1 MeV to the blanket)' },
      { topic: 'What ends the reaction', pwr: 'Rods and boron: shut down by design', rbmk: 'Rods (AZ-5): shut down by design', fusion: 'Almost anything: stop fuelling, lose confinement, touch the wall' },
      { topic: 'After it stops', pwr: 'Decay heat for days (chapter 9)', rbmk: 'Decay heat for days (chapter 9)', fusion: 'Little decay heat; 40 GJ of magnet energy and the tritium to look after' },
    ],
    bridges: [
      { id: 'b12-plasma', plant: 'fusion', tutorial: 'fx-plasma', label: 'Unit 3: first plasma (tutorial)', text: 'The Unit 3 first-plasma tutorial: break the gas down, ramp the current and heat it, staying inside the limits. Done when the tutorial is complete.' },
      { id: 'b12-burn', plant: 'fusion', tutorial: 'fx-burn', label: 'Unit 3: to full burn (tutorial)', text: 'The Unit 3 burn tutorial: put tritium into a hot plasma, hand it to burn control, bring the turbine on line and go to full power. Done when the tutorial is complete.' },
      { id: 'b12-limits', plant: 'fusion', screen: 'plasma', focus: ['FUS.Q', 'PLASMA.NGFRAC', 'PLASMA.BETAN', 'PLASMA.Q95'], label: 'Unit 3: the limits', text: 'On Unit 3’s Plasma screen, find the gain and the three limits: density against Greenwald, βN against its limit, and q95. Each lit window says how close the plasma is to a disruption.' },
    ],
  },
];

export const chapterById = (id: string) => CHAPTERS.find((c) => c.id === id);
