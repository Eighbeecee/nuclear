/**
 * Shared sessions: WebRTC data channels between the host and each joiner.
 * Peer to peer, so the site itself stays static.
 *
 * Connecting needs one exchange of descriptions (an offer from the host, an
 * answer from the joiner). They travel by hand as text: an *invitation code*
 * the host sends by chat, and a *reply code* the joiner sends back. Candidates are gathered before a
 * code is made, so a single exchange is enough.
 *
 * Public STUN servers get most home and mobile connections through directly;
 * strict corporate or carrier networks need a TURN relay, which the host or
 * joiner can add in the session settings.
 */
import type { Link } from './wire';

/**
 * Public STUN servers, on two ports: some networks block Google's port 19302
 * but allow the standard 3478.
 */
export const DEFAULT_ICE: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export interface RtcOptions {
  iceServers?: RTCIceServer[];
  /** Give up gathering candidates after this long and use what there is, ms. */
  gatherMs?: number;
  /** Give up on a connection that has not opened after this long, ms. */
  connectMs?: number;
}

const OFFER = 'U1I.';
const ANSWER = 'U1R.';

// ---------------------------------------------------------------- codes

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

/** Pack a session description into a short code to paste. */
export async function encodeCode(kind: 'offer' | 'answer', sdp: string): Promise<string> {
  return (kind === 'offer' ? OFFER : ANSWER) + toB64(await deflate(sdp));
}

/** Unpack a pasted code; throws a readable error if it is not one. */
export async function decodeCode(code: string, expect: 'offer' | 'answer'): Promise<string> {
  const c = code.replace(/\s+/g, '');
  const prefix = expect === 'offer' ? OFFER : ANSWER;
  if (!c.startsWith(prefix)) {
    const other = expect === 'offer' ? ANSWER : OFFER;
    throw new Error(
      c.startsWith(other)
        ? expect === 'offer'
          ? 'That is a reply code; paste the invitation code from the host'
          : 'That is an invitation code; paste the reply code from the person joining'
        : 'That does not look like a session code',
    );
  }
  try {
    return await inflate(fromB64(c.slice(prefix.length)));
  } catch {
    throw new Error('The code is incomplete or damaged; copy it again');
  }
}

// ---------------------------------------------------------------- diagnosis

/** What kinds of address one side offered. */
export interface Reach {
  /** Addresses on the local network. */
  local: number;
  /** The public address seen by a STUN server. */
  publicAddr: number;
  /** A TURN relay address. */
  relay: number;
  /** The public IP addresses found (to tell whether both sides share a network). */
  ips: string[];
}

/** Read the candidates out of a session description. */
export function reachOf(sdp: string): Reach {
  const r: Reach = { local: 0, publicAddr: 0, relay: 0, ips: [] };
  for (const line of sdp.split(/\r?\n/)) {
    const m = /^a=candidate:\S+ \d+ (\S+) \d+ (\S+) \d+ typ (\w+)/.exec(line);
    if (!m) continue;
    const [, proto, addr, typ] = m as unknown as [string, string, string, string];
    if (proto.toLowerCase() !== 'udp' && typ !== 'relay') continue;
    if (typ === 'host') r.local++;
    else if (typ === 'srflx' || typ === 'prflx') {
      r.publicAddr++;
      if (!r.ips.includes(addr)) r.ips.push(addr);
    } else if (typ === 'relay') r.relay++;
  }
  return r;
}

/** One line for the code panels: what this side found. */
export function describeReach(r: Reach): { ok: boolean; text: string } {
  if (r.relay) return { ok: true, text: 'TURN relay available: this should connect from any network.' };
  if (r.publicAddr) return { ok: true, text: 'Public address found: direct connections should work unless both networks are strict.' };
  return {
    ok: false,
    text: 'No public address found: this network blocks the address lookup (STUN). Connecting from another network will fail unless a TURN server is added.',
  };
}

/** Why a connection between these two sides most likely failed. */
export function diagnose(mine: Reach, theirs: Reach, me: 'host' | 'joiner'): string {
  const them = me === 'host' ? 'the person joining' : 'the host';
  const fix = 'Add a TURN server under Connection settings (either side is enough), or try a different network such as home Wi-Fi instead of mobile data.';
  if (!mine.publicAddr && !mine.relay && !theirs.publicAddr && !theirs.relay)
    return `The connection failed: neither network let its public address be found, so only computers on the same network can connect. ${fix}`;
  if (!mine.publicAddr && !mine.relay) return `The connection failed: your network blocks the public-address lookup (STUN). ${fix}`;
  if (!theirs.publicAddr && !theirs.relay) return `The connection failed: the network of ${them} blocks the public-address lookup (STUN). ${fix}`;
  if (mine.ips.some((ip) => theirs.ips.includes(ip)))
    return `The connection failed: both computers are on the same network, and it neither lets them find each other directly nor loops a connection back through the router. Many home routers do this, and guest Wi-Fi isolates devices on purpose. Add a TURN server under Connection settings (either side is enough), or put one computer on another network, such as a phone hotspot.`;
  return `The connection failed: both sides found their public addresses, but the networks would not let a direct connection through. This is common on mobile data and on office, school or hotel networks. ${fix}`;
}

