import { describe, expect, it } from 'vitest';
import { SimClient } from '../../src/engine/client';
import { SimHub } from '../../src/engine/hub';
import type { Frame, FromSim, ToSim } from '../../src/engine/protocol';
import { HostSession, type SimPort } from '../../src/engine/session/hostSession';
import { JoinSession, type JoinEvent } from '../../src/engine/session/joinSession';
import { refusal, type SessionConfig } from '../../src/engine/session/policy';
import { WireDecoder, encodeWire, linkPair, type Wire } from '../../src/engine/session/wire';
import { withInstructor } from '../../src/sim/instructor/instructor';
import { createDemoModel } from '../fixtures/demoModel';

const CONFIG: SessionConfig = {
  areas: [{ id: 'loop', label: 'Loop', groups: ['Demo'], commands: ['loop.'] }],
  openInputs: ['DEMO.TRIP'],
};

const flush = async (n = 6) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

function hubPort(hub: SimHub<unknown>): SimPort {
  let fn: ((m: FromSim) => void) | undefined;
  const port = { postMessage: (m: FromSim) => fn?.(m) };
  return {
    post: (m) => hub.handle(port, m),
    listen: (f) => {
      fn = f;
      hub.connect(port);
    },
    close: () => hub.handle(port, { type: 'bye' }),
  };
}

/** A host with an in-process plant, and a helper to add joiners over in-memory links. */
function setup(model: ReturnType<typeof createDemoModel> = createDemoModel(), config: SessionConfig = CONFIG) {
  const hub = new SimHub(model as never, (model as { defaultInitialCondition?: 'power-100' }).defaultInitialCondition ?? 'hot-standby') as SimHub<unknown>;
  let t = 0;
  const now = () => t;
  const notices: string[] = [];
  const host = new HostSession({
    config,
    inputs: model.inputs,
    hostName: 'Sam',
    openSim: () => hubPort(hub),
    onNotice: (s) => notices.push(s),
    now,
  });
  const frames: Frame[] = [];
  const local = { postMessage: (m: FromSim) => m.type === 'frame' && frames.push(m.frame) };
  hub.connect(local);
  const advance = async (ms: number) => {
    for (let k = 0; k < ms; k += 20) {
      t += 20;
      hub.tick(t);
      host.tick();
    }
    await flush();
  };
  const join = async (name: string, token?: string) => {
    const [a, b] = linkPair();
    const events: JoinEvent[] = [];
    const js = new JoinSession({ config, name, token, onEvent: (e) => events.push(e), now });
    host.addLink(a);
    js.attach(b);
    await flush();
    return { js, events, link: b };
  };
  return { hub, host, join, advance, frames, notices, local };
}

describe('session wire', () => {
  it('chunks long messages and reassembles them', () => {
    const big = 'x'.repeat(50_000);
    const w: Wire = { c: 'ses', m: { t: 'denied', reason: big } };
    const parts = encodeWire(w, 16_000);
    expect(parts.length).toBe(4);
    const dec = new WireDecoder();
    const out = parts.map((p) => dec.feed(p));
    expect(out.slice(0, 3)).toEqual([undefined, undefined, undefined]);
    expect(out[3]).toEqual(w);
    expect(dec.feed('not json')).toBeUndefined();
  });
});

