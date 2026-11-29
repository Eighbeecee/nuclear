/// <reference lib="webworker" />
/** Web Worker entry: runs the simulation off the UI thread. */
import { SimHost } from './host';
import type { FromSim, ToSim } from './protocol';
import { createPlantModel } from '../sim/plant';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const TICK_MS = 16;

const host = new SimHost(createPlantModel(), 'hot-standby', (msg: FromSim) => scope.postMessage(msg));

scope.onmessage = (e: MessageEvent<ToSim>) => host.handle(e.data);

setInterval(() => host.tick(performance.now()), TICK_MS);
