/**
 * The opening screen: choose Unit 1 (PWR) or Unit 2 (RBMK), carry on with the
 * last one, or join someone's shared session.
 */
import { PLANTS, plantInfo, type PlantInfo } from '../../plants';
import { formatRoom, isRoomCode, normaliseRoom } from '../../engine/session/nostr';
import { h, svg } from '../dom';
import { formatSimTime } from '../format';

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

// ---------------------------------------------------------------- screen

export function mountHome(root: HTMLElement): void {
  document.title = 'Control room simulators';
  const last = lastPlant();

  const cards = PLANTS.map((p) => {
    const saved = quickSaveTime(p);
    const start = h('button', { type: 'button', className: 'home-start' }, `Take the ${p.unit} desk`);
    start.onclick = () => go(`?plant=${p.id}`);
    return h(
      'article',
      { className: `home-card plant-${p.id}${last?.id === p.id ? ' last' : ''}` },
      h('div', { className: 'home-plate' }, p.unit.toUpperCase()),
      p.id === 'pwr' ? pwrPicture() : rbmkPicture(),
      h('h2', {}, p.name),
      h('p', { className: 'home-summary' }, p.summary),
      h('ul', { className: 'home-facts' }, ...p.facts.map((f) => h('li', {}, f))),
      h('div', { className: 'home-actions' }, start, saved ? h('span', { className: 'home-saved' }, `Quick save at ${saved}`) : null),
      h('a', { className: 'home-guide', href: `${GUIDES}/${p.id}-operator-guide.md`, target: '_blank', rel: 'noopener' }, 'Operator guide ↗'),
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
        h('p', {}, 'Two reactor simulators with the same desk: run a plant alone, or as a crew with people on other computers.'),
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
