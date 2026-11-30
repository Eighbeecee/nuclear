/**
 * A minimal Nostr relay (NIP-01) for tests: checks event ids and signatures
 * like a public relay, forwards events to matching subscriptions, and stores
 * nothing. Not for production use.
 */
import { WebSocketServer } from 'ws';
import { schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

function valid(e) {
  try {
    const hash = sha256(new TextEncoder().encode(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])));
    return bytesToHex(hash) === e.id && schnorr.verify(hexToBytes(e.sig), hash, hexToBytes(e.pubkey));
  } catch {
    return false;
  }
}

function matches(f, e) {
  if (f.kinds && !f.kinds.includes(e.kind)) return false;
  if (f.since && e.created_at < f.since) return false;
  for (const [k, vals] of Object.entries(f)) {
    if (!k.startsWith('#')) continue;
    const tag = k.slice(1);
    if (!e.tags.some((t) => t[0] === tag && vals.includes(t[1]))) return false;
  }
  return true;
}

/** Start a relay on `port` (0 for any). Options: dropEvery (drop every Nth event, to test redundancy). */
export function createNostrRelay(port = 0, { dropEvery = 0 } = {}) {
  const wss = new WebSocketServer({ port, host: '127.0.0.1' });
  const subs = new Map(); // ws -> Map(subId -> filters)
  let count = 0;
  const stats = { events: 0, rejected: 0 };
  wss.on('connection', (ws) => {
    subs.set(ws, new Map());
    ws.on('close', () => subs.delete(ws));
    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg[0] === 'REQ') {
        subs.get(ws).set(msg[1], msg.slice(2));
        ws.send(JSON.stringify(['EOSE', msg[1]]));
      } else if (msg[0] === 'CLOSE') subs.get(ws).delete(msg[1]);
      else if (msg[0] === 'EVENT') {
        const e = msg[1];
        if (!valid(e)) {
          stats.rejected++;
          ws.send(JSON.stringify(['OK', e?.id ?? '', false, 'invalid: bad signature']));
          return;
        }
        stats.events++;
        ws.send(JSON.stringify(['OK', e.id, true, '']));
        if (dropEvery && ++count % dropEvery === 0) return;
        for (const [client, s] of subs) for (const [id, filters] of s) if (filters.some((f) => matches(f, e))) client.send(JSON.stringify(['EVENT', id, e]));
      }
    });
  });
  return {
    url: () => `ws://127.0.0.1:${wss.address().port}`,
    stats,
    close: () => new Promise((r) => {
      for (const c of wss.clients) c.terminate();
      wss.close(() => r());
    }),
    ready: new Promise((r) => wss.on('listening', r)),
  };
}
