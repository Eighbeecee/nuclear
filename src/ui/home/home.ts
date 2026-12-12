/**
 * The opening screen: choose Unit 1 (PWR) or Unit 2 (RBMK), carry on with the
 * last one, or join someone's shared session.
 */
import { PLANTS, plantInfo, type PlantInfo } from '../../plants';
import { formatRoom, isRoomCode, normaliseRoom } from '../../engine/session/nostr';
import { h, svg } from '../dom';
import { formatSimTime } from '../format';
import { DESIGNS, type CoreDesign } from '../../plants/rbmk/sim/params';

const LAST_KEY = 'unit.last-plant';
const GUIDES = 'https://github.com/Eighbeecee/nuclear/blob/HEAD/docs';

export function rememberPlant(id: string): void {
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {
    /* storage unavailable */
  }
}

function lastPlant(): PlantInfo | undefined {
  try {
    return plantInfo(localStorage.getItem(LAST_KEY) ?? '');
  } catch {
    return undefined;
  }
}

/** The quick save's plant time, read without parsing the whole save. */
function quickSaveTime(p: PlantInfo): string | undefined {
  try {
    const raw = localStorage.getItem(`${p.storage}.quicksave`);
    const steps = raw ? /"stepCount":(\d+)/.exec(raw)?.[1] : undefined;
    return steps ? formatSimTime(Number(steps) * 0.05) : undefined;
  } catch {
    return undefined;
  }
}

/** Theme for both plants' windows (each plant keeps its own, as before). */
function theme(): 'modern' | 'retro' {
  try {
    return PLANTS.some((p) => localStorage.getItem(`${p.storage}.theme`) === 'retro') ? 'retro' : 'modern';
  } catch {
    return 'modern';
  }
}
function setTheme(t: 'modern' | 'retro'): void {
  try {
    for (const p of PLANTS) localStorage.setItem(`${p.storage}.theme`, t);
  } catch {
    /* storage unavailable */
  }
}

// ---------------------------------------------------------------- Unit 2's core

const CORE_KEY = 'unit2.core';
const CORE_TEXT: Record<CoreDesign, string> = {
  upgrade: 'As rebuilt after 1986: a small void effect, more absorbers, faster rods, a margin of at least 30 rods.',
  '1986': 'The core of the accident: a large positive void effect, and rods that first add reactivity as they enter.',
};

function chosenCore(): CoreDesign {
  try {
    const v = localStorage.getItem(CORE_KEY);
    return v && v in DESIGNS ? (v as CoreDesign) : 'upgrade';
  } catch {
    return 'upgrade';
  }
}

/** The core choice on Unit 2's card: Unit 2 starts with the chosen core. */
function corePicker(): HTMLElement {
  const note = h('small', { className: 'home-core-note' });
  const ids = Object.keys(DESIGNS) as CoreDesign[];
  const order = ids.sort((a) => (a === 'upgrade' ? -1 : 1));
  const segs = order.map((id) => {
    const b = h('button', { type: 'button', className: 'home-seg' }, DESIGNS[id].label);
    b.onclick = () => {
      try {
        localStorage.setItem(CORE_KEY, id);
      } catch {
        /* storage unavailable */
      }
      render();
    };
    return { id, b };
  });
  const render = () => {
    const c = chosenCore();
    for (const x of segs) {
      x.b.classList.toggle('on', x.id === c);
      x.b.setAttribute('aria-pressed', String(x.id === c));
    }
    note.textContent = CORE_TEXT[c];
  };
  render();
  return h('div', { className: 'home-core' }, h('span', { className: 'home-core-label' }, 'Core'), h('div', { className: 'home-segs', role: 'group', ariaLabel: 'Unit 2 core' }, ...segs.map((x) => x.b)), note);
}

const go = (search: string) => {
  const url = new URL(location.href);
  url.search = search;
  url.hash = '';
  location.assign(url.toString());
};

// ---------------------------------------------------------------- illustrations

/** Unit 1: containment, reactor vessel, a steam generator and the pressurizer. */
function pwrPicture(): SVGSVGElement {
  const s = svg('svg', { viewBox: '0 0 240 120', class: 'home-pic', role: 'img', 'aria-label': 'Pressurized water reactor' });
  s.append(
    svg('path', { d: 'M20 112 V58 A100 46 0 0 1 220 58 V112 Z', class: 'hp-dome' }),
    svg('rect', { x: 52, y: 54, width: 34, height: 52, rx: 15, class: 'hp-vessel' }),
    svg('rect', { x: 59, y: 70, width: 20, height: 26, class: 'hp-core' }),
    ...[63, 69, 75].map((x) => svg('line', { x1: x, x2: x, y1: 48, y2: 84, class: 'hp-rod' })),
    svg('rect', { x: 146, y: 40, width: 24, height: 66, rx: 12, class: 'hp-sg' }),
    svg('rect', { x: 112, y: 48, width: 14, height: 34, rx: 7, class: 'hp-pzr' }),
    svg('path', { d: 'M86 70 H146', class: 'hp-hot' }),
    svg('path', { d: 'M146 96 H100 Q92 96 86 92', class: 'hp-cold' }),
    svg('path', { d: 'M126 66 H137 V70', class: 'hp-surge' }),
    svg('path', { d: 'M158 40 V22 H232', class: 'hp-steam' }),
  );
  return s;
}

