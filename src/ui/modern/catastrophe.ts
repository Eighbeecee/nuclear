/**
 * The end of a run: when a plant's core melts or its reactor is destroyed,
 * the screen fades to black and states the failure, with a way to restart,
 * reload the quick save, or look back at the plant.
 */
import type { Frame } from '../../engine/protocol';
import { h } from '../dom';
import { formatSimTime } from '../format';

/** A plant's failure, read from its tags: what happened and why. */
export interface Catastrophe {
  title: string;
  cause: string;
}

export interface CatastropheHooks {
  /** The failure shown by this frame's tags, if any (the plant's own rule). */
  detect(tags: Frame['tags']): Catastrophe | null;
  restart(): void;
  quickLoad(): void;
  hasQuickSave(): boolean;
}

export function createCatastrophe(hooks: CatastropheHooks): { el: HTMLElement; update(f: Frame): void } {
  const title = h('h1', { className: 'cat-title' });
  const cause = h('p', { className: 'cat-cause' });
  const when = h('p', { className: 'cat-when' });
  const restart = h('button', { type: 'button', className: 'cat-btn primary' }, 'Restart the plant');
  const load = h('button', { type: 'button', className: 'cat-btn' }, 'Load the quick save');
  const look = h('button', { type: 'button', className: 'cat-btn' }, 'Look at the plant');
  const el = h('div', { className: 'catastrophe', role: 'alertdialog', ariaLive: 'assertive' }, h('div', { className: 'cat-body' }, title, cause, when, h('div', { className: 'cat-actions' }, restart, load, look)));
  el.hidden = true;

  // Shown once per failure: dismissed, it stays away until the plant recovers (a restart or a load) and fails again.
  let shownFor = '';
  let dismissed = false;
  const close = () => {
    el.hidden = true;
  };
  restart.onclick = () => {
    close();
    hooks.restart();
  };
  load.onclick = () => {
    close();
    hooks.quickLoad();
  };
  look.onclick = () => {
    dismissed = true;
    close();
  };

  return {
    el,
    update(f) {
      const c = hooks.detect(f.tags);
      if (!c) {
        shownFor = '';
        dismissed = false;
        if (!el.hidden) close();
        return;
      }
      const key = `${c.title}|${c.cause}`;
      if (dismissed || key === shownFor) return;
      shownFor = key;
      title.textContent = c.title;
      cause.textContent = c.cause;
      when.textContent = `Plant time ${formatSimTime(f.simTime)}`;
      load.hidden = !hooks.hasQuickSave();
      // Showing it starts the fade (a CSS animation): black over 3.5 s, then the text.
      el.hidden = false;
    },
  };
}
