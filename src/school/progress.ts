/**
 * Reactor school progress, kept in this browser: cards read, checks done,
 * bridges done, and the *deeper* toggle. A bridge with a tutorial is also
 * done when that plant's tutorial has been completed (any window).
 */
import type { Chapter } from './types';

const KEY = 'school.progress';
export const PROGRESS_EVENT = 'school-progress';

export interface ChapterProgress {
  read: number[];
  checks: string[];
  bridges: string[];
}

/** The final check: answers given once each, the name for the certificate, and when it was passed. */
export interface FinalProgress {
  answers: Record<string, number>;
  name: string;
  passedAt?: string;
}

export interface Progress {
  deeper: boolean;
  chapters: Record<string, ChapterProgress>;
  final: FinalProgress;
}

const empty = (): Progress => ({ deeper: false, chapters: {}, final: { answers: {}, name: '' } });

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...empty(), ...(JSON.parse(raw) as Partial<Progress>) } : empty();
  } catch {
    return empty();
  }
}

function save(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: progress lasts for this page only */
  }
  dispatchEvent(new Event(PROGRESS_EVENT));
}

export function chapterProgress(p: Progress, id: string): ChapterProgress {
  return p.chapters[id] ?? { read: [], checks: [], bridges: [] };
}

/** Change one chapter's progress and save. */
export function updateChapter(id: string, fn: (c: ChapterProgress) => void): void {
  const p = loadProgress();
  const c = chapterProgress(p, id);
  fn(c);
  c.read = [...new Set(c.read)];
  c.checks = [...new Set(c.checks)];
  c.bridges = [...new Set(c.bridges)];
  p.chapters[id] = c;
  save(p);
}

/** Change the final check's progress and save. */
export function updateFinal(fn: (f: FinalProgress) => void): void {
  const p = loadProgress();
  const f = { ...empty().final, ...p.final };
  fn(f);
  p.final = f;
  save(p);
}

export function setDeeper(on: boolean): void {
  const p = loadProgress();
  p.deeper = on;
  save(p);
}

/** Tutorials completed on a plant (the plants keep this list themselves). */
export function tutorialsDone(storage: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(`${storage}.tutorials.done`) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export const STORAGE: Record<string, string> = { pwr: 'unit1', rbmk: 'unit2', fusion: 'unit3', grid: 'grid' };

/** Whether a bridge is done: marked by hand, or its tutorial completed on the plant. */
export function bridgeDone(c: ChapterProgress, b: Chapter['bridges'][number]): boolean {
  return c.bridges.includes(b.id) || Boolean(b.tutorial && tutorialsDone(STORAGE[b.plant] ?? b.plant).has(b.tutorial));
}

/** A chapter is done when every card is read, every check answered, and at least one bridge done. */
export function chapterStatus(ch: Chapter, p: Progress = loadProgress()): { read: number; checks: number; bridges: number; done: boolean } {
  const c = chapterProgress(p, ch.id);
  const read = ch.cards.filter((_, i) => c.read.includes(i)).length;
  const checks = ch.checks.filter((q) => c.checks.includes(q.id)).length;
  const bridges = ch.bridges.filter((b) => bridgeDone(c, b)).length;
  return { read, checks, bridges, done: !ch.coming && read === ch.cards.length && checks === ch.checks.length && bridges > 0 };
}