describe('policy', () => {
  const inputs = new Map(createDemoModel().inputs.map((d) => [d.id, d]));
  const rules = { freeForAll: false, lockSpeed: false };
  const op = { role: 'operator' as const, areas: [] as string[] };
  it('keeps time, restarts and scenarios with the supervisor', () => {
    expect(refusal(CONFIG, op, rules, inputs, { type: 'setTimeScale', scale: 10 })).toMatch(/supervisor/);
    expect(refusal(CONFIG, op, rules, inputs, { type: 'reset', ic: 'cold-shutdown' })).toMatch(/supervisor/);
    expect(refusal(CONFIG, op, rules, inputs, { type: 'command', name: 'scenario.start' })).toMatch(/supervisor/);
    expect(refusal(CONFIG, op, rules, inputs, { type: 'save', reqId: 1 })).toBeNull();
  });
  it('lets operators use their areas, open controls, and free-for-all', () => {
    const run: ToSim = { type: 'setInput', id: 'DEMO.PUMP.RUN', value: true };
    expect(refusal(CONFIG, op, rules, inputs, run)).toMatch(/Loop area/);
    expect(refusal(CONFIG, { ...op, areas: ['loop'] }, rules, inputs, run)).toBeNull();
    expect(refusal(CONFIG, op, { ...rules, freeForAll: true }, inputs, run)).toBeNull();
    expect(refusal(CONFIG, op, rules, inputs, { type: 'setInput', id: 'DEMO.TRIP', value: true })).toBeNull();
    expect(refusal(CONFIG, { role: 'observer', areas: [] }, rules, inputs, { type: 'setInput', id: 'DEMO.TRIP', value: true })).toMatch(/Observers/);
    // Letting go of a button is always allowed.
    expect(refusal(CONFIG, { role: 'observer', areas: [] }, rules, inputs, { type: 'setInput', id: 'DEMO.RESET', value: false })).toBeNull();
    expect(refusal(CONFIG, { ...op, areas: ['loop'] }, rules, inputs, { type: 'command', name: 'loop.flush' })).toBeNull();
  });
});

describe('hub with several people', () => {
  it('holds a button while anyone holds it and releases it when its holder leaves', () => {
    const hub = new SimHub(createDemoModel(), 'hot-standby');
    const a = { postMessage: () => undefined };
    const b = { postMessage: () => undefined };
    hub.connect(a);
    hub.connect(b);
    hub.handle(a, { type: 'setInput', id: 'DEMO.RESET', value: true });
    hub.handle(b, { type: 'setInput', id: 'DEMO.RESET', value: true });
    hub.handle(a, { type: 'setInput', id: 'DEMO.RESET', value: false });
    hub.host.engine.stepOnce();
    expect(hub.host.engine.inputs['DEMO.RESET']).toBe(true);
    hub.disconnect(b);
    hub.host.engine.stepOnce();
    expect(hub.host.engine.inputs['DEMO.RESET']).toBe(false);
  });

  it('writes named actions to the event log', () => {
    const hub = new SimHub(createDemoModel(), 'hot-standby');
    const msgs: FromSim[] = [];
    const a = { postMessage: (m: FromSim) => msgs.push(m) };
    hub.connect(a);
    hub.handle(a, { type: 'identify', name: 'Anna' });
    hub.handle(a, { type: 'setInput', id: 'DEMO.TRIP', value: true });
    hub.handle(a, { type: 'setInput', id: 'DEMO.TRIP', value: false });
    hub.handle(a, { type: 'setInput', id: 'DEMO.HEATER.DEMAND', value: 40 });
    hub.handle(a, { type: 'setInput', id: 'DEMO.HEATER.DEMAND', value: 55 });
    for (let t = 0; t <= 2000; t += 50) hub.tick(t);
    const texts = msgs.flatMap((m) => (m.type === 'frame' ? m.frame.events : [])).map((e) => (e.kind === 'message' ? e.text : ''));
    expect(texts).toContain('Anna: Manual trip');
    expect(texts.filter((s) => s.startsWith('Anna: Heater demand'))).toHaveLength(1);
    expect(texts.find((s) => s.startsWith('Anna: Heater demand'))).toMatch(/55/);
  });
});

