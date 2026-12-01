import type { Series } from './history';
import type { AttachPort, Frame, FromSim, ModelMeta, ToSim } from './protocol';
import type { InitialCondition, InputValue, Snapshot } from './types';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

export interface ClientOptions {
  /** Which plant to run in a local worker ('pwr' or 'rbmk'). Not used with `port`. */
  plant?: string;
  /**
   * Session id. When set and the browser supports SharedWorker, every window
   * with the same session shares one simulation (multi-monitor use).
   */
  session?: string;
  /**
   * Talk to a simulation somewhere else instead of starting a worker: a
   * shared-session joiner reaches the host's plant this way.
   */
  port?: ClientPort;
  /**
   * Checked before each message is sent: return a reason to refuse it (the
   * reason goes to the error listeners). Shared sessions use it to stop a
   * joiner operating controls they do not hold; the host enforces it too.
   */
  gate?: (msg: ToSim) => string | null;
  /**
   * A view of part of the simulation (a desk in a grid session): rewrites the
   * metadata, frames and history this window receives, and what it sends.
   */
  view?: ClientView;
}

/** A window's view of a combined simulation (see `ClientOptions.view`). */
export interface ClientView {
  meta(m: ModelMeta): ModelMeta;
  frame(f: Frame): Frame;
  /** The message to send instead, or the reason it is refused. */
  out(msg: ToSim): ToSim | string;
  history(s: Series): Series;
}

/** A simulation reached through something other than a worker. */
export interface ClientPort {
  postMessage(msg: ToSim): void;
  /** Register the handler for messages from the simulation (called once). */
  listen(fn: (msg: FromSim) => void): void;
}

/** UI-side handle to the simulation worker. */
export class SimClient {
  private readonly port: { postMessage(msg: ToSim): void };
  /** The worker or shared-worker port, for attaching extra ports (shared sessions). */
  private readonly raw: Worker | MessagePort | undefined;
  private readonly gate: ((msg: ToSim) => string | null) | undefined;
  /** True when the simulation runs on another computer (a shared-session joiner). */
  readonly remote: boolean;
  private nextReqId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly frameListeners = new Set<(f: Frame) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();
  readonly ready: Promise<ModelMeta>;
  /** True when this window shares its simulation with other windows. */
  readonly shared: boolean;
  meta: ModelMeta | undefined;
  /** The simulation's own metadata, before any view (the whole system in a grid session). */
  rawMeta: ModelMeta | undefined;
  lastFrame: Frame | undefined;
  private readonly view: ClientView | undefined;

