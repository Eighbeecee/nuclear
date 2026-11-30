import { afterEach, describe, expect, it } from 'vitest';
import { createNostrRelay } from '../../scripts/nostr-relay.mjs';
import { formatRoom, isRoomCode, newRoomCode, normaliseRoom, openRoomChannel, relayList, signEvent, verifyEvent, DEFAULT_RELAYS } from '../../src/engine/session/nostr';
import { schnorr } from '@noble/curves/secp256k1.js';

const relays: { close(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(relays.splice(0).map((r) => r.close()));
});

async function relay(opts?: { dropEvery?: number }) {
  const r = createNostrRelay(0, opts);
  await r.ready;
  relays.push(r);
  return r;
}

const until = async (cond: () => boolean, ms = 5000) => {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
};

describe('room codes', () => {
  it('are 8 unambiguous characters, typed loosely', () => {
    const c = newRoomCode();
    expect(isRoomCode(c)).toBe(true);
    expect(formatRoom(c)).toMatch(/^.{4}-.{4}$/);
    expect(normaliseRoom(' ab cd-ef gh ')).toBe('ABCDEFGH');
    expect(isRoomCode('ABCD-EFG0')).toBe(false);
  });
  it('take the relay list from the settings, or the defaults', () => {
    expect(relayList('')).toEqual(DEFAULT_RELAYS);
    expect(relayList('wss://a.example\nnot a url\nwss://b.example wss://a.example')).toEqual(['wss://a.example', 'wss://b.example']);
  });
});

describe('Nostr events', () => {
  it('are signed so relays accept them, and tampering is caught', () => {
    const e = signEvent(schnorr.utils.randomSecretKey(), 25051, [['t', 'abc']], 'hello');
    expect(verifyEvent(e)).toBe(true);
    expect(verifyEvent({ ...e, content: 'changed' })).toBe(false);
  });
});

describe('room channel', () => {
  it('carries encrypted messages between host and joiner through several relays, once each', async () => {
    const r1 = await relay();
    const r2 = await relay();
    const urls = [r1.url(), r2.url(), 'ws://127.0.0.1:9'];
    const got: unknown[] = [];
    const host = await openRoomChannel('demo', 'ABCD2345', 'host', urls, (from, data) => got.push({ from, data }));
    const joiner = await openRoomChannel('demo', 'abcd-2345', 'p1', urls, (from, data) => got.push({ from, data }));
    await host.ready();
    await joiner.ready();
    await until(() => host.relays().connected === 2 && joiner.relays().connected === 2);
    expect(host.relays().total).toBe(3);
    await joiner.send('host', { kind: 'join' });
    await until(() => got.length >= 1);
    await host.send('p1', { kind: 'invite', code: 'U1I.x' });
    await until(() => got.length >= 2);
    await new Promise((r) => setTimeout(r, 200));
    // Each message arrives once, though both relays delivered it.
    expect(got).toEqual([
      { from: 'p1', data: { kind: 'join' } },
      { from: 'host', data: { kind: 'invite', code: 'U1I.x' } },
    ]);
    expect(r1.stats.events).toBe(2);
    expect(r1.stats.rejected).toBe(0);
    host.close();
    joiner.close();
  });

  it('still delivers when one relay drops messages', async () => {
    const lossy = await relay({ dropEvery: 1 });
    const good = await relay();
    const got: unknown[] = [];
    const host = await openRoomChannel('demo', 'ABCD2345', 'host', [lossy.url(), good.url()], (_f, d) => got.push(d));
    const joiner = await openRoomChannel('demo', 'ABCD2345', 'p1', [lossy.url(), good.url()], () => undefined);
    await until(() => host.relays().connected === 2 && joiner.relays().connected === 2);
    await joiner.send('host', { kind: 'join' });
    await until(() => got.length === 1);
    host.close();
    joiner.close();
  });

  it('keeps other rooms, and other simulators, out', async () => {
    const r = await relay();
    const got: unknown[] = [];
    const host = await openRoomChannel('demo', 'ABCD2345', 'host', [r.url()], (_f, d) => got.push(d));
    const wrongRoom = await openRoomChannel('demo', 'ABCD2346', 'p1', [r.url()], () => undefined);
    const wrongApp = await openRoomChannel('other', 'ABCD2345', 'p2', [r.url()], () => undefined);
    await until(() => host.relays().connected === 1 && wrongRoom.relays().connected === 1 && wrongApp.relays().connected === 1);
    await wrongRoom.send('host', { kind: 'join' });
    await wrongApp.send('host', { kind: 'join' });
    await new Promise((res) => setTimeout(res, 300));
    expect(got).toEqual([]);
    for (const c of [host, wrongRoom, wrongApp]) c.close();
  });

  it('reports when no relay can be reached', async () => {
    const ch = await openRoomChannel('demo', 'ABCD2345', 'host', ['ws://127.0.0.1:9'], () => undefined);
    await expect(ch.ready(500)).rejects.toThrow(/Could not reach any Nostr relay/);
    ch.close();
  });
});
