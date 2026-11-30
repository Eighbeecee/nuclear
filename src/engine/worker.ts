/// <reference lib="webworker" />
/**
 * Dedicated Web Worker entry (single window): runs the simulation off the UI
 * thread. The worker's name is the plant id; only that plant's model loads.
 */
import { SimHub, attachFromMessage } from './hub';
import type { ToSim } from './protocol';
import { loadPlantModel } from '../plants/models';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const port = { postMessage: (m: unknown) => scope.postMessage(m) };
// Messages that arrive while the model loads wait for it.
const early: MessageEvent[] = [];
let hub: SimHub<unknown> | undefined;

scope.onmessage = (e: MessageEvent<ToSim>) => {
  if (!hub) return void early.push(e);
  // A shared-session peer, bridged in by this window, arrives as its own port.
  if (!attachFromMessage(hub, e)) hub.handle(port, e.data);
};

loadPlantModel(scope.name)
  .then((model) => {
    const h = new SimHub(model, model.defaultInitialCondition ?? 'hot-standby');
    hub = h;
    h.connect(port);
    for (const e of early.splice(0)) if (!attachFromMessage(h, e)) h.handle(port, e.data as ToSim);
    setInterval(() => h.tick(performance.now()), 16);
  })
  .catch((err: unknown) => {
    // Shown by the client as a start-up failure.
    scope.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  });