describe('shared session', () => {
  it('asks the host, then plays the plant through the host', async () => {
    const s = setup();
    const anna = await s.join('Anna');
    expect(anna.js.state).toBe('waiting');
    expect(s.host.people()).toMatchObject([{ name: 'Anna', status: 'waiting' }]);
    expect(s.notices).toContain('Anna asks to join');

    const client = new SimClient({ port: anna.js.port, gate: anna.js.gate });
    const errors: string[] = [];
    client.onError((m) => errors.push(m));
    s.host.admit(s.host.people()[0]!.id);
    await flush();
    expect(anna.js.state).toBe('admitted');
    const meta = await client.ready;
    expect(meta.modelId).toBe('demo-heated-loop');
    await s.advance(200);
    expect(client.lastFrame).toBeDefined();

    s.hub.host.engine.setInput('DEMO.PUMP.RUN', false);
    // No area yet: refused in the joiner's window, and by the host if sent anyway.
    client.setInput('DEMO.PUMP.RUN', true);
    expect(errors.at(-1)).toMatch(/Loop area/);
    anna.js.port.postMessage({ type: 'setInput', id: 'DEMO.PUMP.RUN', value: true });
    await flush();
    expect(anna.events.some((e) => e.kind === 'denied')).toBe(true);
    expect(s.hub.host.engine.inputs['DEMO.PUMP.RUN']).toBe(false);
    client.setTimeScale(100);
    expect(errors.at(-1)).toMatch(/controls time/);

    // Given the area, the control works and the log names her.
    s.host.setAccess(anna.js.id, { role: 'operator', areas: ['loop'] });
    await flush();
    expect(anna.js.access.areas).toEqual(['loop']);
    expect(anna.js.canOperate('DEMO.PUMP.RUN')).toBe(true);
    client.setInput('DEMO.PUMP.RUN', true);
    await flush();
    await s.advance(300);
    expect(s.hub.host.engine.inputs['DEMO.PUMP.RUN']).toBe(true);
    const log = s.frames.flatMap((f) => f.events).map((e) => (e.kind === 'message' ? e.text : ''));
    expect(log).toContain('Anna: Pump run: on');
    expect(client.lastFrame!.inputs['DEMO.PUMP.RUN']).toBe(true);
  });

  it('gives an area to one person at a time', async () => {
    const s = setup();
    const anna = await s.join('Anna');
    const ben = await s.join('Ben');
    const [pa, pb] = s.host.people();
    s.host.admit(pa!.id, { role: 'operator', areas: ['loop'] });
    s.host.admit(pb!.id, { role: 'operator', areas: [] });
    await flush();
    s.host.setAccess(pb!.id, { role: 'operator', areas: ['loop'] });
    await flush();
    expect(anna.js.access.areas).toEqual([]);
    expect(ben.js.access.areas).toEqual(['loop']);
    expect(anna.js.roster.map((r) => r.name)).toEqual(['Sam', 'Anna', 'Ben']);
  });

  it('releases a held button when the joiner drops, and lets them back in with their token', async () => {
    const s = setup();
    const anna = await s.join('Anna');
    s.host.admit(s.host.people()[0]!.id, { role: 'operator', areas: ['loop'] });
    await flush();
    anna.js.port.postMessage({ type: 'setInput', id: 'DEMO.RESET', value: true });
    await s.advance(100);
    expect(s.hub.host.engine.inputs['DEMO.RESET']).toBe(true);
    anna.link.close();
    await s.advance(100);
    expect(s.hub.host.engine.inputs['DEMO.RESET']).toBe(false);
    expect(anna.js.state).toBe('lost');
    expect(s.host.people()[0]!.status).toBe('away');

    const again = await s.join('Anna', anna.js.token);
    expect(again.js.state).toBe('admitted');
    expect(again.js.access.areas).toEqual(['loop']);
    expect(s.host.people()).toHaveLength(1);
    expect(s.notices).toContain('Anna reconnected');
  });

  it('drops a silent joiner and notices a silent host', async () => {
    const s = setup();
    const anna = await s.join('Anna');
    s.host.admit(s.host.people()[0]!.id);
    await flush();
    // Frames keep Anna's side alive; nothing from Anna for longer than the timeout drops her.
    anna.link.onMessage = () => undefined;
    anna.link.send = () => undefined;
    await s.advance(13_000);
    expect(s.host.people()[0]!.status).toBe('away');
    anna.js.tick();
    expect(anna.js.state).toBe('lost');
  });

  it('turns away a joiner from the other simulator', async () => {
    const s = setup();
    const [a, b] = linkPair();
    const events: JoinEvent[] = [];
    const js = new JoinSession({ config: CONFIG, app: 'other', name: 'Eve', onEvent: (e) => events.push(e) });
    s.host.addLink(a);
    js.attach(b);
    await flush();
    expect(js.state).toBe('ended');
    expect(events.find((e) => e.kind === 'ended')).toMatchObject({ reason: /different simulator/ });
  });

  it('hands the plant over, and the new host lets the crew straight back in', async () => {
    const s = setup();
    const anna = await s.join('Anna');
    const ben = await s.join('Ben');
    const [pa, pb] = s.host.people();
    s.host.admit(pa!.id, { role: 'operator', areas: ['loop'] });
    s.host.admit(pb!.id, { role: 'observer', areas: [] });
    await flush();
    let ready: { token: string; to: string } | undefined;
    (s.host as unknown as { opts: { onHandoverReady: (r: typeof ready) => void } }).opts.onHandoverReady = (r) => (ready = r);
    s.host.handover(anna.js.id, s.hub.host.engine.snapshot());
    await flush();
    const h = anna.events.find((e) => e.kind === 'handover');
    expect(h?.kind === 'handover' && h.msg.snapshot.modelId).toBe('demo-heated-loop');
    const people = h?.kind === 'handover' ? h.msg.people : [];
    expect(people.map((p) => p.name).sort()).toEqual(['Ben', 'Sam']);

    anna.js.send({ t: 'handover-ready' });
    await flush();
    const end = ben.events.find((e) => e.kind === 'ended');
    expect(end).toMatchObject({ reason: /handed to Anna/ });
    expect(end?.kind === 'ended' && end.token).toBe(people.find((p) => p.name === 'Ben')!.token);
    expect(ready).toMatchObject({ to: 'Anna', token: people.find((p) => p.name === 'Sam')!.token });

    // At the new host, a carried-over person is let straight in with their old role.
    const model = createDemoModel();
    const hub2 = new SimHub(model as never, 'hot-standby') as SimHub<unknown>;
    const host2 = new HostSession({ config: CONFIG, inputs: model.inputs, hostName: 'Anna', openSim: () => hubPort(hub2), known: people });
    const [a, b] = linkPair();
    const js = new JoinSession({ config: CONFIG, name: 'Ben', token: end?.kind === 'ended' ? end.token : undefined });
    host2.addLink(a);
    js.attach(b);
    await flush();
    expect(js.state).toBe('admitted');
    expect(js.access.role).toBe('observer');
  });

  it('sends joiners frames at a limited rate without losing events', async () => {
    const s = setup();
    const anna = await s.join('Anna');
    const frames: Frame[] = [];
    const client = new SimClient({ port: anna.js.port, gate: anna.js.gate });
    s.host.admit(s.host.people()[0]!.id, { role: 'operator', areas: ['loop'] });
    await flush();
    client.onFrame((f) => frames.push(f));
    await client.ready;
    frames.length = 0;
    s.hub.host.engine.setTimeScale(1);
    client.setInput('DEMO.TRIP', true);
    client.setInput('DEMO.TRIP', false);
    await flush();
    await s.advance(1000);
    // The hub frames every 50 ms; the joiner gets about one in two.
    expect(frames.length).toBeGreaterThan(6);
    expect(frames.length).toBeLessThanOrEqual(12);
    const texts = frames.flatMap((f) => f.events).map((e) => (e.kind === 'message' ? e.text : ''));
    expect(texts).toContain('Anna: Manual trip');
    expect(texts).toContain('Manual heater trip');
  });
});