/** Unit 2: the core seen from above, its channels and a few lit rod lamps. */
function rbmkPicture(): SVGSVGElement {
  const s = svg('svg', { viewBox: '0 0 240 120', class: 'home-pic', role: 'img', 'aria-label': 'RBMK core from above' });
  s.append(svg('circle', { cx: 120, cy: 60, r: 54, class: 'hp-reactor' }));
  const lit = new Set(['2,5', '5,2', '8,5', '5,8', '5,5', '3,3', '7,7', '3,7', '7,3']);
  for (let i = 0; i <= 10; i++) {
    for (let j = 0; j <= 10; j++) {
      const x = 120 + (i - 5) * 9.4;
      const y = 60 + (j - 5) * 9.4;
      if ((x - 120) ** 2 + (y - 60) ** 2 > 49 ** 2) continue;
      s.append(svg('rect', { x: x - 3, y: y - 3, width: 6, height: 6, rx: 1, class: lit.has(`${i},${j}`) ? 'hp-lamp' : 'hp-chan' }));
    }
  }
  s.append(svg('rect', { x: 10, y: 22, width: 36, height: 16, rx: 8, class: 'hp-drum' }), svg('rect', { x: 194, y: 22, width: 36, height: 16, rx: 8, class: 'hp-drum' }));
  s.append(svg('path', { d: 'M28 38 V96 H66', class: 'hp-cold' }), svg('path', { d: 'M212 38 V96 H174', class: 'hp-cold' }));
  return s;
}

/** The grid: a busbar with generators along it, lit when on line, and a load. */
function gridPicture(): SVGSVGElement {
  const s = svg('svg', { viewBox: '0 0 240 120', class: 'home-pic', role: 'img', 'aria-label': 'Grid one-line diagram' });
  s.append(svg('line', { x1: 16, x2: 224, y1: 70, y2: 70, class: 'hp-bus' }));
  [30, 62, 94, 126, 158, 190, 214].forEach((x, i) => {
    const on = i !== 4;
    s.append(svg('line', { x1: x, x2: x, y1: 36, y2: 70, class: on ? 'hp-feed' : 'hp-feed off' }), svg('circle', { cx: x, cy: 28, r: 9, class: i < 2 ? 'hp-gen nuclear' : on ? 'hp-gen' : 'hp-gen off' }));
  });
  s.append(svg('line', { x1: 110, x2: 110, y1: 70, y2: 96, class: 'hp-feed' }), svg('path', { d: 'M100 96 L120 96 L110 110 Z', class: 'hp-load' }));
  return s;
}

/** The school: an open book with a chain reaction sketched on it. */
function schoolPicture(): SVGSVGElement {
  const s = svg('svg', { viewBox: '0 0 240 120', class: 'home-pic', role: 'img', 'aria-label': 'An open book' });
  s.append(svg('path', { d: 'M40 24 Q80 14 120 26 Q160 14 200 24 V104 Q160 94 120 106 Q80 94 40 104 Z', class: 'hp-book' }), svg('line', { x1: 120, x2: 120, y1: 26, y2: 106, class: 'hp-spine' }));
  for (let k = 0; k < 5; k++) s.append(svg('line', { x1: 52, x2: 108, y1: 40 + k * 12, y2: 38 + k * 12, class: 'hp-line' }));
  s.append(svg('circle', { cx: 146, cy: 60, r: 9, class: 'hp-atom' }));
  for (const [x, y] of [[176, 40], [182, 64], [172, 86]] as const) s.append(svg('line', { x1: 155, x2: x - 5, y1: 60, y2: y, class: 'hp-n' }), svg('circle', { cx: x, cy: y, r: 3.5, class: 'hp-neutron' }));
  s.append(svg('circle', { cx: 132, cy: 60, r: 3.5, class: 'hp-neutron' }));
  return s;
}

/** Unit 3: the tokamak's cross-section, the plasma glowing inside its vessel and field coil. */
function fusionPicture(): SVGSVGElement {
  const s = svg('svg', { viewBox: '0 0 240 120', class: 'home-pic', role: 'img', 'aria-label': 'Tokamak cross-section' });
  const d = (cx: number, cy: number, a: number, k: number) => `M ${cx + a} ${cy} C ${cx + a} ${cy - k * a * 1.1}, ${cx - a * 0.6} ${cy - k * a}, ${cx - a} ${cy} C ${cx - a * 0.6} ${cy + k * a}, ${cx + a} ${cy + k * a * 1.1}, ${cx + a} ${cy} Z`;
  s.append(
    svg('path', { d: d(124, 60, 46, 1.05), class: 'hp-tf' }),
    svg('rect', { x: 60, y: 14, width: 9, height: 92, rx: 2, class: 'hp-cs' }),
    svg('path', { d: d(124, 60, 34, 1.15), class: 'hp-vessel' }),
    svg('path', { d: d(126, 58, 24, 1.3), class: 'hp-plasma' }),
    svg('circle', { cx: 112, cy: 98, r: 2.5, class: 'hp-strike' }),
    svg('circle', { cx: 134, cy: 99, r: 2.5, class: 'hp-strike' }),
  );
  return s;
}

