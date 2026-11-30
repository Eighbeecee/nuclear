/**
 * Shared sessions: room codes over public Nostr relays.
 *
 * Nostr is an open network of independent relay servers that pass signed
 * messages between anyone. Here it only carries the one-off connection
 * set-up (the same invitation and reply as the hand-pasted codes); the plant
 * then runs over a direct WebRTC connection, as before.
 *
 * - Several relays at once, run by different people: if one is down or drops
 *   a message, the others still deliver it.
 * - Ephemeral events (kind 20000–29999): relays forward them to whoever is
 *   listening and do not store them.
 * - Everything is encrypted (AES-GCM) with a key made from the room code, and
 *   tagged with a topic made from it, so a relay sees neither the codes nor
 *   anyone's network addresses. Both come from a slow key derivation, so
 *   guessing room codes from the topic is expensive. The host still lets each
 *   person in.
 * - Each room uses a throwaway signing key: nothing links it to a person.
 */
import { schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { answerInvite, createInvite, type PendingInvite, type RtcOptions } from './rtc';
import type { Link } from './wire';

/** Public relays that accept ephemeral events without an account (editable in Connection settings). */
export const DEFAULT_RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://nostr.mom'];

/** An ephemeral event kind: relays pass it on without storing it. */
export const ROOM_KIND = 25_051;
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const KDF_ITERATIONS = 150_000;
/** Messages older than this are ignored (replays). */
const MAX_AGE_MS = 120_000;

// ---------------------------------------------------------------- room codes

/** A new room code: 8 characters (40 bits), shown as ABCD-EFGH. */
export function newRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => ROOM_ALPHABET[b % ROOM_ALPHABET.length]).join('');
}

/** Room codes are case-insensitive and may be typed with spaces or dashes. */
export const normaliseRoom = (raw: string) => raw.replace(/[^0-9a-z]/gi, '').toUpperCase();

export const formatRoom = (code: string) => code.replace(/^(.{4})(.{4})$/, '$1-$2');

export const isRoomCode = (raw: string) => /^[A-HJ-NP-Z2-9]{8}$/.test(normaliseRoom(raw));

/** The relay list from the settings (one address per line); empty means the defaults. */
export function relayList(text: string): string[] {
  const list = text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^wss?:\/\/\S+$/i.test(s));
  return list.length ? [...new Set(list)] : DEFAULT_RELAYS;
}

interface RoomKeys {
  topic: string;
  key: CryptoKey;
}

async function roomKeys(app: string, room: string): Promise<RoomKeys> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(normaliseRoom(room)), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`unit-session-room:${app}`), iterations: KDF_ITERATIONS }, base, 512),
  );
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { topic: bytesToHex(bits.slice(32)), key };
}

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function seal(key: CryptoKey, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return toB64(out);
}

async function open(key: CryptoKey, sealed: string): Promise<string | undefined> {
  try {
    const bytes = fromB64(sealed);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    return new TextDecoder().decode(plain);
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------- Nostr events (NIP-01)

export interface NostrEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}

const eventHash = (e: Omit<NostrEvent, 'id' | 'sig'>) =>
  sha256(new TextEncoder().encode(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])));

export function signEvent(secret: Uint8Array, kind: number, tags: string[][], content: string): NostrEvent {
  const draft = { pubkey: bytesToHex(schnorr.getPublicKey(secret)), created_at: Math.floor(Date.now() / 1000), kind, tags, content };
  const hash = eventHash(draft);
  return { ...draft, id: bytesToHex(hash), sig: bytesToHex(schnorr.sign(hash, secret)) };
}