describe('connection diagnosis', () => {
  const sdp = (...lines: string[]) => ['v=0', ...lines].join('\r\n');
  const host = 'a=candidate:1 1 udp 2122260223 3f1c-uuid.local 54321 typ host generation 0';
  const srflx = (ip: string) => `a=candidate:2 1 udp 1686052607 ${ip} 61000 typ srflx raddr 0.0.0.0 rport 0 generation 0`;
  const relay = 'a=candidate:3 1 udp 41885439 203.0.113.9 3478 typ relay raddr 0.0.0.0 rport 0';
  it('reads what each side offered', async () => {
    const { reachOf, describeReach } = await import('../../src/engine/session/rtc');
    expect(reachOf(sdp(host, srflx('198.51.100.7')))).toEqual({ local: 1, publicAddr: 1, relay: 0, ips: ['198.51.100.7'] });
    expect(describeReach(reachOf(sdp(host))).ok).toBe(false);
    expect(describeReach(reachOf(sdp(host, relay))).text).toMatch(/TURN/);
  });
  it('names the likely cause of a failure', async () => {
    const { reachOf, diagnose } = await import('../../src/engine/session/rtc');
    const open = reachOf(sdp(host, srflx('198.51.100.7')));
    const blocked = reachOf(sdp(host));
    expect(diagnose(blocked, open, 'host')).toMatch(/your network blocks/);
    expect(diagnose(open, blocked, 'host')).toMatch(/person joining blocks/);
    expect(diagnose(open, reachOf(sdp(srflx('192.0.2.4'))), 'joiner')).toMatch(/would not let a direct connection through/);
    expect(diagnose(open, open, 'joiner')).toMatch(/same network/);
  });
});

