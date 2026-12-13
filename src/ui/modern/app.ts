/** Modern HMI application shell. */
import type { SimClient } from '../../engine/client';
import { TIME_SCALES } from '../../engine/engine';
import type { Frame, ModelMeta } from '../../engine/protocol';
import { INITIAL_CONDITION_LABELS, type InitialCondition, type Snapshot } from '../../engine/types';
import { createContext, type UiContext } from '../context';
import { mountDebugView } from '../debug/debugView';
import { h } from '../dom';
import { formatSimTime, formatValue } from '../format';
import { plant, plantKey } from '../plant';
import { plantForModel } from '../../plants';
import { stashLoad, takePendingLoad } from '../pendingLoad';
import type { Screen } from '../layout/types';
import { createAdvisorPanel } from './advisor';
import { createAnnunciator } from './annunciator';
import { CueLogic, type SoundInputs } from '../sounds/cues';
import { SoundPlayer } from '../sounds/player';
import { createShortcutHelp } from './shortcuts';
import { gridState, money } from './gridWidgets';
import { scenarioState } from './scenarioWidgets';
import { mountInstructorStation } from './instructorStation';
import { createCatastrophe } from './catastrophe';
import { createTutorialPanel } from './tutorialWidgets';
import { TREND_SPANS, TrendRegistry } from './trend';
import { renderWidget, type Rendered } from './widgets';
import type { Crew } from '../session/crew';
import { createLobby } from '../session/lobby';

const QUICKSAVE_KEY = () => plantKey('quicksave');
const PREFS_KEY = () => plantKey('prefs');

interface Prefs {
  span?: number;
  /** Show advisor hints (default on). */
  advisor?: boolean;
  /** Pause on a trip or a new priority 1–2 alarm (default on). */
  autoPause?: boolean;
}
/** The screen shown in this window (per window, so each monitor keeps its own). */
function windowScreen(): string | undefined {
  try {
    return new URLSearchParams(location.search).get('screen') ?? sessionStorage.getItem(plantKey('screen')) ?? undefined;
  } catch {
    return undefined;
  }
}
function saveWindowScreen(id: string): void {
  try {
    sessionStorage.setItem(plantKey('screen'), id);
  } catch {
    /* storage unavailable */
  }
}
function loadPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY()) ?? '{}') as Prefs;
  } catch {
    return {};
  }
}
function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY(), JSON.stringify(p));
  } catch {
    /* storage unavailable */
  }
}

interface MountedScreen {
  screen: Screen | { id: 'debug' | 'instructor'; title: string; key?: string };
  el: HTMLElement;
  widgets: Rendered[];
  trends: TrendRegistry;
  tab: HTMLButtonElement;
}

export type Theme = 'modern' | 'retro' | 'glass';

/** A starting state's name: the plant's own, else the shared one. */
const icLabel = (ic: InitialCondition): string => plant().icLabels?.[ic] ?? INITIAL_CONDITION_LABELS[ic];
const THEME_KEY = () => plantKey('theme');

/** Theme for this window: its own choice, else the last one chosen anywhere, else modern. */
export function windowTheme(): Theme {
  try {
    const t = sessionStorage.getItem(THEME_KEY()) ?? localStorage.getItem(THEME_KEY());
    // A plant with its own Glass theme opens in it unless this window chose the modern HMI.
    if (plant().glass) return t === 'modern' ? 'modern' : 'glass';
    return t === 'retro' ? 'retro' : 'modern';
  } catch {
    return 'modern';
  }
}
function saveTheme(t: Theme): void {
  try {
    sessionStorage.setItem(THEME_KEY(), t);
    localStorage.setItem(THEME_KEY(), t);
  } catch {
    /* storage unavailable */
  }
}

/** Mount the control-room interface. Returns a function that tears it down. */
/** The interface currently mounted (mounting again replaces it). */
let current: (() => void) | undefined;

/** The desks of a grid session (C4): where this window sits, and how to move it. */
export interface DeskChoice {
  current: string;
  options: { id: string; label: string }[];
  /** Move this window to another desk, or open the desk in a new window. */
  open(id: string, newWindow: boolean): void;
}

export interface AppOptions {
  session?: string;
  crew?: Crew;
  /** The plant id the session runs ('grid' while this window shows a unit desk). */
  sessionPlant?: string;
  desk?: DeskChoice;
}