export function verifyEvent(e: NostrEvent): boolean {
  try {
    const hash = eventHash(e);
    return bytesToHex(hash) === e.id && schnorr.verify(hexToBytes(e.sig), hash, hexToBytes(e.pubkey));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- relay pool

/** Connections to several relays, subscribed to one topic. */
class RelayPool {
  private readonly sockets = new Map<string, WebSocket>();
  private readonly live = new Set<string>();
  private readonly seen = new Set<string>();
  private readonly subId = bytesToHex(crypto.getRandomValues(new Uint8Array(8)));
  private closed = false;
  private readonly waiters: (() => void)[] = [];

  constructor(
    private readonly urls: string[],
    private readonly topic: string,
    private readonly onEvent: (e: NostrEvent) => void,
    private readonly onStatus?: () => void,
  ) {
    for (const url of urls) this.connect(url, 0);
  }

  get connected(): number {
    return this.live.size;
  }

  get total(): number {
    return this.urls.length;
  }

  /** Resolves once at least one relay is listening; rejects if none can be reached in time. */
  ready(ms = 10_000): Promise<void> {
    if (this.live.size) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Could not reach any Nostr relay. Check the connection, or the relay list under Connection settings.')), ms);
      this.waiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  publish(e: NostrEvent): void {
    this.seen.add(e.id);
    const msg = JSON.stringify(['EVENT', e]);
    for (const url of this.live) this.sockets.get(url)?.send(msg);
  }

  close(): void {
    this.closed = true;
    for (const ws of this.sockets.values()) {
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
    this.sockets.clear();
    this.live.clear();
  }

  private connect(url: string, attempt: number): void {
    if (this.closed) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      return;
    }
    this.sockets.set(url, ws);
    ws.onopen = () => {
      ws.send(JSON.stringify(['REQ', this.subId, { kinds: [ROOM_KIND], '#t': [this.topic], since: Math.floor(Date.now() / 1000) - 60 }]));
      this.live.add(url);
      attempt = 0;
      this.onStatus?.();
      for (const w of this.waiters.splice(0)) w();
    };
    ws.onmessage = (m) => {
      let msg: unknown;
      try {
        msg = JSON.parse(String(m.data));
      } catch {
        return;
      }
      if (!Array.isArray(msg) || msg[0] !== 'EVENT' || msg[1] !== this.subId) return;
      const e = msg[2] as NostrEvent;
      if (!e || typeof e.id !== 'string' || this.seen.has(e.id)) return;
      this.seen.add(e.id);
      if (this.seen.size > 2000) this.seen.clear();
      // A relay could forge or alter events: check the signature ourselves.
      if (e.kind === ROOM_KIND && e.tags?.some((t) => t[0] === 't' && t[1] === this.topic) && verifyEvent(e)) this.onEvent(e);
    };
    ws.onclose = () => {
      const was = this.live.delete(url);
      if (was) this.onStatus?.();
      if (this.closed) return;
      // Reconnect with backoff (relays restart, phones change networks).
      setTimeout(() => this.connect(url, attempt + 1), Math.min(30_000, 1000 * 2 ** attempt));
    };
    ws.onerror = () => undefined;
  }
}

// ---------------------------------------------------------------- room channel

interface RoomMessage {
  from: string;
  to: string;
  at: number;
  data: unknown;
}

export interface RoomChannel {
  send(to: string, data: unknown): Promise<void>;
  /** Relays listening, of those configured. */
  relays(): { connected: number; total: number };
  ready(ms?: number): Promise<void>;
  close(): void;
}

/** Open an encrypted message channel for one room, as `me` ('host' or a joiner's id). */
export async function openRoomChannel(
  app: string,
  room: string,
  me: string,
  relays: string[],
  onMessage: (from: string, data: unknown) => void,
  onStatus?: () => void,
): Promise<RoomChannel> {
  const { topic, key } = await roomKeys(app, room);
  const secret = schnorr.utils.randomSecretKey();
  const mine = bytesToHex(schnorr.getPublicKey(secret));
  const pool = new RelayPool(
    relays,
    topic,
    (e) => {
      if (e.pubkey === mine) return;
      void open(key, e.content).then((plain) => {
        if (!plain) return;
        let m: RoomMessage;
        try {
          m = JSON.parse(plain) as RoomMessage;
        } catch {
          return;
        }
        if (m.to !== me || m.from === me || Math.abs(Date.now() - m.at) > MAX_AGE_MS) return;
        onMessage(m.from, m.data);
      });
    },
    onStatus,
  );
  return {
    async send(to, data) {
      const content = await seal(key, JSON.stringify({ from: me, to, at: Date.now(), data } satisfies RoomMessage));
      pool.publish(signEvent(secret, ROOM_KIND, [['t', topic]], content));
    },
    relays: () => ({ connected: pool.connected, total: pool.total }),
    ready: (ms) => pool.ready(ms),
    close: () => pool.close(),
  };
}

// ---------------------------------------------------------------- hosting and joining a room

type RoomData = { kind: 'join' } | { kind: 'invite'; code: string } | { kind: 'reply'; code: string };

export interface HostedRoom {
  room: string;
  relays(): { connected: number; total: number };
  close(): void;
}

/**
 * Open a room and keep answering join requests: each person gets their own
 * WebRTC invitation through the relays, and `onLink` gets each connection
 * once it opens.
 */
export async function hostRoom(
  app: string,
  relays: string[],
  rtc: RtcOptions,
  onLink: (link: Link) => void,
  onError: (message: string) => void,
  onStatus?: () => void,
  room = newRoomCode(),
): Promise<HostedRoom> {
  const pending = new Map<string, Promise<PendingInvite>>();
  const channel = await openRoomChannel(
    app,
    room,
    'host',
    relays,
    (from, raw) => {
      const data = raw as RoomData;
      if (data.kind === 'join') {
        // Joiners repeat the request until they hear back: answer each repeat with the same invitation.
        let inv = pending.get(from);
        if (!inv) {
          inv = createInvite(rtc);
          pending.set(from, inv);
          inv.catch((err: unknown) => {
            pending.delete(from);
            onError(`Could not prepare a connection: ${String(err)}`);
          });
        }
        void inv.then((i) => channel.send(from, { kind: 'invite', code: i.code } satisfies RoomData));
      } else if (data.kind === 'reply') {
        const inv = pending.get(from);
        if (!inv) return;
        pending.delete(from);
        void inv
          .then((i) => i.accept(data.code))
          .then(onLink)
          .catch((err: unknown) => onError(err instanceof Error ? err.message : String(err)));
      }
    },
    onStatus,
  );
  await channel.ready();
  return {
    room,
    relays: () => channel.relays(),
    close() {
      for (const p of pending.values()) void p.then((i) => i.cancel()).catch(() => undefined);
      channel.close();
    },
  };
}

/** Join a room: ask the host through the relays, answer their invitation, and wait for the connection. */
export async function joinRoom(app: string, roomCode: string, relays: string[], rtc: RtcOptions, timeoutMs = 45_000): Promise<Link> {
  const me = bytesToHex(crypto.getRandomValues(new Uint8Array(6)));
  let answered = false;
  let resolveInvite!: (code: string) => void;
  const invite = new Promise<string>((r) => (resolveInvite = r));
  const channel = await openRoomChannel(app, roomCode, me, relays, (from, raw) => {
    const data = raw as RoomData;
    if (from === 'host' && data.kind === 'invite' && !answered) {
      answered = true;
      resolveInvite(data.code);
    }
  });
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    await channel.ready();
    const ask = () => void channel.send('host', { kind: 'join' } satisfies RoomData);
    ask();
    timer = setInterval(() => !answered && ask(), 4000);
    const code = await Promise.race([
      invite,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('No answer from that room. Check the code, and that the host’s session is still open.')), timeoutMs),
      ),
    ]);
    clearInterval(timer);
    const { code: reply, link } = await answerInvite(code, rtc);
    // Send the reply twice, a moment apart, in case a relay drops one.
    await channel.send('host', { kind: 'reply', code: reply } satisfies RoomData);
    setTimeout(() => void channel.send('host', { kind: 'reply', code: reply } satisfies RoomData), 1500);
    return await link;
  } finally {
    clearInterval(timer);
    setTimeout(() => channel.close(), 3000);
  }
}