// ---------------------------------------------------------------- connections

function waitForCandidates(pc: RTCPeerConnection, ms: number): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    };
    const check = () => pc.iceGatheringState === 'complete' && done();
    const timer = setTimeout(done, ms);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

/** A Link over an open data channel. */
function channelLink(pc: RTCPeerConnection, dc: RTCDataChannel): Link {
  let closed = false;
  const link: Link = {
    send(text) {
      if (!closed && dc.readyState === 'open') dc.send(text);
    },
    close() {
      if (closed) return;
      closed = true;
      // Let anything just sent (a goodbye) leave before closing.
      setTimeout(() => {
        dc.close();
        pc.close();
      }, 300);
      queueMicrotask(() => link.onClose?.());
    },
    onMessage: undefined,
    onClose: undefined,
  };
  dc.onmessage = (e) => typeof e.data === 'string' && link.onMessage?.(e.data);
  const lost = () => {
    if (closed) return;
    closed = true;
    pc.close();
    link.onClose?.();
  };
  dc.onclose = lost;
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') lost();
  });
  return link;
}

function opened(pc: RTCPeerConnection, dc: RTCDataChannel, ms: number, why: () => string): Promise<Link> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pc.close();
      reject(new Error(why()));
    }, ms);
    const open = () => {
      clearTimeout(timer);
      resolve(channelLink(pc, dc));
    };
    if (dc.readyState === 'open') open();
    else dc.onopen = open;
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed') {
        clearTimeout(timer);
        reject(new Error(why()));
      }
    });
  });
}

export interface PendingInvite {
  /** The invitation code for the joiner. */
  code: string;
  /** What this side found (for the panel). */
  reach: Reach;
  /** Finish with the joiner's reply code; resolves when the channel is open. */
  accept(reply: string): Promise<Link>;
  cancel(): void;
}

/** Host: make an invitation for one person. */
export async function createInvite(opts: RtcOptions = {}): Promise<PendingInvite> {
  const pc = new RTCPeerConnection({ iceServers: opts.iceServers ?? DEFAULT_ICE });
  const dc = pc.createDataChannel('unit-session', { ordered: true });
  await pc.setLocalDescription(await pc.createOffer());
  await waitForCandidates(pc, opts.gatherMs ?? 8000);
  const mine = reachOf(pc.localDescription!.sdp);
  const code = await encodeCode('offer', pc.localDescription!.sdp);
  return {
    code,
    reach: mine,
    async accept(reply) {
      const sdp = await decodeCode(reply, 'answer');
      await pc.setRemoteDescription({ type: 'answer', sdp });
      return opened(pc, dc, opts.connectMs ?? 40_000, () => diagnose(mine, reachOf(sdp), 'host'));
    },
    cancel: () => pc.close(),
  };
}

/** Joiner: answer an invitation. Returns the reply code and the connection to come. */
export async function answerInvite(invite: string, opts: RtcOptions = {}): Promise<{ code: string; reach: Reach; link: Promise<Link> }> {
  const sdp = await decodeCode(invite, 'offer');
  const pc = new RTCPeerConnection({ iceServers: opts.iceServers ?? DEFAULT_ICE });
  const channel = new Promise<RTCDataChannel>((resolve) => {
    pc.ondatachannel = (e) => resolve(e.channel);
  });
  await pc.setRemoteDescription({ type: 'offer', sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await waitForCandidates(pc, opts.gatherMs ?? 8000);
  const mine = reachOf(pc.localDescription!.sdp);
  const theirs = reachOf(sdp);
  const code = await encodeCode('answer', pc.localDescription!.sdp);
  // Codes travel by chat, so give the host plenty of time to paste the reply.
  const ms = opts.connectMs ?? 15 * 60_000;
  const why = () => diagnose(mine, theirs, 'joiner');
  const link = new Promise<Link>((resolve, reject) => {
    const timer = setTimeout(() => {
      pc.close();
      reject(new Error('The host did not connect in time. Check they pasted your reply code, or ask for a new invitation.'));
    }, ms);
    pc.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed') {
        clearTimeout(timer);
        reject(new Error(why()));
      }
    });
    void channel.then((dc) =>
      opened(pc, dc, 30_000, why).then(
        (l) => {
          clearTimeout(timer);
          resolve(l);
        },
        (e: unknown) => {
          clearTimeout(timer);
          reject(e instanceof Error ? e : new Error(String(e)));
        },
      ),
    );
  });
  return { code, reach: mine, link };
}
