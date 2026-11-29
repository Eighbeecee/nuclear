import './style.css';
import './ui/modern/modern.css';
import { SimClient } from './engine/client';
import { mountDebugView } from './ui/debug/debugView';
import { mountApp } from './ui/modern/app';

const root = document.getElementById('app')!;
const client = new SimClient();

client.ready
  .then(async (meta) => {
    // Wait for the first frame so every widget has data to show.
    if (!client.lastFrame) await new Promise<void>((resolve) => client.onFrame(() => resolve()));
    // `?debug` opens the bare developer panel.
    if (new URLSearchParams(location.search).has('debug')) mountDebugView(root, client, meta);
    else mountApp(root, client, meta);
  })
  .catch((err: unknown) => {
    root.textContent = `Failed to start simulation: ${err instanceof Error ? err.message : String(err)}`;
  });
