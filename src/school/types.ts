/**
 * Reactor school (C5): the course as data. A chapter asks one question and
 * shows how both units answer it: cards to read (with optional *deeper*
 * text for the mathematics), a bench to try the idea on, checks, a
 * comparison of the two plants, and bridges to the real plants.
 */
import type { Cond } from '../sim/procedures/types';

/** Diagrams the reading view can draw beside a card. */
export type DiagramId = 'fission' | 'generations' | 'multiplication' | 'moderation' | 'lattices' | 'delayed' | 'period' | 'rodworth' | 'droop' | 'xenon' | 'decay';

export interface Card {
  title: string;
  /** Paragraphs, separated by blank lines. `*word*` is emphasis. */
  text: string;
  /** Shown only with the *deeper* toggle on: the mathematics. */
  deeper?: string;
  diagram?: DiagramId;
}

export type Question =
  | { id: string; kind: 'choice'; text: string; options: string[]; answer: number; explain: string }
  | { id: string; kind: 'number'; text: string; answer: number; tolerance: number; unit?: string; explain: string }
  /** Answered on the bench: done when the condition on the bench's tags holds for `hold` seconds. */
  | { id: string; kind: 'bench'; text: string; check: Cond; hold?: number; explain: string };

/** A short task on a real plant. */
export interface Bridge {
  id: string;
  plant: 'pwr' | 'rbmk' | 'fusion' | 'grid';
  /** The screen to open. */
  screen?: string;
  /** A tutorial (or replay) to start; the bridge is done when it is completed. */
  tutorial?: string;
  /** Indications to highlight when the plant opens. */
  focus?: string[];
  /** Unit 2 only: open it with this core, or offer a button for each ('both'). */
  core?: 'upgrade' | '1986' | 'both';
  label: string;
  text: string;
}

/**
 * The course's final check: questions answered once each, and tasks done on
 * the plants (their tutorials completed). Scored, with a pass mark.
 */
export interface FinalCheck {
  questions: Extract<Question, { kind: 'choice' | 'number' }>[];
  tasks: Bridge[];
  /** Points for each completed plant task (a question is worth one). */
  taskPoints: number;
  /** Fraction of the points needed to pass. */
  pass: number;
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  /** For the chapter's tab. */
  short?: string;
  /** The question the chapter answers. */
  question: string;
  summary: string;
  /** Not yet written: listed in the course, but not open. */
  coming?: boolean;
  cards: Card[];
  /** The bench this chapter uses (see `BENCHES`); chapters 10–11 work on the plants instead, 12 on the burn bench. */
  bench?: string;
  /** The course's final check (chapter 11). */
  final?: FinalCheck;
  checks: Question[];
  /** Two answers to the same question (three when Unit 3 answers too). */
  compare: { topic: string; pwr: string; rbmk: string; fusion?: string }[];
  bridges: Bridge[];
}