export function mountApp(root: HTMLElement, client: SimClient, meta: ModelMeta, opts: AppOptions = {}): () => void {
  current?.();
  const crew = opts.crew;
  const { ui, screens } = plant();
  const prefs = loadPrefs();
  const theme = windowTheme();
  const cleanups: (() => void)[] = [];
  let frame: Frame = client.lastFrame!;
  let active = '';
  let span = prefs.span ?? 1800;
  const mounted = new Map<string, MountedScreen>();

  const ctx: UiContext = createContext(client, meta, () => frame, (id) => show(id));

  // ---------------------------------------------------------------- Header
  const clock = h('span', { className: 'hdr-clock' });
  const rate = h('span', { className: 'hdr-rate' });
  const pauseBtn = h('button', { type: 'button', className: 'hdr-btn', title: 'Pause / resume (Space)' });
  pauseBtn.onclick = () => client.setPaused(!frame.paused);
  const speedBtns = TIME_SCALES.map((s) => {
    const label = s === 0.25 ? '¼' : s === 0.5 ? '½' : String(s);
    const b = h('button', { type: 'button', className: 'hdr-btn', title: s < 1 ? `${label}× speed (slow motion)` : `${s}× speed` }, `${label}×`);
    b.onclick = () => client.setTimeScale(s);
    return b;
  });
  const chip = (label: string, tag: string, precision?: number) => {
    const v = h('b');
    const el = h('span', { className: 'chip' }, label, ' ', v);
    return {
      el,
      update: () => {
        const def = ctx.tags.get(tag);
        v.textContent = `${formatValue(ctx.value(tag), precision === undefined ? def : { precision })}${def?.unit ? ` ${def.unit}` : ''}`;
      },
    };
  };
  const chips = ui.chips.filter((c) => ctx.tags.has(c.tag)).map((c) => chip(c.label, c.tag, c.precision));
  const tripChip = h('span', { className: 'chip trip' });
  const scnChip = h('button', { type: 'button', className: 'chip scn', title: 'Open the Scenarios screen' });
  scnChip.onclick = () => show('scenarios');
  const gridChip = h('button', { type: 'button', className: 'chip grid', title: 'Open the Grid screen' });
  gridChip.onclick = () => show('grid');
  // A unit desk in a grid session (C4): the grid it feeds and the dispatcher's order.
  const gridFreqChip = h('span', { className: 'chip', title: 'Frequency of the grid this unit feeds' });
  const orderText = h('span');
  const orderAck = h('button', { type: 'button', className: 'hdr-btn order-ack' }, 'Acknowledge');
  orderAck.onclick = () => client.command('order.ack');
  const orderChip = h('span', { className: 'chip order', title: 'The grid dispatcher’s order to this unit' }, orderText, orderAck);
  let orderKey = '';
  function updateOrderChip(): void {
    const f = ctx.value('GRID.FREQ');
    gridFreqChip.hidden = typeof f !== 'number';
    if (typeof f === 'number') gridFreqChip.textContent = f > 0 ? `Grid ${f.toFixed(3)} Hz` : 'Grid BLACK';
    const raw = String(ctx.value('ORDER.STATE') ?? '');
    orderChip.hidden = !raw;
    if (!raw || raw === orderKey) return;
    orderKey = raw;
    try {
      const o = JSON.parse(raw) as { target: number; byClock: string; ackedAt?: number; status: string; auto?: boolean };
      const state = o.status === 'met' ? ' · met' : o.status === 'late' ? ' · LATE' : o.auto ? ' · automatic crew' : '';
      orderText.textContent = `Order: ${Math.round(o.target)} MW by ${o.byClock}${state}`;
      orderAck.hidden = o.ackedAt !== undefined;
      orderChip.className = `chip order ${o.ackedAt === undefined ? 'new' : o.status}`;
      if (o.ackedAt === undefined) log(`Dispatcher: ${Math.round(o.target)} MW by ${o.byClock}. Acknowledge the order.`, 'warn');
    } catch {
      orderChip.hidden = true;
    }
  }

  const icSelect = h('select', { title: 'Starting state', className: 'hdr-select' });
  for (const ic of meta.initialConditions) icSelect.append(h('option', { value: ic }, icLabel(ic)));
  const resetBtn = h('button', { type: 'button', className: 'hdr-btn' }, 'Restart');
  resetBtn.onclick = () => {
    const ic = icSelect.value as InitialCondition;
    if (confirm(`Restart the plant at "${icLabel(ic)}"? Unsaved progress will be lost.`)) {
      client.reset(ic);
      log(`Restarted at ${icLabel(ic)}`, 'info', 0);
    }
  };
  const fileInput = h('input', { type: 'file', accept: '.json,application/json' });
  fileInput.style.display = 'none';
  fileInput.onchange = async () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (!f) return;
    try {
      await load(JSON.parse(await f.text()) as Snapshot, `Loaded ${f.name}`, f.name);
    } catch (err) {
      log(`Load failed: ${msg(err)}`, 'error');
    }
  };
  // Multi-monitor: open another window on the same running plant.
  const newWindow = h('button', { type: 'button', className: 'hdr-btn', title: 'Open another window on this plant (for a second monitor)' }, '⧉ New window');
  newWindow.onclick = () => {
    menu.open = false;
    const order = screens.map((s) => s.id);
    const next = order[(order.indexOf(active) + 1) % order.length] ?? screens[0]!.id;
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('plant', opts.sessionPlant ?? plant().id);
    url.searchParams.set('session', opts.session ?? '');
    url.searchParams.set('screen', next);
    if (opts.desk) url.searchParams.set('desk', opts.desk.current);
    window.open(url.toString(), `${plant().storage}-${Date.now()}`, 'popup,width=1400,height=900');
  };
  if (!client.shared) newWindow.hidden = true;

  // Shared session (R12): the crew panel, and a chip saying who holds what.
  const lobby = crew ? createLobby(crew) : undefined;
  const crewBtn = h('button', { type: 'button', className: 'hdr-btn crew-btn', title: 'Shared session: run this plant with people on other computers' });
  crewBtn.onclick = () => lobby?.toggle();
  if (!crew) crewBtn.hidden = true;

  // Theme switch: rebuild this window's interface in the other theme (the plant keeps running).
  const themeBtn = h(
    'button',
    { type: 'button', className: 'hdr-btn', title: plant().glass ? 'Switch between Glass and the plain modern HMI (this window)' : 'Switch between the modern HMI and the retro control panel (this window)' },
    theme === 'retro' ? '▣ Switch to modern HMI (T)' : theme === 'glass' ? '▣ Switch to plain HMI (T)' : plant().glass ? '◈ Switch to Glass (T)' : '◉ Switch to retro panel (T)',
  );
  themeBtn.onclick = () => {
    saveTheme(theme !== 'modern' ? 'modern' : plant().glass ? 'glass' : 'retro');
    dispose();
    mountApp(root, client, meta, opts);
  };

  // Back to the opening screen to choose the other plant.
  const switchPlant = h('button', { type: 'button', className: 'hdr-btn', title: 'Return to the opening screen' }, '⌂ Switch plant…');
  switchPlant.onclick = () => {
    const note = crew?.mode === 'host' ? ' This ends the shared session.' : crew?.mode === 'join' ? ' You leave the shared session.' : '';
    if (!confirm(`Go back to the opening screen? This window's plant stops (save first if you need it).${note}`)) return;
    crew?.dispose();
    location.assign(plantUrl());
  };

  // Options: advisor hints (all windows) and alarm sounds (this window).
  let advisorOn = prefs.advisor ?? true;
  const sound = new SoundPlayer({ secondaryWindow: new URLSearchParams(location.search).has('session') });
  const cues = new CueLogic();
  const alarmTags = meta.tags.filter((t) => t.id.startsWith('ALM.')).map((t) => t.id);
  const advisorBox = h('input', { type: 'checkbox', checked: advisorOn });
  const hornBox = h('input', { type: 'checkbox', checked: sound.enabled });
  const volume = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(sound.volume), className: 'hdr-volume', ariaLabel: 'Alarm volume' });
  volume.oninput = () => sound.setVolume(Number(volume.value));
  volume.onchange = () => sound.preview('alert');
  const advisorToggle = h('label', { className: 'hdr-check', title: 'Contextual hints when the plant needs attention (H)' }, advisorBox, 'Advisor hints');
  // Auto-pause: stop the clock when something needs the operator, so a scenario can be followed at 1×.
  let autoPause = loadPrefs().autoPause ?? true;
  const autoPauseBox = h('input', { type: 'checkbox', checked: autoPause });
  autoPauseBox.onchange = () => {
    autoPause = autoPauseBox.checked;
    savePrefs({ ...loadPrefs(), autoPause });
  };
  const autoPauseToggle = h('label', { className: 'hdr-check', title: 'Pause on a trip, a disruption, the end of a scenario, or a new priority 1 or 2 alarm' }, autoPauseBox, 'Auto-pause');
  let prevAlerts = -1;
  let prevTime = 0;
  let lastAutoPause = -Infinity;
  /** Pause for the operator (not in a crew session unless this window runs the clock). */
  const checkAutoPause = (f: Frame) => {
    const alerts = Number(f.tags['ALARM.ALERT.P1'] ?? 0) + Number(f.tags['ALARM.ALERT.P2'] ?? 0);
    // A restart (time going back) sets a new baseline: alarms a starting state already has are not news.
    const newAlarm = prevAlerts >= 0 && f.simTime >= prevTime && alerts > prevAlerts;
    prevAlerts = alerts;
    prevTime = f.simTime;
    if (f.simTime < lastAutoPause) lastAutoPause = -Infinity;
    if (!autoPause || f.paused || (crew && !crew.supervisor)) return;
    const slow = f.events.find((e) => e.kind === 'slowdown');
    // After a pause, give the operator 10 s before alarms pause again: an alarm flood would otherwise stop the clock every frame.
    const reason = slow?.kind === 'slowdown' ? slow.reason : newAlarm && f.simTime - lastAutoPause > 10 ? 'new alarm' : undefined;
    if (!reason) return;
    lastAutoPause = f.simTime;
    client.setPaused(true);
    log(`Auto-paused — ${reason}. Resume with Space.`, 'warn', f.simTime);
  };
  const hornToggle = h(
    'div',
    { className: 'hdr-sound' },
    h('label', { className: 'hdr-check', title: 'Alarm chime, trip klaxon, safety injection and warning sounds, in this window (M)' }, hornBox, 'Alarm sounds (this window)'),
    h('label', { className: 'hdr-volume-row' }, 'Volume', volume),
  );
  const setAdvisor = (on: boolean) => {
    advisorOn = on;
    advisorBox.checked = on;
    savePrefs({ ...loadPrefs(), advisor: on });
    advisor.update();
  };
  const setHorn = (on: boolean) => {
    sound.setEnabled(on);
    hornBox.checked = on;
    hornBtn.textContent = on ? '🔔' : '🔕';
    hornBtn.title = on ? 'Alarm sounds on in this window (M)' : 'Alarm sounds off in this window (M)';
  };
  /** Feed the cue logic from a frame's tags; plays only once audio is unlocked by a gesture. */
  const updateSound = (tags: Frame['tags']) => {
    const inp: SoundInputs = { alerts: 0, ringbacks: 0, tripped: Boolean(tags[ui.trip.tag]), si: Boolean(ui.emergency && tags[ui.emergency.tag]), warnings: [] };
    for (const id of alarmTags) {
      const st = Number(tags[id]);
      if (st === 1) inp.alerts++;
      else if (st === 3) inp.ringbacks++;
    }
    inp.priority = Number(tags['ALARM.ALERT.P1']) > 0 ? 1 : Number(tags['ALARM.ALERT.P2']) > 0 ? 2 : 3;
    inp.flood = Boolean(tags['ALARM.FLOOD']);
    try {
      const hints = JSON.parse(String(tags['ADVISOR.HINTS'] || '[]')) as { id: string; severity: string }[];
      if (advisorOn) inp.warnings = hints.filter((x) => x.severity === 'warn').map((x) => x.id);
    } catch {
      /* no hints */
    }
    const due = cues.update(inp, performance.now() / 1000);
    if (sound.enabled) sound.play(due);
  };
  advisorBox.onchange = () => setAdvisor(advisorBox.checked);
  hornBox.onchange = () => setHorn(hornBox.checked);
  const hornBtn = h('button', { type: 'button', className: 'hdr-btn horn-btn' });
  hornBtn.onclick = () => setHorn(!sound.enabled);
  const help = createShortcutHelp();

  const menu = h(
    'details',
    { className: 'hdr-menu' },
    h('summary', { className: 'hdr-btn' }, 'Plant ▾'),
    h(
      'div',
      { className: 'hdr-menu-body' },
      h('label', {}, 'Starting state', icSelect),
      resetBtn,
      h('hr'),
      button('Quick save', quickSave),
      button('Quick load', quickLoad),
      button('Export save…', exportSave),
      button('Import save…', () => fileInput.click()),
      fileInput,
      h('hr'),
      ...(opts.desk ? deskButtons(opts.desk) : []),
      newWindow,
      themeBtn,
      switchPlant,
      h('hr'),
      advisorToggle,
      autoPauseToggle,
      hornToggle,
      button('Keyboard shortcuts (?)', () => help.toggle(true)),
    ),
  );

  const header = h(
    'header',
    { className: 'hdr' },
    h('div', { className: 'hdr-brand' }, ui.brand, h('small', {}, ui.subtitle)),
    h('div', { className: 'hdr-time' }, clock, h('div', { className: 'hdr-speed' }, pauseBtn, ...speedBtns), rate),
    h('div', { className: 'hdr-chips' }, ...chips.map((c) => c.el), tripChip, scnChip, gridChip, gridFreqChip, orderChip),
    crewBtn,
    menu,
  );
  // Time, restarts and loading belong to the supervisor (the host) in a shared session.
  for (const e of [resetBtn, icSelect]) e.classList.add('sup-only');
  for (const e of menu.querySelectorAll('button')) if (/Quick load|Import/.test(e.textContent ?? '')) e.classList.add('sup-only');

  // ---------------------------------------------------------------- Tabs and screens
  const tabs = h('nav', { className: 'tabs', role: 'tablist' });
  const spanSelect = h('select', { className: 'hdr-select', title: 'Trend time span' });
  for (const s of TREND_SPANS) spanSelect.append(h('option', { value: String(s.s) }, s.label));
  spanSelect.value = String(span);
  spanSelect.onchange = () => {
    span = Number(spanSelect.value);
    savePrefs({ ...loadPrefs(), span });
    void refreshTrends();
  };
  const spanBox = h('label', { className: 'tabs-span' }, 'Trend span ', spanSelect);
  const main = h('main', { className: 'screens' });

  // Masonry layout: each panel spans grid rows (4 px each) covering its height plus the 12 px gap.
  const masonry = new ResizeObserver((entries) => {
    for (const e of entries) {
      const el = e.target as HTMLElement;
      const height = el.getBoundingClientRect().height;
      if (height > 0) el.style.gridRowEnd = `span ${Math.ceil((height + 12) / 4)}`;
    }
  });
  for (const sc of screens) {
    const trends = new TrendRegistry();
    const widgets: Rendered[] = [];
    const el = h('section', { className: 'screen', role: 'tabpanel', hidden: true });
    for (const p of sc.panels) {
      const body = h('div', { className: 'panel-body' });
      for (const w of p.widgets) {
        const r = renderWidget(w, ctx, trends, theme === 'retro' ? 'retro' : 'modern');
        widgets.push(r);
        body.append(r.el);
      }
      const panel = h('div', { className: `panel span-${p.span ?? 1}` }, h('h2', { className: 'panel-title' }, p.title), body);
      masonry.observe(panel);
      el.append(panel);
    }
    main.append(el);
    mounted.set(sc.id, { screen: sc, el, widgets, trends, tab: addTab(sc.id, sc.title, sc.key) });
  }
  // Debug screen: the developer panel, mounted on first use.
  const debugEl = h('section', { className: 'screen debug-screen', hidden: true });
  main.append(debugEl);
  let debugMounted = false;
  mounted.set('debug', {
    screen: { id: 'debug', title: 'Debug' },
    el: debugEl,
    widgets: [],
    trends: new TrendRegistry(),
    tab: addTab('debug', 'Debug', '0'),
  });
  // Instructor station: the host's or solo player's own screen, never a joiner's.
  const instrEl = h('section', { className: 'screen instr-screen', hidden: true });
  main.append(instrEl);
  let station: { update(): void } | undefined;
  mounted.set('instructor', {
    screen: { id: 'instructor', title: 'Instructor', key: 'i' },
    el: instrEl,
    widgets: [{ el: instrEl, update: () => station?.update() }],
    trends: new TrendRegistry(),
    tab: addTab('instructor', 'Instructor', 'i'),
  });
  mounted.get('instructor')!.tab.classList.add('sup-only');
  // The grid's own desk has none: each unit desk has its unit's station.
  if (plant().noInstructor) mounted.get('instructor')!.tab.hidden = true;
  if (plant().noDebug) mounted.get('debug')!.tab.hidden = true;
  mounted.get('debug')!.tab.classList.add('sup-only');
  tabs.append(spanBox);

  function addTab(id: string, title: string, key?: string): HTMLButtonElement {
    const t = h('button', { type: 'button', role: 'tab', className: 'tab' }, title, key ? h('kbd', {}, key) : null);
    t.onclick = () => show(id);
    tabs.append(t);
    return t;
  }

  function show(id: string): void {
    if (!mounted.has(id)) id = screens[0]!.id;
    // The instructor station and the debug screen are not a joiner's.
    if ((id === 'instructor' || id === 'debug') && crew && !crew.supervisor) id = screens[0]!.id;
    active = id;
    for (const [sid, m] of mounted) {
      const on = sid === id;
      m.el.hidden = !on;
      m.tab.classList.toggle('active', on);
      m.tab.setAttribute('aria-selected', String(on));
    }
    if (id === 'instructor' && !station) station = mountInstructorStation(instrEl, ctx);
    if (id === 'debug' && !debugMounted) {
      debugMounted = true;
      cleanups.push(mountDebugView(debugEl, client, meta, { embedded: true }));
    }
    spanBox.style.visibility = mounted.get(id)!.trends.size ? 'visible' : 'hidden';
    saveWindowScreen(id);
    render();
    void refreshTrends();
  }

  // ---------------------------------------------------------------- Sidebar: alarms and event log
  const tutorial = createTutorialPanel(ctx, { highlight });
  const ann = createAnnunciator(ctx);
  ann.el.querySelector('.ann-head')?.insertBefore(hornBtn, ann.el.querySelector('.ann-head .w-btn'));
  setHorn(sound.enabled);
  const advisor = createAdvisorPanel(ctx, { enabled: () => advisorOn, active: () => active });
  const events = h('ol', { className: 'log-list' });
  const sidebar = h('div', { className: 'sidebar' }, tutorial.el, advisor.el, ann.el, h('section', { className: 'log' }, h('h2', {}, 'Event log'), events));

  if (plant().noSidebar) sidebar.hidden = true;
  const appEl = h('div', { className: `app theme-${theme} plant-${plant().id}${plant().noSidebar ? ' no-sidebar' : ''}` }, header, tabs, h('div', { className: 'body' }, main, sidebar), help.el);
  if (lobby) appEl.append(lobby.el);
  root.replaceChildren(appEl);
  // A melted or destroyed core ends the run: the screen fades to black and says why.
  const def = plant();
  const catastrophe = def.catastrophe
    ? createCatastrophe({
        detect: (tags) => def.catastrophe!(tags),
        restart: () => {
          const ic = icSelect.value as InitialCondition;
          client.reset(ic);
          log(`Restarted at ${icLabel(ic)}`, 'info', 0);
        },
        quickLoad: () => void quickLoad(),
        hasQuickSave: () => {
          try {
            return Boolean(localStorage.getItem(QUICKSAVE_KEY()));
          } catch {
            return false;
          }
        },
      })
    : undefined;
  if (catastrophe) appEl.append(catastrophe.el);

  // ---------------------------------------------------------------- Behaviour
  function log(text: string, kind: 'info' | 'warn' | 'error' | 'alarm' | 'instr' = 'info', simTime = frame.simTime): void {
    events.prepend(h('li', { className: kind }, h('time', {}, formatSimTime(simTime).replace('Day ', 'D')), text));
    while (events.children.length > 150) events.lastElementChild?.remove();
  }

  function render(): void {
    clock.textContent = formatSimTime(frame.simTime);
    pauseBtn.textContent = frame.paused ? '▶ Resume' : '❚❚ Pause';
    pauseBtn.classList.toggle('on', frame.paused);
    speedBtns.forEach((b, i) => b.classList.toggle('on', TIME_SCALES[i] === frame.timeScale && !frame.paused));
    const timeLocked = Boolean(crew && !crew.supervisor);
    pauseBtn.disabled = timeLocked;
    speedBtns.forEach((b, i) => (b.disabled = timeLocked || Boolean(crew?.rules.lockSpeed && TIME_SCALES[i] !== 1)));
    // The highlighted Resume button already says the simulation is paused; keep the header on one line.
    rate.textContent = !frame.paused && frame.lagging ? `Lagging (${frame.actualRate.toFixed(0)}×)` : '';
    rate.classList.toggle('lag', frame.lagging);
    for (const c of chips) c.update();
    // Another window may have restarted the plant.
    if (!menu.open && icSelect.value !== frame.initialCondition) icSelect.value = frame.initialCondition;
    const tripped = Boolean(ctx.value(ui.trip.tag));
    const emergency = Boolean(ui.emergency && ctx.value(ui.emergency.tag));
    const cause = ui.trip.causeTag ? ` · ${String(ctx.value(ui.trip.causeTag) ?? '')}` : '';
    tripChip.textContent = tripped ? `${ui.trip.label}${cause}` : emergency ? `${ui.emergency!.label} ACTIVE` : (ui.trip.normal ?? 'Reactor normal');
    updateOrderChip();
    tripChip.classList.toggle('on', tripped || emergency);
    const gs = gridState(ctx);
    gridChip.hidden = !gs;
    if (gs) {
      const dev = ctx.num('GRID.DEVIATION');
      gridChip.textContent =
        gs.status === 'complete'
          ? `Grid · final ${money(gs.score)}`
          : `Grid ${money(gs.profit)} · Δ ${Number.isFinite(dev) ? `${dev >= 0 ? '+' : '−'}${Math.abs(Math.round(dev))}` : '—'} MWe`;
      gridChip.classList.toggle('off', Number.isFinite(dev) && Math.abs(dev) > 20 && gs.status === 'running');
    }
    const scn = scenarioState(ctx);
    scnChip.hidden = !scn;
    if (scn) {
      const done = scn.objectives.filter((o) => o.done).length;
      scnChip.textContent =
        scn.status === 'running' ? `${scn.title} · ${done}/${scn.objectives.length}` : `${scn.title} · ${scn.status === 'passed' ? 'PASSED' : 'FAILED'}`;
      scnChip.className = `chip scn ${scn.status}`;
    }
    const m = mounted.get(active);
    if (m) for (const w of m.widgets) w.update();
    ann.update();
    advisor.update();
    tutorial.update();
  }

  /** Tutorial "show me": open the screen holding the widgets for these ids and make them pulse. */
  function highlight(ids: string[], screen: string): void {
    const sel = ids.map((id) => `[data-ref~="${CSS.escape(id)}"]`).join(',');
    if (!sel) return;
    const order = [screen, active, ...screens.map((s) => s.id)].filter(Boolean);
    const target = order.map((id) => mounted.get(id)).find((m) => m && m.el.querySelector(sel));
    if (!target) return;
    show(target.screen.id);
    const els = [...target.el.querySelectorAll<HTMLElement>(sel)];
    els[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    for (const e of els) {
      e.classList.remove('tut-highlight');
      void e.getBoundingClientRect();
      e.classList.add('tut-highlight');
      setTimeout(() => e.classList.remove('tut-highlight'), 6000);
    }
  }

  async function refreshTrends(): Promise<void> {
    try {
      await mounted.get(active)?.trends.refresh(ctx, span);
    } catch (err) {
      log(`Trend update failed: ${msg(err)}`, 'error');
    }
  }

  async function quickSave(): Promise<void> {
    try {
      localStorage.setItem(QUICKSAVE_KEY(), JSON.stringify(await client.save()));
      log('Quick saved');
    } catch (err) {
      log(`Quick save failed: ${msg(err)}`, 'error');
    }
  }
  async function quickLoad(): Promise<void> {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(QUICKSAVE_KEY());
    } catch {
      /* storage unavailable */
    }
    if (!raw) return log('No quick save found', 'warn');
    try {
      await load(JSON.parse(raw) as Snapshot, 'Quick loaded');
    } catch (err) {
      log(`Quick load failed: ${msg(err)}`, 'error');
    }
  }
  async function exportSave(): Promise<void> {
    const snap = await client.save();
    const a = h('a', {
      href: URL.createObjectURL(new Blob([JSON.stringify(snap)], { type: 'application/json' })),
      download: `${plant().storage}-${formatSimTime(frame.simTime).replace(/[^0-9a-z]+/gi, '-')}.json`,
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function load(snap: Snapshot, message: string, name = 'the save'): Promise<void> {
    const other = snap.modelId !== meta.modelId ? plantForModel(snap.modelId) : undefined;
    if (other) {
      // A save from the other plant: offer to switch to it.
      if (!confirm(`${name} is a save of ${other.unit} (${other.name}). Switch to ${other.unit} and load it? The plant here stops; save it first if you need it.`)) return;
      if (!stashLoad(snap, name)) throw new Error(`The save is too large to carry over. Switch to ${other.unit} from the Plant menu and import it there.`);
      location.assign(plantUrl(other.id));
      return;
    }
    await client.load(snap);
    icSelect.value = snap.initialCondition;
    log(message, 'info', snap.stepCount * meta.dt);
    void refreshTrends();
  }

  const offFrame = client.onFrame((f) => {
    frame = f;
    // While auto-dispatch drives the turbine, keep the manual load setpoint on the target so
    // switching auto-dispatch off is bumpless.
    const target = f.tags['GRID.TARGET'];
    const load = ui.loadInput;
    if (load && f.inputs['GRID.AUTO_DISPATCH'] && typeof target === 'number' && Number.isFinite(target) && (crew?.canOperate(load) ?? true)) {
      if (Math.abs(Number(f.inputs[load]) - target) > 0.5) client.setInput(load, target);
    }
    ann.noteEvents(
      f.events.flatMap((e) => (e.kind === 'message' ? [e.text] : [])),
      f.simTime,
    );
    for (const e of f.events) {
      if (e.kind === 'slowdown') log(`Slowed to 1× — ${e.reason}`, 'warn', f.simTime);
      else {
        const kind = e.private ? 'instr' : /TRIP|SAFETY INJECTION|ALARM/.test(e.text) ? 'alarm' : 'info';
        log(e.text, kind, f.simTime);
      }
    }
    checkAutoPause(f);
    catastrophe?.update(f);
    // A minimised or background window skips drawing; sounds still follow the alarms.
    updateSound(f.tags);
    if (!document.hidden) render();
  });
  const onVisible = () => {
    if (!document.hidden) render();
  };
  document.addEventListener('visibilitychange', onVisible);
  const offError = client.onError((m) => log(m, 'error'));
  const trendTimer = setInterval(() => {
    if (!document.hidden) void refreshTrends();
  }, 1000);

  /** Press a momentary input briefly (long enough for the simulation to see it). */
  const tap = (id: string) => {
    client.setInput(id, true);
    setTimeout(() => client.setInput(id, false), 150);
  };
  /** Nudge an analog input by `delta`, clamped to its range. */
  const nudge = (id: string, delta: number) => {
    const def = ctx.inputs.get(id);
    const v = Number(ctx.input(id)) + delta;
    client.setInput(id, Math.min(def?.max ?? Infinity, Math.max(def?.min ?? -Infinity, v)));
  };
  /** Held keys drive momentary inputs (rods) until released. */
  const HOLD_KEYS: Record<string, string> = Object.fromEntries(Object.entries(ui.holdKeys).filter(([, id]) => ctx.inputs.has(id)));
  const held = new Set<string>();
  const scaleReq = { scale: 1, at: -Infinity };
  const releaseAll = () => {
    for (const k of held) client.setInput(HOLD_KEYS[k]!, false);
    held.clear();
  };
  const onKey = (e: KeyboardEvent) => {
    sound.unlock();
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (help.isOpen()) {
      if (e.key === 'Escape' || e.key === '?') help.toggle(false);
      return;
    }
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (HOLD_KEYS[key]) {
      e.preventDefault();
      if (!e.repeat && !held.has(key)) {
        held.add(key);
        client.setInput(HOLD_KEYS[key], true);
      }
      return;
    }
    const plantKey = (ui.keys ?? []).find((k) => k.key === key && (!k.tap || ctx.inputs.has(k.tap)) && (!k.cycle || ctx.inputs.has(k.cycle)));
    const nudgeKey = ui.nudges.find((n) => (n.down.includes(key) || n.up.includes(key)) && ctx.inputs.has(n.input));
    if (e.repeat && !nudgeKey && !['[', ']'].includes(key)) return;
    if (e.key === ' ' && !(t instanceof HTMLButtonElement)) {
      e.preventDefault();
      client.setPaused(!frame.paused);
    } else if (e.key === ']' || e.key === '[') {
      // Quick repeated presses step from the last request, not the (not yet updated) frame.
      const cur = performance.now() - scaleReq.at < 500 ? scaleReq.scale : frame.timeScale;
      const i = TIME_SCALES.indexOf(cur as (typeof TIME_SCALES)[number]);
      const next = TIME_SCALES[Math.min(TIME_SCALES.length - 1, Math.max(0, i + (e.key === ']' ? 1 : -1)))]!;
      scaleReq.scale = next;
      scaleReq.at = performance.now();
      client.setTimeScale(next);
    } else if (key === 'a') tap('ALARM.ACK');
    else if (e.key === 'X' && e.shiftKey && ui.tripInput && ctx.inputs.has(ui.tripInput)) {
      tap(ui.tripInput);
      log(`${ui.trip.label}: manual (keyboard)`, 'alarm');
    } else if (nudgeKey) nudge(nudgeKey.input, (nudgeKey.down.includes(key) ? -1 : 1) * (e.shiftKey ? nudgeKey.big : nudgeKey.step));
    else if (key === 'm') setHorn(!sound.enabled);
    else if (key === 'h') setAdvisor(!advisorOn);
    else if (key === 't') themeBtn.click();
    else if (e.key === '?') help.toggle(true);
    else if (plantKey) {
      if (plantKey.tap) tap(plantKey.tap);
      if (plantKey.command) void client.command(plantKey.command);
      if (plantKey.cycle) {
        const opts = ctx.inputs.get(plantKey.cycle)?.options ?? [];
        const i = opts.findIndex((o) => o.value === Number(frame.inputs[plantKey.cycle!]));
        if (opts.length) client.setInput(plantKey.cycle, opts[(i + 1) % opts.length]!.value);
      }
    } else {
      const target = [...mounted.values()].find((m) => m.screen.key === e.key);
      if (target) show(target.screen.id);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (held.delete(key)) client.setInput(HOLD_KEYS[key]!, false);
  };
  const onGesture = () => sound.unlock();
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pointerdown', onGesture);
  window.addEventListener('keydown', onKey);

  /** Grey out controls this person may not operate (shared-session joiners). */
  function markLocks(): void {
    const joiner = crew?.mode === 'join';
    appEl.classList.toggle('crew-joiner', joiner);
    for (const e of main.querySelectorAll<HTMLElement>('[data-ref]')) {
      const ids = (e.dataset.ref ?? '').split(' ').filter((id) => ctx.inputs.has(id));
      const locked = joiner && ids.length > 0 && !ids.some((id) => crew!.canOperate(id));
      e.classList.toggle('crew-locked', locked);
      if (locked) e.title = 'Not your area in this session';
    }
  }
  function updateCrew(): void {
    if (!crew) return;
    crewBtn.textContent = `👥 ${crew.summary()}`;
    crewBtn.classList.toggle('on', crew.mode !== 'solo');
    crewBtn.classList.toggle('lost', crew.mode === 'join' && crew.join?.state !== 'admitted');
    markLocks();
    render();
  }
  if (crew) {
    cleanups.push(crew.onChange(updateCrew));
    cleanups.push(crew.onNotice((text, kind) => log(text, kind)));
    if (lobby) cleanups.push(() => lobby.dispose());
    updateCrew();
  }

  function dispose(): void {
    if (current === dispose) current = undefined;
    offFrame();
    offError();
    clearInterval(trendTimer);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKeyUp);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('blur', releaseAll);
    window.removeEventListener('pointerdown', onGesture);
    releaseAll();
    sound.dispose();
    masonry.disconnect();
    for (const c of cleanups) c();
  }

  icSelect.value = frame.initialCondition;
  show(windowScreen() ?? screens[0]!.id);
  current = dispose;
  // A link from the school (a bridge): highlight indications, and start a tutorial.
  {
    const q = new URLSearchParams(location.search);
    const focus = (q.get('focus') ?? '').split(',').filter(Boolean);
    if (focus.length) setTimeout(() => highlight(focus, active), 600);
    const tut = q.get('tutorial');
    if (tut && !(crew && !crew.supervisor) && !String(ctx.value('TUT.STATE') ?? '')) client.command('tutorial.start', { id: tut });
    if (focus.length || tut) {
      const url = new URL(location.href);
      url.searchParams.delete('focus');
      url.searchParams.delete('tutorial');
      history.replaceState(null, '', url);
    }
  }
  // A save carried over from the other plant.
  const pending = takePendingLoad(meta.modelId);
  if (pending) void load(pending.snap, `Loaded ${pending.name}`).catch((err: unknown) => log(`Load failed: ${msg(err)}`, 'error'));
  return dispose;
}

function button(label: string, onclick: () => void): HTMLButtonElement {
  const b = h('button', { type: 'button', className: 'hdr-btn' }, label);
  b.onclick = onclick;
  return b;
}

function msg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** The page for a plant, or the opening screen. */
function plantUrl(id?: string): string {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  if (id) url.searchParams.set('plant', id);
  return url.toString();
}

/** Plant menu entries for a grid session's desks: this window, or a new one. */
function deskButtons(d: DeskChoice): HTMLElement[] {
  const rows = d.options.map((o) => {
    const here = h('button', { type: 'button', className: `hdr-btn${o.id === d.current ? ' on' : ''}`, disabled: o.id === d.current, title: `Move this window to the ${o.label} desk` }, o.id === d.current ? `● ${o.label}` : o.label);
    here.onclick = () => d.open(o.id, false);
    const win = h('button', { type: 'button', className: 'hdr-btn', title: `Open the ${o.label} desk in a new window` }, '⧉');
    win.onclick = () => d.open(o.id, true);
    return h('div', { className: 'desk-row' }, here, win);
  });
  return [h('label', {}, 'Desk'), ...rows, h('hr')];
}