  constructor(options: ClientOptions = {}) {
    let resolveReady!: (m: ModelMeta) => void;
    let rejectReady!: (e: Error) => void;
    this.ready = new Promise((res, rej) => {
      resolveReady = res;
      rejectReady = rej;
    });
    const onMessage = (e: MessageEvent<FromSim>) => {
      if (e.data.type === 'ready') {
        this.rawMeta = e.data.meta;
        try {
          this.meta = this.view ? this.view.meta(e.data.meta) : e.data.meta;
        } catch (err) {
          return rejectReady(err instanceof Error ? err : new Error(String(err)));
        }
        resolveReady(this.meta);
      } else if (e.data.type === 'error' && !this.meta) rejectReady(new Error(e.data.message));
      this.dispatch(e.data);
    };

    this.view = options.view;
    this.gate = options.gate;
    this.remote = Boolean(options.port);
    if (options.port) {
      this.port = options.port;
      this.raw = undefined;
      this.shared = false;
      options.port.listen((data) => onMessage({ data } as MessageEvent<FromSim>));
    } else if (options.session && typeof SharedWorker !== 'undefined') {
      const sw = new SharedWorker(new URL('./sharedWorker.ts', import.meta.url), {
        type: 'module',
        name: `${options.plant ?? ''}:${options.session}`,
      });
      sw.onerror = () => rejectReady(new Error('Simulation worker failed to start'));
      sw.port.onmessage = onMessage;
      sw.port.start();
      this.port = sw.port;
      this.raw = sw.port;
      this.shared = true;
      addEventListener('pagehide', () => sw.port.postMessage({ type: 'bye' } satisfies ToSim));
    } else {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: options.plant ?? '' });
      w.onerror = (e) => rejectReady(new Error(e.message || 'Simulation worker failed to start'));
      w.onmessage = onMessage;
      this.port = w;
      this.raw = w;
      this.shared = false;
    }
  }

  onFrame(fn: (f: Frame) => void): () => void {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  onError(fn: (message: string) => void): () => void {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  setInput(id: string, value: InputValue): void {
    this.send({ type: 'setInput', id, value });
  }
  setTimeScale(scale: number): void {
    this.send({ type: 'setTimeScale', scale });
  }
  setPaused(paused: boolean): void {
    this.send({ type: 'setPaused', paused });
  }
  step(): void {
    this.send({ type: 'step' });
  }
  reset(ic: InitialCondition): void {
    this.send({ type: 'reset', ic });
  }

  command(name: string, args?: unknown): void {
    this.send({ type: 'command', name, args });
  }
  /** Take a snapshot for backtracking now. */
  snapshot(): void {
    this.send({ type: 'snapshot' });
  }
  /** Go back to a kept snapshot (by its simulated time). */
  backtrack(simTime: number): void {
    this.send({ type: 'backtrack', simTime });
  }

  history(channels: string[], span: number, tier?: string): Promise<Series> {
    return this.request<Series>((reqId) => ({ type: 'getHistory', reqId, channels, span, tier }));
  }
  save(): Promise<Snapshot> {
    return this.request<Snapshot>((reqId) => ({ type: 'save', reqId }));
  }
  load(snapshot: Snapshot): Promise<void> {
    return this.request<void>((reqId) => ({ type: 'load', reqId, snapshot }));
  }

  /** Name this window's person in the event log (shared sessions); '' stops it. */
  identify(name: string): void {
    this.send({ type: 'identify', name });
  }

  /**
   * Open one more port on this window's simulation (for a shared-session
   * peer). Only for a local simulation.
   */
  attachPort(): MessagePort {
    if (!this.raw) throw new Error('Only a local simulation can take extra ports');
    const ch = new MessageChannel();
    this.raw.postMessage({ type: 'attach' } satisfies AttachPort, [ch.port2]);
    return ch.port1;
  }

  /** Leave the simulation (a window moving to another desk): the worker forgets this port. */
  close(): void {
    this.frameListeners.clear();
    this.port.postMessage({ type: 'bye' });
  }

  /** A control's id as the simulation knows it (through the view: a unit desk adds its prefix). */
  inputId(id: string): string {
    const m = this.view?.out({ type: 'setInput', id, value: true });
    return m && typeof m === 'object' && m.type === 'setInput' ? m.id : id;
  }

  /** Refuse locally anything the gate refuses (the reason goes to the error listeners). */
  refusal(msg: ToSim): string | null {
    return this.gate?.(msg) ?? null;
  }

  /** A message as the simulation should get it (through the view), or the reason it is refused. */
  private viewed(msg: ToSim): ToSim | string {
    const m = this.view ? this.view.out(msg) : msg;
    if (typeof m === 'string') return m;
    return this.refusal(m) ?? m;
  }

  private send(msg: ToSim): void {
    const m = this.viewed(msg);
    if (typeof m === 'string') {
      for (const fn of this.errorListeners) fn(m);
      return;
    }
    this.port.postMessage(m);
  }

  private request<T>(build: (reqId: number) => ToSim): Promise<T> {
    const reqId = this.nextReqId++;
    return new Promise<T>((resolve, reject) => {
      const msg = this.viewed(build(reqId));
      const reason = typeof msg === 'string' ? msg : null;
      if (reason || typeof msg === 'string') return reject(new Error(reason ?? 'Refused'));
      this.pending.set(reqId, { resolve: resolve as (v: unknown) => void, reject });
      this.port.postMessage(msg);
    });
  }

  private settle(reqId: number, value: unknown): void {
    this.pending.get(reqId)?.resolve(value);
    this.pending.delete(reqId);
  }

  private dispatch(msg: FromSim): void {
    switch (msg.type) {
      case 'frame': {
        const f = this.view ? this.view.frame(msg.frame) : msg.frame;
        this.lastFrame = f;
        for (const fn of this.frameListeners) fn(f);
        break;
      }
      case 'history':
        this.settle(msg.reqId, this.view ? this.view.history(msg.series) : msg.series);
        break;
      case 'saved':
        this.settle(msg.reqId, msg.snapshot);
        break;
      case 'loaded':
        this.settle(msg.reqId, undefined);
        break;
      case 'error':
        if (msg.reqId !== undefined && this.pending.has(msg.reqId)) {
          this.pending.get(msg.reqId)!.reject(new Error(msg.message));
          this.pending.delete(msg.reqId);
        } else {
          for (const fn of this.errorListeners) fn(msg.message);
        }
        break;
      case 'ready':
        break;
    }
  }
}
