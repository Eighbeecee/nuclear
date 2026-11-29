/** Keyboard shortcuts: the list shown in the help overlay (handled in app.ts). */
import { h } from '../dom';

export const SHORTCUTS: { keys: string; action: string; group: string }[] = [
  { group: 'Time', keys: 'Space', action: 'Pause / resume' },
  { group: 'Time', keys: '[  ]', action: 'Slower / faster' },
  { group: 'Screens', keys: '1 – 8, 0', action: 'Switch screen (0 = debug)' },
  { group: 'Screens', keys: 'T', action: 'Switch this window between modern and retro' },
  { group: 'Reactor', keys: 'W (hold)', action: 'Withdraw rods (manual rod control)' },
  { group: 'Reactor', keys: 'S (hold)', action: 'Insert rods (manual rod control)' },
  { group: 'Reactor', keys: 'D  /  B', action: 'Dilute / borate: boron target −5 / +5 ppm (Shift: 1 ppm)' },
  { group: 'Reactor', keys: 'Shift + X', action: 'Manual reactor trip' },
  { group: 'Turbine', keys: '−  /  +', action: 'Load setpoint −10 / +10 MWe (Shift: 50 MWe)' },
  { group: 'Alarms', keys: 'A', action: 'Acknowledge alarms' },
  { group: 'Alarms', keys: 'M', action: 'Alarm sounds on / off (this window)' },
  { group: 'Help', keys: 'H', action: 'Show / hide advisor hints' },
  { group: 'Help', keys: '?', action: 'This list' },
];

/** A modal listing every shortcut. Returns the element and open/close helpers. */
export function createShortcutHelp(): { el: HTMLElement; toggle(open?: boolean): void; isOpen(): boolean } {
  const rows: HTMLElement[] = [];
  let group = '';
  for (const s of SHORTCUTS) {
    if (s.group !== group) {
      group = s.group;
      rows.push(h('tr', { className: 'kb-group' }, h('th', { colSpan: 2 }, group)));
    }
    rows.push(h('tr', {}, h('td', {}, h('kbd', {}, s.keys)), h('td', {}, s.action)));
  }
  const close = h('button', { type: 'button', className: 'hdr-btn kb-close' }, 'Close');
  const dialog = h('div', { className: 'kb-dialog', role: 'dialog', ariaModal: 'true', ariaLabel: 'Keyboard shortcuts' }, h('h2', {}, 'Keyboard shortcuts'), h('table', {}, h('tbody', {}, ...rows)), close);
  const el = h('div', { className: 'kb-overlay' }, dialog);
  el.hidden = true;
  const toggle = (open = el.hidden) => {
    el.hidden = !open;
    if (open) close.focus();
  };
  close.onclick = () => toggle(false);
  el.onclick = (e) => {
    if (e.target === el) toggle(false);
  };
  return { el, toggle, isOpen: () => !el.hidden };
}
