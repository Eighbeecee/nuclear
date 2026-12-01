/**
 * Shared sessions in the browser: the crew controller one window holds.
 *
 * - Solo: the plant runs here and nobody else is connected.
 * - Host: the plant runs here and others join with a room code (connection
 *   set-up through public Nostr relays) or an invitation code (one code each
 *   way, sent by chat). The host is the shift supervisor.
 * - Join: the plant runs on someone else's computer; this window shows it and
 *   operates whatever areas the host has given this person.
 */
import type { SimClient } from '../../engine/client';
import type { ModelMeta } from '../../engine/protocol';
import { HostSession, type SimPort } from '../../engine/session/hostSession';
import type { JoinSession } from '../../engine/session/joinSession';
import type { SessionConfig } from '../../engine/session/policy';
import { hostRoom, relayList, type HostedRoom } from '../../engine/session/nostr';
import { DEFAULT_ICE, createInvite, type PendingInvite } from '../../engine/session/rtc';
import { DEFAULT_RULES, SESSION_APP, type Access, type HandoverPerson, type SessionRules } from '../../engine/session/wire';

export interface CrewPrefs {
  name: string;
  /** Nostr relays for room codes, one per line; empty for the defaults. */
  relays: string;
  /** Extra ICE servers (TURN), as JSON. Empty for the default public STUN server. */
  ice: string;
}

/** Crew settings are shared by both plants. */
const PREFS_KEY = 'unit.crew';
/** Where each plant kept them before the two apps were combined (read once if nothing newer). */
const OLD_PREFS_KEYS = ['unit1-pwr.crew', 'unit2-rbmk.crew'];
const TOKEN_KEY = 'unit.crew.token';

/**
 * This tab's place in a crew: sent when joining, so a host who knows it (after
 * a dropped connection, a reload or a hand-over) lets the person straight back
 * in with the same areas.
 */
export function readToken(): string | undefined {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function writeToken(token: string | undefined): void {
  if (!token) return;
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage unavailable: the host will be asked again */
  }
}

export function loadCrewPrefs(): CrewPrefs {
  let saved: Partial<CrewPrefs> = {};
  try {
    const raw = localStorage.getItem(PREFS_KEY) ?? OLD_PREFS_KEYS.map((k) => localStorage.getItem(k)).find(Boolean) ?? '{}';
    saved = JSON.parse(raw) as Partial<CrewPrefs>;
  } catch {
    /* storage unavailable */
  }
  return { name: saved.name ?? '', relays: saved.relays ?? '', ice: saved.ice ?? '' };
}

export function saveCrewPrefs(prefs: CrewPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable */
  }
}

/** ICE servers from the settings: the default STUN server plus any configured (e.g. TURN). */
export function iceServers(prefs: CrewPrefs): RTCIceServer[] {
  if (!prefs.ice.trim()) return DEFAULT_ICE;
  try {
    const parsed = JSON.parse(prefs.ice) as RTCIceServer | RTCIceServer[];
    return [...DEFAULT_ICE, ...(Array.isArray(parsed) ? parsed : [parsed])];
  } catch {
    return DEFAULT_ICE;
  }
}

/** A link that opens the join screen for a room. */
export function joinUrl(room: string): string {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('join', room);
  return url.toString();
}

/** Check the ICE setting; returns an error message or null. */
export function checkIce(text: string): string | null {
  if (!text.trim()) return null;
  try {
    const v = JSON.parse(text) as unknown;
    const list = Array.isArray(v) ? v : [v];
    if (list.every((s) => s && typeof s === 'object' && 'urls' in s)) return null;
    return 'Each server needs "urls"';
  } catch {
    return 'Not valid JSON';
  }
}

function portSim(mp: MessagePort): SimPort {
  return {
    post: (m) => mp.postMessage(m),
    listen: (fn) => {
      mp.onmessage = (e) => fn(e.data);
    },
    close: () => {
      mp.postMessage({ type: 'bye' });
      mp.close();
    },
  };
}

export type NoticeKind = 'info' | 'warn' | 'error';

export class Crew {
  mode: 'solo' | 'host' | 'join';
  host: HostSession | undefined;
  invite: PendingInvite | undefined;
  room: HostedRoom | undefined;
  /** Opening a room failed (no relay reachable). */
  roomError = '';
  private opening: Promise<HostedRoom | undefined> | undefined;
  readonly join: JoinSession | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly listeners = new Set<() => void>();
  private readonly noticeListeners = new Set<(text: string, kind: NoticeKind) => void>();

  constructor(
    readonly client: SimClient,
    readonly meta: ModelMeta,
    readonly config: SessionConfig,
    join?: { session: JoinSession },
  ) {
    this.join = join?.session;
    this.mode = join ? 'join' : 'solo';
  }

