export function createNostrRelay(
  port?: number,
  options?: { dropEvery?: number },
): { url(): string; stats: { events: number; rejected: number }; close(): Promise<void>; ready: Promise<void> };
