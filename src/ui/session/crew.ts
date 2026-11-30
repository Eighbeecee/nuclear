/**
 * Shared sessions in the browser: the crew controller one window holds.
 *
 * - Solo: the plant runs here and nobody else is connected.
 * - Host: the plant runs here and others join with invitation codes (one
 *   code each way, sent by chat). The host is the shift supervisor.
 * - Join: the plant runs on someone else's computer; this window shows it and
 *   operates whatever areas the host has given this person.
 */
import type { SimClient } from '../../engine/client';
import type { ModelMeta } from '../../engine/protocol';
import { HostSession, type SimPort } from '../../engine/session/hostSession';
import type { JoinSession } from '../../engine/session/joinSession';
import type { SessionConfig } from '../../engine/session/policy';
import { DEFAULT_ICE, createInvite, type PendingInvite } from '../../engine/session/rtc';
import { DEFAULT_RULES, type Access, type HandoverPerson, type SessionRules } from '../../engine/session/wire';

export interface CrewPrefs {
  name: string;
  /** Extra ICE servers (TURN), as JSON. Empty for the default public STUN server. */
  ice: string;
}

const prefsKey = (app: string) => `${app}.crew`;
const tokenKey = (app: string) => `${app}.crew.token`;

/**
 * This tab's place in a crew: sent when joining, so a host who knows it (after
 * a dropped connection, a reload or a hand-over) lets the person straight back
 * in with the same areas.
 */
export function readToken(app: string): string | undefined {
  try {
    return sessionStorage.getItem(tokenKey(app)) ?? undefined;
  } catch {
    return undefined;
  }
}

export function writeToken(app: string, token: string | undefined): void {
  if (!token) return;
  try {
    sessionStorage.setItem(tokenKey(app), token);
  } catch {
    /* storage unavailable: the host will be asked again */
  }
}

export function loadCrewPrefs(app: string): CrewPrefs {
  let saved: Partial<CrewPrefs> = {};
  try {
    saved = JSON.parse(localStorage.getItem(prefsKey(app)) ?? '{}') as Partial<CrewPrefs>;
  } catch {
    /* storage unavailable */
  }
  return { name: saved.name ?? '', ice: saved.ice ?? '' };
}

export function saveCrewPrefs(app: string, prefs: CrewPrefs): void {
  try {
    localStorage.setItem(prefsKey(app), JSON.stringify(prefs));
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
    return loadCrewPrefs(this.config.app);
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
    return this.mode === 'join' ? Boolean(this.join?.canOperate(id)) : true;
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
    if (this.rules.freeForAll) return 'Operator (all areas)';
    const names = a.areas.map((id) => this.config.areas.find((x) => x.id === id)?.label ?? id);
    return names.length ? `Operator: ${names.join(', ')}` : 'Operator (no area yet)';
  }

  // ---------------------------------------------------------------- hosting

  startHosting(opts: { rules?: SessionRules; known?: HandoverPerson[] } = {}): void {
    if (this.mode !== 'solo') return;
    const name = this.prefs.name.trim() || 'Supervisor';
    this.host = new HostSession({
      config: this.config,
      inputs: this.meta.inputs,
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
    this.notice(`Session started; you are the supervisor (${name})`);
    this.changed();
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
    this.invite?.cancel();
    this.invite = undefined;
    clearInterval(this.timer);
    this.host = undefined;
    this.client.identify('');
    this.mode = 'solo';
    this.changed();
  }

  private handoverDone(next: { token: string; to: string }): void {
    this.stopHosting();
    // Keep a place in the new host's crew: they let this tab straight in with the token.
    writeToken(this.config.app, next.token);
    this.notice(`The plant is now with ${next.to}. Ask them for an invitation code to rejoin (you keep your place); this window keeps a copy of the plant.`, 'warn');
  }

  dispose(): void {
    if (this.mode === 'host') this.endHosting();
    this.join?.leave();
  }
}