  get prefs(): CrewPrefs {
    return loadCrewPrefs();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onNotice(fn: (text: string, kind: NoticeKind) => void): () => void {
    this.noticeListeners.add(fn);
    return () => this.noticeListeners.delete(fn);
  }

  notice(text: string, kind: NoticeKind = 'info'): void {
    for (const fn of this.noticeListeners) fn(text, kind);
  }

  changed(): void {
    for (const fn of this.listeners) fn();
  }

  // ---------------------------------------------------------------- permissions

  /** The host (or a solo player) supervises: time, restarts, scenarios. */
  get supervisor(): boolean {
    return this.mode !== 'join';
  }

  get rules(): SessionRules {
    return this.host?.rules ?? this.join?.rules ?? DEFAULT_RULES;
  }

  canOperate(id: string): boolean {
    return this.mode === 'join' ? Boolean(this.join?.canOperate(this.client.inputId(id))) : true;
  }

  /** Short description of this person's place in the session (header chip). */
  summary(): string {
    if (this.mode === 'host') {
      const n = this.host?.people().filter((p) => p.status === 'connected').length ?? 0;
      const waiting = this.host?.people().filter((p) => p.status === 'waiting').length ?? 0;
      return `Hosting · ${n} joined${waiting ? ` · ${waiting} waiting` : ''}`;
    }
    if (this.mode === 'join' && this.join) {
      const j = this.join;
      if (j.state === 'lost') return 'Connection lost';
      if (j.state === 'ended') return 'Session ended';
      return `${j.host}'s plant · ${this.accessText(j.access)}`;
    }
    return 'Crew';
  }

  accessText(a: Access): string {
    if (a.role === 'observer') return 'Observer';
    const who = a.role === 'supervisor' ? 'Shift supervisor' : 'Operator';
    if (this.rules.freeForAll) return `${who} (all areas)`;
    const names = a.areas.map((id) => this.config.areas.find((x) => x.id === id)?.label ?? id);
    return names.length ? `${who}: ${names.join(', ')}` : a.role === 'supervisor' ? who : 'Operator (no area yet)';
  }

  // ---------------------------------------------------------------- hosting

  startHosting(opts: { rules?: SessionRules; known?: HandoverPerson[] } = {}): void {
    if (this.mode !== 'solo') return;
    const name = this.prefs.name.trim() || 'Supervisor';
    this.host = new HostSession({
      config: this.config,
      // The whole simulation's controls: a joiner at a desk sends them with the desk's prefix.
      inputs: (this.client.rawMeta ?? this.meta).inputs,
      hostName: name,
      openSim: () => portSim(this.client.attachPort()),
      onChange: () => this.changed(),
      onNotice: (t) => this.notice(t),
      onHandoverReady: (next) => this.handoverDone(next),
      rules: opts.rules,
      known: opts.known,
    });
    this.client.identify(name);
    const host = this.host;
    this.timer = setInterval(() => host.tick(), 50);
    this.mode = 'host';
    this.notice(`Session started; you are the ${this.host.rules.instructor ? 'instructor' : 'supervisor'} (${name})`);
    this.changed();
  }

  /** Open a room code (through the Nostr relays) so people can join with it. */
  openRoom(): Promise<HostedRoom | undefined> {
    if (!this.host) return Promise.resolve(undefined);
    if (this.room) return Promise.resolve(this.room);
    if (this.opening) return this.opening;
    const host = this.host;
    this.roomError = '';
    this.opening = hostRoom(
      SESSION_APP,
      relayList(this.prefs.relays),
      { iceServers: iceServers(this.prefs) },
      (link) => host.addLink(link),
      (m) => this.notice(m, 'error'),
      () => this.changed(),
    )
      .then((room) => {
        if (this.host !== host) {
          room.close();
          return undefined;
        }
        this.room = room;
        return room;
      })
      .catch((err: unknown) => {
        this.roomError = err instanceof Error ? err.message : String(err);
        return undefined;
      })
      .finally(() => {
        this.opening = undefined;
        this.changed();
      });
    this.changed();
    return this.opening;
  }

  get openingRoom(): boolean {
    return Boolean(this.opening);
  }

  /** The link people can open to join this room. */
  joinLink(): string | undefined {
    return this.room ? joinUrl(this.room.room) : undefined;
  }

  /** A fresh invitation code to send someone by hand. */
  async newInvite(): Promise<void> {
    this.invite?.cancel();
    this.invite = undefined;
    this.changed();
    this.invite = await createInvite({ iceServers: iceServers(this.prefs) });
    this.changed();
  }

  /** Finish an invitation with the joiner's reply code. */
  async acceptReply(code: string): Promise<void> {
    const inv = this.invite;
    if (!inv || !this.host) throw new Error('Make an invitation first');
    const link = await inv.accept(code);
    if (this.invite === inv) this.invite = undefined;
    this.host.addLink(link);
    this.changed();
  }

  setRules(rules: Partial<SessionRules>): void {
    this.host?.setRules(rules);
    if (rules.lockSpeed) this.client.setTimeScale(1);
  }

  async handover(id: string): Promise<void> {
    if (!this.host) return;
    this.host.handover(id, await this.client.save());
  }

  endHosting(): void {
    if (!this.host) return;
    this.host.end();
    this.stopHosting();
    this.notice('Session ended');
  }

  private stopHosting(): void {
    this.room?.close();
    this.room = undefined;
    this.roomError = '';
    this.invite?.cancel();
    this.invite = undefined;
    clearInterval(this.timer);
    this.host = undefined;
    this.client.identify('');
    this.mode = 'solo';
    this.changed();
  }

  private handoverDone(next: { token: string; to: string; room?: string }): void {
    this.stopHosting();
    // Keep a place in the new host's crew: they let this tab straight in with the token.
    writeToken(next.token);
    if (next.room) {
      this.notice(`The plant is now with ${next.to}; joining their session…`);
      setTimeout(() => location.assign(joinUrl(next.room!)), 800);
    } else
      this.notice(`The plant is now with ${next.to}. Ask them for an invitation code to rejoin (you keep your place); this window keeps a copy of the plant.`, 'warn');
  }

  dispose(): void {
    if (this.mode === 'host') this.endHosting();
    this.join?.leave();
  }
}
