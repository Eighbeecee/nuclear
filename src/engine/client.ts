import type { Series } from './history';
import type { Frame, FromSim, ModelMeta, ToSim } from './protocol';
import type { InitialCondition, InputValue, Snapshot } from './types';

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

/** UI-side handle to the simulation worker. */
export class SimClient {
  private readonly worker: Worker;
  private nextReqId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly frameListeners = new Set<(f: Frame) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();
  readonly ready: Promise<ModelMeta>;
  meta: ModelMeta | undefined;
  lastFrame: Frame | undefined;

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.ready = new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message || 'Simulation worker failed to start'));
      this.worker.onmessage = (e: MessageEvent<FromSim>) => {
        if (e.data.type === 'ready') {
          this.meta = e.data.meta;
          resolve(e.data.meta);
        }
        this.dispatch(e.data);
      };
    });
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

  history(channels: string[], span: number, tier?: string): Promise<Series> {
    return this.request<Series>((reqId) => ({ type: 'getHistory', reqId, channels, span, tier }));
  }
  save(): Promise<Snapshot> {
    return this.request<Snapshot>((reqId) => ({ type: 'save', reqId }));
  }
  load(snapshot: Snapshot): Promise<void> {
    return this.request<void>((reqId) => ({ type: 'load', reqId, snapshot }));
  }

  private send(msg: ToSim): void {
    this.worker.postMessage(msg);
  }

  private request<T>(build: (reqId: number) => ToSim): Promise<T> {
    const reqId = this.nextReqId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(reqId, { resolve: resolve as (v: unknown) => void, reject });
      this.send(build(reqId));
    });
  }

  private settle(reqId: number, value: unknown): void {
    this.pending.get(reqId)?.resolve(value);
    this.pending.delete(reqId);
  }

  private dispatch(msg: FromSim): void {
    switch (msg.type) {
      case 'frame':
        this.lastFrame = msg.frame;
        for (const fn of this.frameListeners) fn(msg.frame);
        break;
      case 'history':
        this.settle(msg.reqId, msg.series);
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
