import { SimEngine } from './engine';
import { History } from './history';
import type { Frame, FromSim, ModelMeta, ToSim } from './protocol';
import { INITIAL_CONDITIONS, type InitialCondition, type PlantModel, type SimEvent, type Snapshot, type TagValues } from './types';

export interface HostOptions {
  /** Wall-clock interval between frames sent to the UI, ms. */
  frameIntervalMs?: number;
  maxStepsPerAdvance?: number;
  /** Simulated seconds between automatic snapshots (default five minutes). */
  snapshotEvery?: number;
  /** Automatic and manual snapshots kept for backtracking (default 12). */
  snapshotKeep?: number;
}

interface KeptSnapshot {
  simTime: number;
  snap: Snapshot;
}

/**
 * Runs a SimEngine on behalf of a remote UI. Transport-agnostic: the worker
 * wires `post` to `postMessage` and calls `tick` on a timer. Tests drive it directly.
 */
export class SimHost<S> {
  readonly engine: SimEngine<S>;
  readonly history: History;
  private readonly post: (msg: FromSim) => void;
  private readonly frameIntervalMs: number;
  private readonly scratch: TagValues = {};

  private lastTickMs: number | undefined;
  private lastFrameMs = -Infinity;
  private pendingEvents: SimEvent[] = [];
  private lagging = false;
  private rateWindow: { wallMs: number; simTime: number }[] = [];
  private readonly snapshotEvery: number;
  private readonly snapshotKeep: number;
  private snapshots: KeptSnapshot[] = [];
  private nextSnapshot = 0;

  constructor(model: PlantModel<S>, ic: InitialCondition, post: (msg: FromSim) => void, options: HostOptions = {}) {
    this.post = post;
    this.frameIntervalMs = options.frameIntervalMs ?? 50;
    this.snapshotEvery = options.snapshotEvery ?? 300;
    this.snapshotKeep = options.snapshotKeep ?? 12;
    const channels = model.tags.map((t) => t.id);
    this.history = new History(['SIM.TIME', ...channels]);
    this.engine = new SimEngine(model, ic, {
      maxStepsPerAdvance: options.maxStepsPerAdvance,
      onStep: (t) => this.sample(t),
    });
    this.sample(0);
    this.autoSnapshot();
    this.post({ type: 'ready', meta: this.meta() });
  }

  meta(): ModelMeta {
    const m = this.engine.model;
    return {
      modelId: m.id,
      modelName: m.name,
      dt: m.dt,
      tags: [...m.tags],
      inputs: [...m.inputs],
      historyChannels: [...this.history.channelIds],
      initialConditions: [...(m.initialConditions ?? INITIAL_CONDITIONS)],
      extras: m.extras?.(),
    };
  }

  handle(msg: ToSim): void {
    try {
      switch (msg.type) {
        case 'setInput':
          this.engine.setInput(msg.id, msg.value);
          break;
        case 'setTimeScale':
          this.engine.setTimeScale(msg.scale);
          break;
        case 'setPaused':
          this.engine.paused = msg.paused;
          break;
        case 'step':
          this.addEvents(this.engine.stepOnce());
          break;
        case 'reset':
          this.engine.reset(msg.ic);
          this.resetDerived();
          break;
        case 'getHistory':
          this.post({
            type: 'history',
            reqId: msg.reqId,
            series: this.history.query(msg.channels, msg.span, msg.tier),
          });
          return;
        case 'save':
          this.post({ type: 'saved', reqId: msg.reqId, snapshot: this.engine.snapshot() });
          return;
        case 'load':
          this.engine.restore(msg.snapshot);
          this.resetDerived();
          this.post({ type: 'loaded', reqId: msg.reqId });
          break;
        case 'command': {
          const r = this.engine.command(msg.name, msg.args);
          this.addEvents(r.events);
          if (r.restarted) this.resetDerived();
          break;
        }
        case 'snapshot':
          this.takeSnapshot();
          this.pendingEvents.push({ kind: 'message', text: `Snapshot taken at ${clock(this.engine.simTime)}`, private: true });
          break;
        case 'backtrack': {
          const i = this.snapshots.findIndex((k) => Math.abs(k.simTime - msg.simTime) < 1e-6);
          if (i < 0) throw new Error('That snapshot is no longer kept');
          const kept = this.snapshots[i]!;
          const paused = this.engine.paused;
          this.engine.restore(kept.snap);
          this.engine.paused = paused;
          // Later snapshots belong to the abandoned future.
          this.snapshots = this.snapshots.slice(0, i + 1);
          this.nextSnapshot = kept.simTime + this.snapshotEvery;
          this.history.clear();
          this.sample(this.engine.simTime);
          this.rateWindow = [];
          this.pendingEvents.push({ kind: 'message', text: `Backtracked to ${clock(kept.simTime)}`, private: true });
          break;
        }
        case 'bye':
        case 'identify':
          return;
      }
      // State changed: push a fresh frame immediately so the UI feels responsive.
      this.sendFrame();
    } catch (err) {
      const reqId = 'reqId' in msg ? msg.reqId : undefined;
      this.post({ type: 'error', reqId, message: err instanceof Error ? err.message : String(err) });
    }
  }

