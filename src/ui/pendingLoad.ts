/**
 * A save from the other plant: kept for this tab across the switch, then
 * loaded once that plant is running.
 */
import type { Snapshot } from '../engine/types';

const KEY = 'unit.pending-load';

/** Keep a save for after the switch. Returns false if the browser could not hold it. */
export function stashLoad(snap: Snapshot, name: string): boolean {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ name, snap }));
    return true;
  } catch {
    return false;
  }
}

/** The save waiting for this model, if any (removed once taken). */
export function takePendingLoad(modelId: string): { name: string; snap: Snapshot } | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return undefined;
    const p = JSON.parse(raw) as { name: string; snap: Snapshot };
    if (p.snap?.modelId !== modelId) return undefined;
    sessionStorage.removeItem(KEY);
    return p;
  } catch {
    return undefined;
  }
}
