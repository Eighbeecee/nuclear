import './style.css';
import { SimClient } from './engine/client';
import { mountDebugView } from './ui/debug/debugView';

const root = document.getElementById('app')!;
const client = new SimClient();

client.ready
  .then((meta) => mountDebugView(root, client, meta))
  .catch((err: unknown) => {
    root.textContent = `Failed to start simulation: ${err instanceof Error ? err.message : String(err)}`;
  });