  /**
   * A person's action. A named person's goes to the event log ("Anna: Reactor
   * trip"); every action, named or not, goes to the model's debrief record.
   */
  note(text: string, who?: string): void {
    if (who) this.pendingEvents.push({ kind: 'message', text: `${who}: ${text}`, who });
    this.engine.observe({ kind: 'crew', who, text });
  }

  /** Events from the model: to the next frame, and its plant messages to the debrief record. */
  private addEvents(events: SimEvent[]): void {
    for (const e of events) {
      this.pendingEvents.push(e);
      if (e.kind === 'message' && !e.private) this.engine.observe({ kind: 'plant', text: e.text });
    }
  }

  /** Called periodically by the transport with a monotonic wall clock in ms. */
  tick(nowMs: number): void {
    if (this.lastTickMs !== undefined) {
      const result = this.engine.advance((nowMs - this.lastTickMs) / 1000);
      this.lagging = result.lagging;
      if (result.events.length) this.addEvents(result.events);
      if (result.steps) this.autoSnapshot();
    }
    this.lastTickMs = nowMs;

    this.rateWindow.push({ wallMs: nowMs, simTime: this.engine.simTime });
    while (this.rateWindow.length > 2 && nowMs - this.rateWindow[0]!.wallMs > 1000) this.rateWindow.shift();

    if (nowMs - this.lastFrameMs >= this.frameIntervalMs || this.pendingEvents.length) {
      this.lastFrameMs = nowMs;
      this.sendFrame();
    }
  }

  private actualRate(): number {
    const first = this.rateWindow[0];
    const last = this.rateWindow[this.rateWindow.length - 1];
    if (!first || !last || last.wallMs <= first.wallMs) return 0;
    return ((last.simTime - first.simTime) * 1000) / (last.wallMs - first.wallMs);
  }

  /** Push a frame now (also used when a new window connects). */
  sendFrame(): void {
    const e = this.engine;
    const frame: Frame = {
      simTime: e.simTime,
      timeScale: e.timeScale,
      paused: e.paused,
      lagging: this.lagging,
      actualRate: this.actualRate(),
      initialCondition: e.initialCondition,
      tags: e.readTags({}),
      inputs: { ...e.inputs },
      events: this.pendingEvents,
      snapshots: this.snapshots.map((k) => k.simTime),
    };
    this.pendingEvents = [];
    this.post({ type: 'frame', frame });
  }

  private sample(simTime: number): void {
    // Only build the tag map when a history tier is actually due.
    let tags: TagValues | undefined;
    this.history.record(simTime, (id) => {
      tags ??= this.engine.readTags(this.scratch);
      const v = tags[id];
      return typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : undefined;
    });
  }

  private resetDerived(): void {
    this.history.clear();
    this.sample(this.engine.simTime);
    this.rateWindow = [];
    this.lagging = false;
    this.snapshots = [];
    this.nextSnapshot = this.engine.simTime;
    this.autoSnapshot();
  }

  /** Take the periodic snapshot when it is due. */
  private autoSnapshot(): void {
    if (this.engine.simTime + 1e-9 < this.nextSnapshot) return;
    this.takeSnapshot();
  }

  private takeSnapshot(): void {
    const t = this.engine.simTime;
    this.snapshots = this.snapshots.filter((k) => Math.abs(k.simTime - t) > 1e-6);
    this.snapshots.push({ simTime: t, snap: this.engine.snapshot() });
    if (this.snapshots.length > this.snapshotKeep) this.snapshots.splice(0, this.snapshots.length - this.snapshotKeep);
    this.nextSnapshot = (Math.floor(t / this.snapshotEvery + 1e-9) + 1) * this.snapshotEvery;
  }
}

/** Simulated time as h:mm:ss. */
function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