describe('instructor-led sessions', () => {
  it('keeps malfunctions, the instructor station and the instructor log from the crew', async () => {
    const s = setup(withInstructor(createDemoModel()));
    s.host.setRules({ instructor: true });
    const anna = await s.join('Anna');
    const client = new SimClient({ port: anna.js.port, gate: anna.js.gate });
    const errors: string[] = [];
    client.onError((m) => errors.push(m));
    s.host.admit(s.host.people()[0]!.id, { role: 'supervisor', areas: ['loop'] });
    await flush();
    await client.ready;
    expect(anna.js.access.role).toBe('supervisor');
    expect(anna.js.roster.find((r) => r.id === 'host')?.role).toBe('instructor');
    const crewFrames: Frame[] = [];
    client.onFrame((f) => crewFrames.push(f));

    // The instructor fails the temperature indication high.
    s.hub.host.handle({ type: 'command', name: 'instr.add', args: { kind: 'instrument', tag: 'DEMO.TEMP', mode: 'high', severity: 100 } });
    await s.advance(400);
    const host = s.frames.at(-1)!;
    expect(String(host.tags['INSTR.STATE'])).toContain('DEMO.TEMP');
    expect(host.snapshots?.length).toBeGreaterThan(0);
    expect(s.frames.flatMap((f) => f.events).some((e) => e.kind === 'message' && e.private && /DEMO|Loop temperature/.test(e.text))).toBe(true);

    // The crew sees the failed reading, and nothing else.
    const crew = crewFrames.at(-1)!;
    expect(crew.tags['DEMO.TEMP']).toBeCloseTo(320, 3);
    for (const f of crewFrames) {
      expect(Object.keys(f.tags).filter((k) => k.startsWith('INSTR.') || k.startsWith('FAULT.'))).toEqual([]);
      expect(f.events.filter((e) => e.kind === 'message' && e.private)).toEqual([]);
      expect(f.snapshots).toBeUndefined();
    }

    // Instructor commands, saves and backtracking are refused to the crew.
    client.command('instr.clearAll');
    expect(errors.at(-1)).toMatch(/instructor/);
    await expect(client.save()).rejects.toThrow(/instructor/);
    client.backtrack(0);
    expect(errors.at(-1)).toMatch(/instructor/);
    anna.js.port.postMessage({ type: 'command', name: 'instr.clearAll' });
    await s.advance(100);
    expect(String(s.frames.at(-1)!.tags['INSTR.STATE'])).toContain('"status":"active"');

    // Without instructor mode the crew supervisor becomes an operator again.
    s.host.setRules({ instructor: false });
    await flush();
    expect(anna.js.access.role).toBe('operator');
    await s.advance(200);
    expect(crewFrames.at(-1)!.tags['INSTR.STATE']).toBeDefined();
  });

  it('lets the crew supervisor shelve alarms, unlike an operator', () => {
    const inputs = new Map(createDemoModel().inputs.map((d) => [d.id, d]));
    const rules = { freeForAll: false, lockSpeed: false, instructor: true };
    const shelve = { type: 'command' as const, name: 'alarm.shelve', args: { id: 'X' } };
    expect(refusal(CONFIG, { role: 'supervisor', areas: [] }, rules, inputs, shelve)).toBeNull();
    expect(refusal(CONFIG, { role: 'operator', areas: [] }, rules, inputs, shelve)).toMatch(/instructor/);
    expect(refusal(CONFIG, { role: 'supervisor', areas: [] }, rules, inputs, { type: 'setInput', id: 'DEMO.TRIP', value: true })).toBeNull();
    expect(refusal(CONFIG, { role: 'supervisor', areas: [] }, rules, inputs, { type: 'setInput', id: 'DEMO.PUMP.RUN', value: true })).toMatch(/Loop/);
  });
});

