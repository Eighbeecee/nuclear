/**
 * Joining a shared session: the screen shown instead of a local plant when
 * the page is opened with `?join` (or `?join=ROOMCODE` from a join link).
 * The person enters the host's room code (the connection is set up through
 * public Nostr relays), or pastes an invitation code and sends back a reply.
 *
 * Once the host lets this person in, the normal interface is mounted on a
 * SimClient that talks to the host's plant. This module also handles what
 * happens later: a dropped connection, the end of the session, and being
 * handed the plant (this window becomes the host).
 */
import { SimClient, type ClientView } from '../../engine/client';
import type { ModelMeta } from '../../engine/protocol';
import { JoinSession, type JoinEvent } from '../../engine/session/joinSession';
import type { SessionConfig } from '../../engine/session/policy';
import { formatRoom, isRoomCode, joinRoom, normaliseRoom, relayList } from '../../engine/session/nostr';
import { answerInvite, describeReach } from '../../engine/session/rtc';
import { SESSION_APP, type Link, type SessionMsg } from '../../engine/session/wire';
import { h } from '../dom';
import { Crew, checkIce, iceServers, joinUrl, loadCrewPrefs, readToken, saveCrewPrefs, writeToken } from './crew';

export interface JoinBoot {
  /** The control areas of the plant a model id belongs to. */
  configFor: (modelId: string) => SessionConfig | undefined;
  /** The plant id ('pwr', 'rbmk') of a model id. */
  plantFor: (modelId: string) => string | undefined;
  /** Title shown on the join screen. */
  brand: string;
  /** Mount that plant's interface on a client (replacing whatever is mounted). */
  mount: (client: SimClient, meta: ModelMeta, crew: Crew) => Promise<void>;
  /** A new local session id for a plant (when this window is handed the plant). */
  newSession: (plant: string) => string;
  /** This window's view of the host's simulation (a desk in a grid session). */
  view?: () => ClientView | undefined;
}

const msg = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** A banner across the top of the page (connection lost, session ended). */
function banner(text: string, kind: 'warn' | 'error', ...actions: HTMLElement[]): HTMLElement {
  document.querySelector('.crew-banner')?.remove();
  const el = h('div', { className: `crew-banner ${kind}`, role: 'alert' }, h('span', {}, text), ...actions);
  document.body.append(el);
  return el;
}

function homeButton(label = 'Run my own plant'): HTMLButtonElement {
  const b = h('button', { type: 'button', className: 'hdr-btn' }, label);
  b.onclick = () => {
    const url = new URL(location.href);
    url.search = '';
    location.assign(url.toString());
  };
  return b;
}

function againButton(): HTMLButtonElement {
  const b = h('button', { type: 'button', className: 'hdr-btn on' }, 'Join again');
  b.onclick = () => {
    const url = new URL(location.href);
    url.search = '?join';
    location.assign(url.toString());
  };
  return b;
}