const PICTURE: Record<string, () => SVGSVGElement> = { pwr: pwrPicture, rbmk: rbmkPicture, fusion: fusionPicture, grid: gridPicture, school: schoolPicture };
const START: Record<string, string> = { grid: 'Take the dispatcher’s desk', school: 'Open the course' };

// ---------------------------------------------------------------- screen

export function mountHome(root: HTMLElement): void {
  document.title = 'Control room simulators';
  const last = lastPlant();

  const cards = PLANTS.map((p) => {
    const saved = quickSaveTime(p);
    const start = h('button', { type: 'button', className: 'home-start' }, START[p.id] ?? `Take the ${p.unit} desk`);
    // Unit 2 starts with the core chosen on its card.
    start.onclick = () => go(p.id === 'rbmk' ? `?plant=rbmk&core=${chosenCore()}` : `?plant=${p.id}`);
    return h(
      'article',
      { className: `home-card plant-${p.id}${last?.id === p.id ? ' last' : ''}` },
      h('div', { className: 'home-plate' }, p.unit.toUpperCase()),
      (PICTURE[p.id] ?? rbmkPicture)(),
      h('h2', {}, p.name),
      h('p', { className: 'home-summary' }, p.summary),
      h('ul', { className: 'home-facts' }, ...p.facts.map((f) => h('li', {}, f))),
      p.id === 'rbmk' ? corePicker() : null,
      h('div', { className: 'home-actions' }, start, saved ? h('span', { className: 'home-saved' }, `Quick save at ${saved}`) : null),
      p.id === 'pwr' || p.id === 'rbmk' ? h('a', { className: 'home-guide', href: `${GUIDES}/${p.id}-operator-guide.md`, target: '_blank', rel: 'noopener' }, 'Operator guide ↗') : null,
    );
  });

  // Carry on where you left off.
  const resume = last
    ? (() => {
        const b = h('button', { type: 'button', className: 'home-continue' }, `Continue with ${last.unit} (${last.name}) →`);
        b.onclick = () => go(`?plant=${last.id}`);
        return b;
      })()
    : null;

  // Join someone else's session.
  const room = h('input', { type: 'text', className: 'crew-input crew-room-input', placeholder: 'ABCD-EFGH', maxLength: 11, autocapitalize: 'characters', spellcheck: false, ariaLabel: 'Room code' });
  const join = h('button', { type: 'button', className: 'hdr-btn on' }, 'Join');
  const joinNote = h('small', { className: 'home-note' });
  const doJoin = () => {
    const code = normaliseRoom(room.value);
    if (!isRoomCode(code)) {
      joinNote.textContent = 'A room code has 8 letters and digits, like ABCD-EFGH.';
      return;
    }
    go(`?join=${formatRoom(code)}`);
  };
  join.onclick = doJoin;
  room.onkeydown = (e) => e.key === 'Enter' && doJoin();
  const byInvite = h('a', { href: '?join', className: 'home-link' }, 'I have an invitation code instead');

  // Panel style for both plants.
  const styles = (['modern', 'retro'] as const).map((t) => {
    const b = h('button', { type: 'button', className: `home-seg${theme() === t ? ' on' : ''}` }, t === 'modern' ? 'Modern HMI' : 'Retro control board');
    b.onclick = () => {
      setTheme(t);
      for (const x of styles) x.classList.toggle('on', x === b);
    };
    return b;
  });

  root.replaceChildren(
    h(
      'div',
      { className: 'home' },
      h(
        'header',
        { className: 'home-head' },
        h('h1', {}, 'Control room'),
        h('p', {}, 'Two fission reactors and a fusion plant, a grid control centre that all three feed, and a course on how reactors work. Run a plant alone, or as a crew with people on other computers.'),
        last
          ? null
          : h('p', { className: 'home-new' }, 'New here? ', h('a', { href: '?plant=school' }, 'Start with Reactor school →'), ' It teaches the physics behind both plants, then sends you to the controls.'),
        resume,
      ),
      h('div', { className: 'home-cards' }, ...cards),
      h(
        'section',
        { className: 'home-bottom' },
        h('div', { className: 'home-join' }, h('h3', {}, 'Join a crew'), h('div', { className: 'crew-row' }, room, join), joinNote, byInvite),
        h('div', { className: 'home-style' }, h('h3', {}, 'Panels'), h('div', { className: 'home-segs', role: 'group', ariaLabel: 'Panel style' }, ...styles), h('small', { className: 'home-note' }, 'Switch any window later with T.')),
      ),
    ),
  );
}
