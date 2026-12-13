import { log } from './log.js';

// Start-up dependencies (Kafka, Elasticsearch, MongoDB) may come up after the service on a cold cluster:
// wait for them instead of crashing into a back-off loop.
export async function waitFor<T>(what: string, fn: () => Promise<T>, attempts = 60, delayMs = 3000): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts) throw err;
      log.warn({ what, attempt: i, err: String(err).slice(0, 160) }, 'dependency not ready, retrying');
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
