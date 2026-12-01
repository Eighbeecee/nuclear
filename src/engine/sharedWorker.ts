/// <reference lib="webworker" />
/**
 * Shared Worker entry (multi-window): one simulation shared by every window of
 * the same session, so screens can be spread across several monitors. The
 * worker's name is `<plant id>:<session>`; only that plant's model loads.
 */
import { SimHub, attachFromMessage, type HubPort } from './hub';
import type { FromSim, ToSim } from './protocol';
import { loadPlantModel } from '../plants/models';

interface ConnectEvent extends MessageEvent {
  ports: readonly MessagePort[];
}
const scope = self as unknown as { onconnect: ((e: ConnectEvent) => void) | null; name: string };
const plantId = scope.name.split(':')[0] ?? '';
const ready = loadPlantModel(plantId).then((model) => {
  const hub = new SimHub(model, model.defaultInitialCondition ?? 'hot-standby');
  setInterval(() => hub.tick(performance.now()), 16);
  return hub;
});

scope.onconnect = (e) => {
  const mp = e.ports[0]!;
  const port: HubPort = { postMessage: (m: FromSim) => mp.postMessage(m) };
  // Messages that arrive while the model loads wait for it.
  const early: MessageEvent<ToSim>[] = [];
  let hub: SimHub<unknown> | undefined;
  mp.onmessage = (ev: MessageEvent<ToSim>) => {
    if (!hub) return void early.push(ev);
    if (!attachFromMessage(hub, ev)) hub.handle(port, ev.data);
  };
  mp.start();
  ready.then(
    (h) => {
      hub = h;
      h.connect(port);
      for (const ev of early.splice(0)) if (!attachFromMessage(h, ev)) h.handle(port, ev.data);
    },
    (err: unknown) => port.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) }),
  );
};