export function bootJoin(root: HTMLElement, boot: JoinBoot): void {
  const prefs = loadCrewPrefs();
  const roomParam = normaliseRoom(new URLSearchParams(location.search).get('join') ?? '');

  // ---------------------------------------------------------------- form
  const status = h('p', { className: 'crew-status', role: 'status' });
  const nameInput = h('input', { type: 'text', value: prefs.name, maxLength: 40, placeholder: 'Your name', className: 'crew-input', required: true });
  const roomInput = h('input', { type: 'text', value: isRoomCode(roomParam) ? formatRoom(roomParam) : '', maxLength: 11, placeholder: 'ABCD-EFGH', className: 'crew-input crew-room-input', autocapitalize: 'characters', spellcheck: false });
  const joinRoomBtn = h('button', { type: 'button', className: 'hdr-btn on' }, 'Join');
  const inviteInput = h('textarea', { rows: 4, className: 'crew-input crew-code', placeholder: 'Paste the invitation code from the host' });
  const replyOut = h('textarea', { rows: 4, readOnly: true, className: 'crew-input crew-code' });
  const replyBox = h('div', { className: 'crew-reply', hidden: true });
  const replyReach = h('small');
  const iceInput = h('textarea', { value: prefs.ice, rows: 3, className: 'crew-input crew-code', placeholder: '[{"urls":"turn:turn.example.org:3478","username":"…","credential":"…"}]' });
  const iceError = h('span', { className: 'crew-error' });
  iceInput.onchange = () => {
    const err = checkIce(iceInput.value);
    iceError.textContent = err ?? '';
    if (!err) saveCrewPrefs({ ...loadCrewPrefs(), ice: iceInput.value.trim() });
  };
  const replyBtn = h('button', { type: 'button', className: 'hdr-btn on' }, 'Make my reply code');
  const copyReply = h('button', { type: 'button', className: 'hdr-btn' }, 'Copy');
  copyReply.onclick = () => void navigator.clipboard?.writeText(replyOut.value).then(() => (copyReply.textContent = 'Copied'));
  replyBox.append(h('label', {}, 'Send this reply code back to the host', replyOut), replyReach, h('div', { className: 'crew-row' }, copyReply));

  const name = () => nameInput.value.trim();
  const remember = () => saveCrewPrefs({ ...loadCrewPrefs(), name: name() });
  const needName = () => {
    if (name()) return false;
    status.textContent = 'Enter your name first: the crew sees it next to everything you do.';
    nameInput.focus();
    return true;
  };

  joinRoomBtn.onclick = async () => {
    if (needName()) return;
    const room = normaliseRoom(roomInput.value);
    if (!isRoomCode(room)) {
      status.textContent = 'A room code has 8 letters and digits, like ABCD-EFGH.';
      roomInput.focus();
      return;
    }
    remember();
    joinRoomBtn.disabled = replyBtn.disabled = true;
    status.textContent = 'Looking for the host…';
    try {
      const p = loadCrewPrefs();
      start(await joinRoom(SESSION_APP, room, relayList(p.relays), { iceServers: iceServers(p) }), room);
    } catch (err) {
      status.textContent = msg(err);
      joinRoomBtn.disabled = replyBtn.disabled = false;
    }
  };
  roomInput.onkeydown = (e) => {
    if (e.key === 'Enter') joinRoomBtn.click();
  };

  replyBtn.onclick = async () => {
    if (needName()) return;
    remember();
    replyBtn.disabled = true;
    status.textContent = 'Preparing your reply…';
    try {
      const { code, reach, link } = await answerInvite(inviteInput.value, { iceServers: iceServers(loadCrewPrefs()) });
      replyOut.value = code;
      const r = describeReach(reach);
      replyReach.textContent = r.text;
      replyReach.className = r.ok ? 'crew-ok' : 'crew-error';
      replyBox.hidden = false;
      status.textContent = 'Send the reply code to the host. This page connects as soon as they paste it.';
      start(await link);
    } catch (err) {
      status.textContent = msg(err);
      replyBtn.disabled = false;
    }
  };

  const roomSection = h(
    'section',
    { className: 'crew-section' },
    h('h3', {}, 'With a room code'),
    h('div', { className: 'crew-row crew-room-row' }, h('label', {}, 'Room code', roomInput), joinRoomBtn),
  );
  const inviteSection = h(
    'details',
    { className: 'crew-section crew-settings' },
    h('summary', {}, 'With an invitation code instead'),
    h('label', {}, 'Invitation code', inviteInput),
    h('div', { className: 'crew-row' }, replyBtn),
    replyBox,
  );
  root.replaceChildren(
    h(
      'div',
      { className: 'crew-join' },
      h(
        'div',
        { className: 'crew-dialog' },
        h('h2', {}, `Join a shared session`),
        h('p', { className: 'crew-intro' }, `${boot.brand}. The plant runs on the host's computer; you see every screen and operate the areas the host gives you.`),
        h('label', {}, 'Your name', nameInput),
        roomSection,
        inviteSection,
        h(
          'details',
          { className: 'crew-settings' },
          h('summary', {}, 'Connection settings'),
          h(
            'label',
            {},
            'TURN servers (JSON, optional)',
            iceInput,
            iceError,
            h('small', {}, 'If connecting fails, a TURN relay on either side gets through strict networks. Add it before making your reply code.'),
          ),
        ),
        status,
        h('div', { className: 'crew-row' }, homeButton('Back to my own plant')),
      ),
    ),
  );
  // A join link with the room code: go straight in once the name is known.
  if (isRoomCode(roomParam) && name()) joinRoomBtn.click();
  else (name() ? roomInput : nameInput).focus();

  // ---------------------------------------------------------------- session
  /** Connected: introduce this person to the host. `room` is the room code they came through, if any. */
  function start(link: Link, room?: string): void {
    let crew: Crew | undefined;
    let tookOver = false;
    let reconnecting = false;
    const js = new JoinSession({ configFor: boot.configFor, name: name(), token: readToken(), onEvent: (e) => void onEvent(e) });
    const client = new SimClient({ port: js.port, gate: js.gate, view: boot.view?.() });
    const ticker = setInterval(() => js.tick(), 1000);

    async function onEvent(e: JoinEvent): Promise<void> {
      if (tookOver) return;
      switch (e.kind) {
        case 'state':
          if (js.state === 'waiting') status.textContent = 'Waiting for the host to let you in…';
          if (js.state === 'admitted') {
            writeToken(js.token);
            document.querySelector('.crew-banner')?.remove();
          }
          if (js.state === 'lost') lost();
          crew?.changed();
          return;
        case 'roster':
          crew?.changed();
          return;
        case 'denied':
          crew?.notice(e.reason, 'warn');
          return;
        case 'ended':
          clearInterval(ticker);
          // After a hand-over the token keeps this person's place with the new host.
          writeToken(e.token);
          if (e.room) {
            // Handed over: follow the plant to its new host's room.
            banner(`${e.reason}. Joining their session…`, 'warn');
            setTimeout(() => location.assign(joinUrl(e.room!)), 800);
          } else if (crew) banner(e.reason, 'warn', againButton(), homeButton());
          else {
            status.textContent = e.reason;
            joinRoomBtn.disabled = replyBtn.disabled = false;
          }
          crew?.changed();
          return;
        case 'handover':
          return takeOver(e.msg);
      }
    }

    function lost(): void {
      if (!crew) {
        status.textContent = 'The connection to the host was lost.';
        return;
      }
      if (!room) {
        banner('Lost the connection to the host. Ask them for a new invitation code: they will let you straight back in.', 'error', againButton(), homeButton());
        return;
      }
      // Came through a room: keep knocking until the host is back (or the room is gone).
      banner('Lost the connection to the host. Reconnecting…', 'error', homeButton());
      if (reconnecting) return;
      reconnecting = true;
      const attempt = async () => {
        if (js.state !== 'lost') {
          reconnecting = false;
          return;
        }
        try {
          const p = loadCrewPrefs();
          js.attach(await joinRoom(SESSION_APP, room, relayList(p.relays), { iceServers: iceServers(p) }, 20_000));
          reconnecting = false;
        } catch {
          setTimeout(() => void attempt(), 3000);
        }
      };
      void attempt();
    }

    async function takeOver(m: Extract<SessionMsg, { t: 'handover' }>): Promise<void> {
      if (!confirm(`${m.from} is handing the plant to you. It will run on this computer and you become the shift supervisor. Take over?`)) {
        js.send({ t: 'handover-declined' });
        return;
      }
      tookOver = true;
      clearInterval(ticker);
      try {
        const plantId = boot.plantFor(m.snapshot.modelId);
        const config = boot.configFor(m.snapshot.modelId);
        if (!plantId || !config) throw new Error('This copy of the simulator does not have that plant');
        const local = new SimClient({ plant: plantId, session: boot.newSession(plantId), view: boot.view?.() });
        const meta = await local.ready;
        await local.load(m.snapshot);
        const next = new Crew(local, meta, config);
        next.startHosting({ rules: m.rules, known: m.people });
        // Open a room so the others can follow automatically.
        const opened = await next.openRoom();
        js.send({ t: 'handover-ready', room: opened?.room });
        setTimeout(() => js.leave(), 1500);
        history.replaceState(null, '', `${location.pathname}?plant=${plantId}`);
        if (!local.lastFrame) await new Promise<void>((resolve) => local.onFrame(() => resolve()));
        document.querySelector('.crew-banner')?.remove();
        await boot.mount(local, meta, next);
        next.notice(
          opened
            ? `You now hold the plant; the crew is following you to room ${formatRoom(opened.room)}.`
            : 'You now hold the plant. Send the others new invitation codes from the crew panel: they keep their places.',
          'warn',
        );
      } catch (err) {
        banner(`Could not take over the plant: ${msg(err)}`, 'error', homeButton());
      }
    }

    js.attach(link);
    status.textContent = 'Connected. Introducing you to the host…';
    void client.ready.then(async (meta) => {
      if (!client.lastFrame) await new Promise<void>((resolve) => client.onFrame(() => resolve()));
      if (tookOver) return;
      const config = boot.configFor(client.rawMeta?.modelId ?? meta.modelId);
      if (!config) {
        status.textContent = 'The host is running a plant this copy of the simulator does not have. Reload the page to update it.';
        js.leave();
        return;
      }
      crew = new Crew(client, meta, config, { session: js });
      await boot.mount(client, meta, crew);
      crew.notice(`Joined ${js.host}'s session as ${crew.accessText(js.access)}`);
    });
  }
}
