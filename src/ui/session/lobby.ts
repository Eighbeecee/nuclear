/**
 * The crew panel: start or join a shared session, let people in, give them
 * roles and control areas, hand the plant over, and end the session.
 */
import { h } from '../dom';
import { DEFAULT_RELAYS, formatRoom } from '../../engine/session/nostr';
import { describeReach } from '../../engine/session/rtc';
import type { PeerView } from '../../engine/session/hostSession';
import { operates } from '../../engine/session/policy';
import type { Access } from '../../engine/session/wire';
import { checkIce, saveCrewPrefs, type Crew } from './crew';

export interface Lobby {
  el: HTMLElement;
  toggle(open?: boolean): void;
  isOpen(): boolean;
  dispose(): void;
}

const msg = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function copy(text: string, btn: HTMLButtonElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    const was = btn.textContent;
    btn.textContent = 'Copied';
    setTimeout(() => (btn.textContent = was), 1200);
  } catch {
    /* clipboard blocked: the text is selectable */
  }
}

export function createLobby(crew: Crew): Lobby {
  const body = h('div', { className: 'crew-body' });
  const close = h('button', { type: 'button', className: 'hdr-btn crew-close', ariaLabel: 'Close' }, '✕');
  const dialog = h(
    'div',
    { className: 'crew-dialog', role: 'dialog', ariaModal: 'true', ariaLabel: 'Shared session' },
    h('div', { className: 'crew-head' }, h('h2', {}, 'Shared session'), close),
    body,
  );
  const el = h('div', { className: 'kb-overlay crew-overlay', hidden: true }, dialog);
  el.addEventListener('pointerdown', (e) => {
    if (e.target === el) toggle(false);
  });
  close.onclick = () => toggle(false);

  // ---------------------------------------------------------------- persistent inputs
  const prefs = crew.prefs;
  const nameInput = h('input', { type: 'text', value: prefs.name, maxLength: 40, placeholder: 'Your name', className: 'crew-input' });
  const iceInput = h('textarea', { value: prefs.ice, rows: 3, className: 'crew-input crew-code', placeholder: '[{"urls":"turn:turn.example.org:3478","username":"…","credential":"…"}]' });
  const iceError = h('span', { className: 'crew-error' });
  const relaysInput = h('textarea', { value: prefs.relays, rows: 3, className: 'crew-input crew-code', placeholder: DEFAULT_RELAYS.join('\n') });
  const save = () => {
    const err = checkIce(iceInput.value);
    iceError.textContent = err ?? '';
    saveCrewPrefs({ name: nameInput.value.trim(), relays: relaysInput.value.trim(), ice: err ? crew.prefs.ice : iceInput.value.trim() });
  };
  nameInput.onchange = save;
  iceInput.onchange = save;
  relaysInput.onchange = save;
  const settings = h(
    'details',
    { className: 'crew-settings' },
    h('summary', {}, 'Connection settings'),
    h(
      'label',
      {},
      'Nostr relays for room codes (one per line)',
      relaysInput,
      h('small', {}, 'Room codes find each other through these public relays; they only carry the encrypted connection set-up. Leave empty for the defaults shown.'),
    ),
    h(
      'label',
      {},
      'TURN servers (JSON, optional)',
      iceInput,
      iceError,
      h(
        'small',
        {},
        'Most connections between different home networks work directly. Two people on the same network, mobile data, and office or school networks may need a TURN relay; adding one on either side is enough.',
      ),
    ),
  );

  // Manual invitation (host).
  const inviteCode = h('textarea', { readOnly: true, rows: 3, className: 'crew-input crew-code' });
  const replyInput = h('textarea', { rows: 3, className: 'crew-input crew-code', placeholder: 'Paste their reply code here' });
  const inviteStatus = h('span', { className: 'crew-status' });
  const copyInvite = h('button', { type: 'button', className: 'hdr-btn' }, 'Copy');
  copyInvite.onclick = () => void copy(inviteCode.value, copyInvite);
  const connectBtn = h('button', { type: 'button', className: 'hdr-btn on' }, 'Connect');
  connectBtn.onclick = async () => {
    inviteStatus.textContent = 'Connecting…';
    try {
      await crew.acceptReply(replyInput.value);
      replyInput.value = '';
      inviteStatus.textContent = 'Connected; they will appear below';
    } catch (err) {
      inviteStatus.textContent = msg(err);
    }
  };

  /** Whether the by-hand invitation section is open (kept across redraws once the person toggles it). */
  let byHandOpen: boolean | undefined;

  // ---------------------------------------------------------------- views
  function soloView(): Node[] {
    const start = h('button', { type: 'button', className: 'hdr-btn on' }, 'Start a session');
    start.onclick = () => {
      save();
      crew.startHosting();
      void crew.openRoom();
    };
    const joinBtn = h('button', { type: 'button', className: 'hdr-btn' }, 'Join someone’s session…');
    joinBtn.onclick = () => {
      save();
      if (!confirm('Joining shows someone else’s plant in this window. Your own plant here will be closed (save first if you need it). Continue?')) return;
      const url = new URL(location.href);
      url.search = '?join';
      location.assign(url.toString());
    };
    return [
      h('p', { className: 'crew-intro' }, 'Run this plant together with people on other computers and networks. You host: the plant runs in your browser and you are the shift supervisor. Others join, watch every screen, and operate the areas you give them.'),
      h('label', {}, 'Your name', nameInput),
      h('div', { className: 'crew-row' }, start, joinBtn),
      settings,
    ];
  }

  function hostView(): Node[] {
    const host = crew.host!;
    const nodes: Node[] = [];
    // Inviting.
    const invite = h('section', { className: 'crew-section' }, h('h3', {}, 'Invite people'));
    if (crew.room) {
      const link = crew.joinLink()!;
      const copyLink = h('button', { type: 'button', className: 'hdr-btn' }, 'Copy join link');
      copyLink.onclick = () => void copy(link, copyLink);
      const copyCode = h('button', { type: 'button', className: 'hdr-btn' }, 'Copy code');
      const code = formatRoom(crew.room.room);
      copyCode.onclick = () => void copy(code, copyCode);
      const r = crew.room.relays();
      invite.append(
        h('div', { className: 'crew-room' }, h('span', {}, 'Room code'), h('b', {}, code)),
        h('div', { className: 'crew-row' }, copyLink, copyCode),
        h(
          'small',
          { className: r.connected ? '' : 'crew-error' },
          r.connected
            ? `Send the code or the link. You decide who comes in. (${r.connected} of ${r.total} relays connected.)`
            : 'Lost contact with every relay; reconnecting. People already in are not affected.',
        ),
      );
    } else if (crew.openingRoom) invite.append(h('p', { className: 'crew-status' }, 'Opening a room code…'));
    else {
      const retry = h('button', { type: 'button', className: 'hdr-btn' }, crew.roomError ? 'Try again' : 'Open a room code');
      retry.onclick = () => void crew.openRoom();
      invite.append(h('div', { className: 'crew-row' }, retry));
      if (crew.roomError) invite.append(h('small', { className: 'crew-error' }, `${crew.roomError} Invitation codes below still work.`));
    }
    const byHand = h('details', { className: 'crew-settings', open: byHandOpen ?? (Boolean(crew.invite) || !crew.room) }, h('summary', {}, 'Or invite with a code by hand (no relays)'));
    byHand.ontoggle = () => (byHandOpen = byHand.open);
    invite.append(byHand);
    const newInvite = h('button', { type: 'button', className: 'hdr-btn' }, crew.invite ? 'New invitation code' : 'Make an invitation code');
    newInvite.onclick = () => {
      inviteStatus.textContent = 'Preparing…';
      crew
        .newInvite()
        .then(() => (inviteStatus.textContent = ''))
        .catch((err: unknown) => (inviteStatus.textContent = msg(err)));
    };
    byHand.append(h('div', { className: 'crew-row' }, newInvite, h('small', {}, 'One code each way, by chat or e-mail. Make one code per person.')));
    if (crew.invite) {
      inviteCode.value = crew.invite.code;
      const reach = describeReach(crew.invite.reach);
      byHand.append(
        h('label', {}, '1. Send this invitation code', inviteCode),
        h('small', { className: reach.ok ? 'crew-ok' : 'crew-error' }, reach.text),
        h('div', { className: 'crew-row' }, copyInvite),
        h('label', {}, '2. Paste the reply code they send back', replyInput),
        h('div', { className: 'crew-row' }, connectBtn, inviteStatus),
      );
    } else {
      // A used or cancelled invitation must not be copied again.
      inviteCode.value = '';
      byHand.append(inviteStatus);
    }
    nodes.push(invite);

    // People.
    const people = host.people();
    const list = h('section', { className: 'crew-section' }, h('h3', {}, 'Crew'));
    list.append(h('div', { className: 'crew-person' }, h('div', { className: 'crew-who' }, h('b', {}, host.hostName), h('span', {}, host.rules.instructor ? 'Instructor (you)' : 'Shift supervisor (you)'))));
    if (!people.length) list.append(h('p', { className: 'crew-empty' }, 'Nobody has joined yet.'));
    for (const p of people) list.append(personRow(p));
    nodes.push(list);

    // Rules.
    const ffa = h('input', { type: 'checkbox', checked: host.rules.freeForAll });
    ffa.onchange = () => crew.setRules({ freeForAll: ffa.checked });
    const lock = h('input', { type: 'checkbox', checked: host.rules.lockSpeed });
    lock.onchange = () => crew.setRules({ lockSpeed: lock.checked });
    const instr = h('input', { type: 'checkbox', checked: Boolean(host.rules.instructor) });
    instr.onchange = () => crew.setRules({ instructor: instr.checked });
    const end = h('button', { type: 'button', className: 'hdr-btn crew-danger' }, 'End session');
    end.onclick = () => {
      if (confirm('End the session for everyone? The plant keeps running here.')) crew.endHosting();
    };
    nodes.push(
      h(
        'section',
        { className: 'crew-section' },
        h('h3', {}, 'Rules'),
        h('label', { className: 'crew-check' }, ffa, 'Free for all: every operator may use every control'),
        h('label', { className: 'crew-check' }, lock, 'Keep the plant at 1× (crew training)'),
        h('label', { className: 'crew-check' }, instr, 'Instructor mode: I am the instructor. The crew does not see faults, malfunctions, the scenario or my notes, and one of them can be the shift supervisor'),
        h('div', { className: 'crew-row' }, end),
      ),
      settings,
    );
    return nodes;
  }

  function personRow(p: PeerView): HTMLElement {
    const host = crew.host!;
    const status = p.status === 'waiting' ? 'asks to join' : p.status === 'away' ? 'connection lost' : crew.accessText(p.access);
    const row = h('div', { className: `crew-person ${p.status}` }, h('div', { className: 'crew-who' }, h('b', {}, p.name), h('span', {}, status)));
    if (p.status === 'waiting') {
      const asOp = h('button', { type: 'button', className: 'hdr-btn on' }, 'Let in as operator');
      asOp.onclick = () => host.admit(p.id, { role: 'operator', areas: [] });
      const asObs = h('button', { type: 'button', className: 'hdr-btn' }, 'as observer');
      asObs.onclick = () => host.admit(p.id, { role: 'observer', areas: [] });
      const no = h('button', { type: 'button', className: 'hdr-btn' }, 'Turn away');
      no.onclick = () => host.refuse(p.id);
      row.append(h('div', { className: 'crew-row' }, asOp, asObs, no));
      return row;
    }
    const set = (a: Access) => host.setAccess(p.id, a);
    const role = h(
      'select',
      { className: 'hdr-select' },
      ...(host.rules.instructor ? [h('option', { value: 'supervisor' }, 'Shift supervisor')] : []),
      h('option', { value: 'operator' }, 'Operator'),
      h('option', { value: 'observer' }, 'Observer'),
    );
    role.value = p.access.role;
    role.onchange = () => set({ role: role.value as Access['role'], areas: role.value === 'observer' ? [] : p.access.areas });
    const areas = h('div', { className: 'crew-areas' });
    if (operates(p.access)) {
      for (const a of crew.config.areas) {
        const box = h('input', { type: 'checkbox', checked: p.access.areas.includes(a.id) });
        box.onchange = () => set({ role: p.access.role, areas: box.checked ? [...p.access.areas, a.id] : p.access.areas.filter((x) => x !== a.id) });
        areas.append(h('label', { className: 'crew-check' }, box, a.label));
      }
    }
    const actions = h('div', { className: 'crew-row' }, role);
    if (p.status === 'connected') {
      const hand = h('button', { type: 'button', className: 'hdr-btn' }, 'Hand over the plant');
      hand.onclick = () => {
        if (confirm(`Hand the plant to ${p.name}? It moves to their computer and they become the supervisor.${crew.room ? ' Everyone follows automatically.' : ' The others then rejoin with an invitation code from them, keeping their places.'}`))
          void crew.handover(p.id);
      };
      actions.append(hand);
    }
    const remove = h('button', { type: 'button', className: 'hdr-btn' }, 'Remove');
    remove.onclick = () => host.remove(p.id);
    actions.append(remove);
    row.append(areas, actions);
    return row;
  }

  function joinView(): Node[] {
    const j = crew.join!;
    const leave = h('button', { type: 'button', className: 'hdr-btn crew-danger' }, 'Leave session');
    leave.onclick = () => {
      if (!confirm('Leave this session?')) return;
      j.leave();
      const url = new URL(location.href);
      url.search = '';
      location.assign(url.toString());
    };
    const list = h('section', { className: 'crew-section' }, h('h3', {}, 'Crew'));
    for (const r of j.roster) {
      const what =
        r.id === 'host'
          ? r.role === 'instructor'
            ? 'Instructor (host)'
            : 'Shift supervisor (host)'
          : r.status === 'waiting' ? 'asks to join' : r.status === 'away' ? 'connection lost' : crew.accessText({ role: r.role === 'instructor' ? 'observer' : r.role, areas: r.areas });
      list.append(h('div', { className: `crew-person ${r.status}` }, h('div', { className: 'crew-who' }, h('b', {}, r.id === j.id ? `${r.name} (you)` : r.name), h('span', {}, what))));
    }
    return [
      h('p', { className: 'crew-intro' }, j.rules.instructor
          ? `You are in ${j.host}'s training session as ${crew.accessText(j.access)}. ${j.host} is the instructor: the plant runs on their computer, they control time, and whatever happens to the plant is for the crew to find out.`
          : `You are in ${j.host}'s session as ${crew.accessText(j.access)}. The plant runs on the host's computer; the host controls time, restarts and scenarios.`),
      list,
      h('div', { className: 'crew-row' }, leave),
    ];
  }

  function render(): void {
    // Keep typing undisturbed: only rebuild while nothing in the panel has focus.
    if (el.hidden) return;
    const focused = dialog.contains(document.activeElement) && document.activeElement instanceof HTMLTextAreaElement;
    if (focused && document.activeElement !== inviteCode) return;
    body.replaceChildren(...(crew.mode === 'host' ? hostView() : crew.mode === 'join' ? joinView() : soloView()));
  }

  const off = crew.onChange(render);
  function toggle(open = el.hidden): void {
    el.hidden = !open;
    if (open) render();
  }
  return { el, toggle, isOpen: () => !el.hidden, dispose: off };
}