describe('grid sessions', () => {
  it('a joiner at a unit desk operates that unit, within their areas', async () => {
    const { createSystemModel } = await import('../../src/plants/grid/sim/system');
    const { deskView } = await import('../../src/plants/grid/desk');
    const { SESSION_CONFIG: GRID } = await import('../../src/plants/grid/sessionAreas');
    const s = setup(createSystemModel() as never, GRID);
    const anna = await s.join('Anna');
    const client = new SimClient({ port: anna.js.port, gate: anna.js.gate, view: deskView('u1') });
    const errors: string[] = [];
    client.onError((m) => errors.push(m));
    s.host.admit(s.host.people()[0]!.id, { role: 'operator', areas: ['u1.secondary'] });
    await flush();
    const meta = await client.ready;
    expect(meta.modelId).toBe('unit1-pwr');
    expect(client.rawMeta?.modelId).toBe('grid-system');
    await s.advance(200);
    expect(client.lastFrame!.tags['PZR.PRESS']).toBeDefined();
    expect(client.lastFrame!.tags['DRUM.1.LEVEL']).toBeUndefined();
    // Her turbine area: allowed, and it reaches Unit 1.
    client.setInput('TURB.LOAD.SP', 900);
    await s.advance(100);
    expect(s.hub.host.engine.inputs['U1.TURB.LOAD.SP']).toBe(900);
    // Not her area, and not her unit's reactor: refused.
    client.setInput('ROD.MODE', 0);
    expect(errors.at(-1)).toMatch(/Reactor and protection/);
    // The dispatcher's orders: any operator acknowledges for their unit; scenarios stay with the host.
    s.hub.host.handle({ type: 'command', name: 'sys.auto', args: { unit: 'u1', on: false } });
    s.hub.host.handle({ type: 'command', name: 'sys.order', args: { unit: 'u1', target: 800, minutes: 10 } });
    await s.advance(200);
    expect(JSON.parse(String(client.lastFrame!.tags['ORDER.STATE'])).ackedAt).toBeUndefined();
    const before = errors.length;
    client.command('order.ack');
    expect(errors.length).toBe(before);
    await s.advance(200);
    expect(anna.events.filter((e) => e.kind === 'denied')).toEqual([]);
    expect((s.hub.host.engine.state as { sys: { orders: { ackedAt?: number }[] } }).sys.orders.at(-1)!.ackedAt).toBeDefined();
    await s.advance(300);
    expect(JSON.parse(String(client.lastFrame!.tags['ORDER.STATE'])).ackedAt).toBeDefined();
    client.command('sys.scenario.start', { id: 'island' });
    expect(errors.at(-1)).toMatch(/supervisor|host/);
  });
});
